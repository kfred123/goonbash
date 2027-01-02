# Design

## Context

Lane geometry is computed centrally in `shared`:

- `worldScale.ts` derives road width, border width, the clear grass gap, and `laneRows`. `laneRows` is a fixed 3-entry tuple centered on `WORLD_BASELINE.middleLaneY` (900).
- `lanes.ts` builds each lane from `LANE_EDGE_Y` and `LANE_TURN_X` (750/1650). Each lane goes base → diagonal to `(turnX, edgeY)` → straight → diagonal into the enemy base. The middle lane degenerates into a straight line.
- `arena.ts` fixes the world at 2400×1800, places the bases at (240, 900) and (2160, 900), and exports `ARENA_LANES`.

These sources already drive the rest of the game. Tower placement (pairs at 20%/40% path length), minion spawning and per-lane caps, the on-lane checks for barricades, vision terrain, frontend street drawing (one canvas path with round joins), the minimap, and the camera zoom floor all consume `ARENA_LANES`, `WORLD_WIDTH`, or `WORLD_HEIGHT`. `arena.json` is a grass-only background with 38×29 tiles of 64 px. Streets are not stored in the tilemap.

Two places do not follow lane data:

- `botPolicy.laneObjective` iterates `[ARENA_LANES[1], ARENA_LANES[0], ARENA_LANES[2]]`.
- When the own base blocks the path, the bot falls back to the middle lane's far endpoint.

Many backend and frontend tests use y = 900 as a known on-lane coordinate.

## Goals / Non-Goals

**Goals:**
- Two mirrored lanes with right-angled paths that form one road ring through both bases. Both lanes have equal length.
- Keep the geometry data-driven: lane count, rows, and world height are derived in one place, so towers, spawns, rendering, vision, and the minimap follow automatically.
- Keep the scale factors (`roadWidth`, `grassGap`, `entity`) and their semantics.

**Non-Goals:**
- Static obstacles or walls near the bases.
- Rebalancing tower or minion stats, the minion cap (stays 8 per team lane), the spawn interval, or role speeds.
- A neutral objective in the central grass area.

## Decisions

### 1. World height 1200, bases at y = 600

Set the world height to 1200 and keep the width at 2400. Bases move to (240, 600) and (2160, 600).

Lane rows are `600 ± laneSpacing / 2`, where `laneSpacing = grassGap + borderWidth`. With the default factors this is 734.52, which puts the rows at y = 232.74 and 967.26. The margin above the upper road border (≈147 units) is larger than today's outer-lane margin (≈80 units). Today's outer lanes already carry outside towers, so the roadside towers fit.

The validity check in `deriveWorldDimensions` changes to `rows[0] - border/2 ≥ 0` and `rows[1] + border/2 ≤ height`.

- Alternative: keep 1800 and only move the lanes. Rejected because large unused margins would not make the map more compact.
- Alternative: also shrink the width. Rejected by the user, because width controls match length.

### 2. Right-angled path: base → corner → corner → enemy base

Replace the diagonal `buildLanePath` with the waypoints `[base, (base.x, row), (enemyBase.x, row), enemyBase]`. `LANE_TURN_X` becomes unnecessary and is removed. The turn x positions are now the base x positions.

Path length is `2 × |row − 600| + 1920`, which is about 2654.5 with the defaults. The 20% tower pair lands about 164 units past the corner on the horizontal section, and the 40% pair lands at about x = 935.

Because both lanes leave the base vertically in opposite directions, the network forms a closed ring through both bases. No lane segment overlaps another, except at the base points themselves.

- Alternative: short diagonal forks from the base. Rejected by the user in favor of the ring layout that is closer to the original game.

### 3. Data model: `laneRows` becomes a 2-tuple

Rename `WORLD_BASELINE.middleLaneY` to a center value derived from the height (`height / 2`), and type `laneRows` as `readonly [number, number]`. Everything that maps over `LANE_EDGE_Y` or `ARENA_LANES` then produces 2 lanes automatically.

The lane index stays the identity used in `minionLanes` (`team:laneIndex`). Indices 0 and 1 now mean upper and lower.

### 4. Bot lane choice

Bots project onto every lane in `ARENA_LANES` order. There is no middle-lane priority. If the own base blocks the straight move toward the chosen goal, the bot targets that lane's own corner waypoint (`path[1]`) instead of the middle lane's far endpoint. This steers the bot around the base onto its nearest lane.

A tie-break by fewer allied tanks on the lane is optional and can be done in the same task. It does not change any spec.

- Alternative: always route bots to the far endpoint of lane 0. Rejected because it would overload one lane.

### 4b. Committed tactical lane choice

The nearest-lane rule sends all bots that leave the base together onto the same lane. The room therefore assigns each living bot a lane (`botLanes`, cleared on death) and passes it to `decideBot`, which then only projects onto that lane.

A pure `chooseBotLane` scores each lane:
- `−1.0` per allied tank already on it. Bots count by assignment, humans by the nearer lane row once they have left the base.
- `+0.25` per own living tower on it.
- `+0.5` per enemy tower ruin the team has seen on it.

It then picks a lane with probability proportional to `exp(score)`. Randomness comes from an injected `random` function so tests are deterministic.

Seen ruins are remembered per team (`knownEnemyRuins`). On each bot decision tick, a destroyed enemy tower is added only if the team's `TeamVision` currently sees it. This keeps the choice within the team-visible-information rule. Tower lane indices come from the tower ID (`<team>-tower-lane-<i>-…`).

- Alternative: count all destroyed enemy towers from canonical state. Rejected because it would leak concealed information.
- Alternative: re-evaluate lanes continuously. Rejected because bots would oscillate between lanes.

A bot that has no commitment but is already more than 200 units from its base (for example, added mid-match) commits to the nearer lane row. Otherwise it would walk back across the base.

Bots that respawn behind the base often need the opposite corner. When the base blocks the straight route, `orbitBase` steers along a circle around the base, at most 45° per step, toward the angle of the lane corner. This replaces the previous fallback to the nearest path point.

### 5. Tilemap and tests

- Trim `arena.json` to 38×19 tiles (2432×1216). It is grass-only, so this only removes rows.
- Replace test fixtures that rely on y = 900 being on a lane with coordinates derived from `ARENA_LANES` or `LANE_EDGE_Y`. Fixtures that only need an arbitrary in-bounds point keep fixed values but must stay inside the new height (≤ 1200 minus margins).

## Risks / Trade-offs

- **[Risk] A 20% tower overlaps the vertical road near the corner.** → The inner tower stands about 164 units past the corner, while the vertical road border reaches only about 86 units from the base x. A shared test must assert positive clearance from all road borders for every tower footprint, as the existing lane-tower requirement already demands.
- **[Risk] Camera zoom floor rises.** It is `max(0.5, vw / 2400, vh / 1200)`, so tall or wide viewports can zoom out less. → This is accepted, because the spec forbids showing beyond the world. Check that a 16:9 Android landscape viewport still reaches a useful zoom-out.
- **[Risk] Spawn crowding.** With 2 lanes, minions leave the base vertically next to player respawns. → The existing collision-safe spawn and activation-retry rules still apply. Cover this with a wave-spawn test per lane.
- **[Trade-off] More players per lane.** In 5v5, about 2.5 players share a lane, so fights become denser. This is intended by the compaction.
- **[Risk] Hidden 3-lane assumptions.** Literal `[1]` or `[2]` indexes or y = 900 constants may remain. → Grep for `ARENA_LANES[`, `LANE_EDGE_Y[`, `laneRows[`, and literal 900/1800/1740 values outside tests during implementation.

## Migration Plan

This is a server-and-client geometry change with no persisted state. Deploy backend and frontend together, as usual on Render. Matches in progress during a deploy are dropped by the restart anyway. To roll back, revert the change.
