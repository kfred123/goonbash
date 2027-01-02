# Design

## Context

See proposal.md for motivation. After `two-lane-ring-map`, each lane is a 4-point right-angled polyline, `[base, (base.x,row), (enemy.x,row), enemyBase]`. Every consumer already works on arbitrary polylines:

- `samplePathWithTangent`: tower placement.
- `isPointOnLane`: terrain speed, barricades, tower clearance.
- `nearestLaneTangent`: barricade angle.
- `TeamVision.sightCost`: segment corridors.
- `drawLaneStreets` and the minimap: canvas line strokes.
- Minion waypoint queues: reached within 1 unit.
- Bot `laneObjective`: projection onto segments.

The main exceptions are:
- `orbitBase` and several bot tests treat `path[1]` as the lane corner.
- `lanes.test.ts` asserts exact waypoint lists.

## Goals / Non-Goals

**Goals:**
- One shared, deterministic curve definition, sampled once at module load into `ARENA_LANES`.
- Medium curvature, as decided with the user:
  - the road leaves the base diagonally in a wide arc;
  - it follows the lane row;
  - it dips about 110 units toward the center at x = 1200.
- Lane length, mirror symmetry and tower fairness are preserved by construction.

**Non-Goals:**
- Organic, noisy road edges or decorations. That was option C; it can follow later as a frontend-only change.
- Changing road width, world size, base positions, tower count or wave size.
- Obstacles near the bases.

## Decisions

### 1. Centripetal Catmull-Rom through mirrored control points

Each lane is defined for blue→red by control points on the upper half. Mirroring yields the rest:
- red→blue by `x → 2400 − x`;
- the lower lane by `y → 1200 − y`.

Upper-lane control points (row = `LANE_EDGE_Y[0]`):

| Point | Role |
|---|---|
| (240, 600) | blue base |
| (330, 400) | diagonal exit |
| (520, row + 10) | arc onto the row |
| (760, row) | on the row |
| (1200, row + 110) | central pinch |
| mirrored points | red side |

The control points are expressed relative to bases, the row and the world width. They are not literal y values, so geometry factors still work.

Centripetal parameterization (α = 0.5) avoids cusps and self-intersections. The curve is resampled by arc length with a step of about 40 units, which gives about 60 points per lane.

A prototype measured:
- length ≈ 2334, about 12% shorter than the ring because of the diagonal exits;
- maximum turn between segments 8.8°;
- minimum radius ≈ 264;
- grass gap at the pinch ≈ 344.

**Alternatives considered:**
- **Filleted corners (arcs at the 90° turns).** Rejected: the map would still read as a rectangle, and the user chose option B.
- **Cubic Bézier chains.** They work too, but need hand-tuned tangent handles. Catmull-Rom passes through the control points, which makes tuning intuitive.
- **Sine offset along the row.** Simple, but it does not solve the vertical base exit.

### 2. Clamp outward overshoot to the lane row

Catmull-Rom overshoots slightly: the prototype reached row − 9 near x = 520. After sampling, each point's distance from the horizontal center is clamped to the row's distance. This keeps the row as the outermost centerline position, as the tilemap-rendering spec requires, and keeps the outer towers inside bounds. The clamp only affects a short, nearly flat stretch, so the resulting turn angle stays small. A test asserts the maximum turn angle.

### 3. Symmetry and equal length by construction

Only the blue-side half of the upper lane is built (base → pinch). The red-side half is its mirror, and the lower lane mirrors the whole lane. Sampling the half by arc length and mirroring keeps both teams' paths point-for-point identical. Tower fractions 20%/40% therefore land on mirrored positions.

**Alternative:** sample the full curve. Rejected, because floating-point sampling would break exact mirroring at the pinch.

### 4. Lane entry point for bots

Bots must not aim at `path[1]`, which now lies about 40 units from the base and inside the base footprint. A shared helper `laneEntryPoint(lane, base, clearance)` returns the first path point farther than `clearance` from the base. `orbitBase` and the related bot tests use it instead of `path[1]`.

### 5. Vision cost with more segments

`TeamVision.sightCost` loops over all segments, rejecting each by its bounding box. With about 120 segments instead of 6, each sightline does about 20× more bounding-box checks. Mitigation:
- store per-lane bounding boxes and skip whole lanes first;
- benchmark before and after with the existing vision tests (a fixed set of sightlines).

If the cost is still more than 2× the baseline, increase the sampling step to 60 units (maximum turn stays under 15°).

### 6. Tests move from exact points to properties

`lanes.test.ts` asserts properties instead of exact waypoint lists:
- start and end at the bases;
- equal lengths;
- exact red/blue and top/bottom mirrors;
- maximum turn angle ≤ 15°;
- no point further out than the row;
- pinch gap ≥ 300;
- no self-intersection.

Existing tests that pick "a point on the lane" use `pointAlongPath`.

## Risks / Trade-offs

- **[Trade-off] About 12% shorter lanes** make waves arrive and pushes happen slightly faster. → Accepted as part of compaction. Wave timing stays unchanged; revisit only if playtests show matches end too fast.
- **[Risk] Towers on the inner side of a bend overlap the road.** → The minimum radius (≈264) exceeds the tower offset plus footprint (≈164). `getLaneTowerPlacements` already throws if a footprint touches any road, and its test covers all 16 towers.
- **[Risk] Minions with detours skip or oscillate on dense waypoints.** → The waypoint reach tolerance and the detour logic are unchanged; with 40-unit spacing, a minion reaches at most one waypoint per tick. A wave-traversal test runs one minion from base to enemy base and asserts monotonic progress.
- **[Risk] Vision performance.** → See decision 5.
- **[Risk] The central pinch lets tanks cross between lanes quickly.** → Intended. It is still grass, so movement is slower and vision there is reduced.

## Migration Plan

Archive `two-lane-ring-map` first. This change rewrites the same requirements. No data migration is needed: the geometry is static and shared by client and server, so both deploy together as usual.
