# Design

## Context

`GameRoom.spawnWave()` runs every 10 seconds. It adds one `PendingMinion` to `pendingMinions` for each team and lane, which is 6 entries with 3 lanes. `resolvePendingMinions()` runs on every tick. It takes at most the first 12 entries, calls `findLaneSpawn` for each one, and rotates failed entries to the back of the map. Nothing limits how many entries the map can hold, or how many active minions a team can have. Dead minions are removed in the entity-removal path (`state.minions.delete`, `minionPaths`, `minionDetours`). `clearMovementState()` empties the pending map when the match ends or the room is disposed. See proposal.md for the stalemate evidence.

## Goals / Non-Goals

**Goals:**
- Keep active and pending minions within fixed limits, no matter how long a match lasts.
- Keep the per-tick spawn-retry cost bounded by a constant, and retry every pending spawn on each tick.
- Keep existing behavior when the limits are not reached: wave cadence, lane identity, collision-safe activation, and deferred-spawn warnings.

**Non-Goals:**
- Changing wave timing, minion stats, or lane paths.
- Optimizing movement or collision checks beyond bounding the number of minions.
- Adding client-visible state or protocol changes.

## Decisions

1. **Count per team lane.** Track each active or pending minion in a server-only `minionLanes: Map<string, string>` from minion id to `"<team>:<laneIndex>"`. Derive the per-key counts from that map when a wave spawns; at most a few dozen entries are involved. The `Minion` schema is not changed.
   - *Alternative:* add a `lane` field to the shared `Minion` schema. Rejected because it changes replication for a server-only concern.
   - *Alternative:* use one global cap. Rejected because one stalled lane could use the whole budget and stop spawning in healthy lanes.

2. **Use constants in `GameRoom.ts`.** Set `MAX_MINIONS_PER_TEAM_LANE = 8` for active and pending minions together, and `MAX_PENDING_MINIONS_PER_TEAM_LANE = 2`. With 2 teams and 3 lanes, the global limits are 48 minions and 12 pending spawns. A pending limit of 2 keeps the existing test passing: two blocked waves queue 12 entries. The per-lane cap of 8 allows several waves to stack in a lane before spawning stops.
   - *Alternative:* skip a wave whenever any spawn for that lane is pending. Rejected because it changes existing behavior more than needed.

3. **Skip at enqueue time; do not evict.** At the cap, `spawnWave` does not create the minion for that lane, and it does not increment `nextMinionId`. Pending entries that already exist are never dropped. This keeps each minion's identity and the spawn order predictable.

4. **Retry every pending spawn on each tick.** Pending spawns are limited to 12, so `resolvePendingMinions` can process the whole map. It iterates over a copy and still rotates failed entries for stable ordering. This removes the fixed batch of 12 and keeps per-tick work bounded.

5. **Release capacity on removal.** When a minion dies, the entity-removal path deletes its `minionLanes` entry. `clearMovementState()` clears `minionLanes` together with the pending, path, and detour maps.

## Risks / Trade-offs

- [Lane accounting can drift if a removal path is missed, which would permanently block a lane.] → Delete the lane entry in the same place where `minionPaths` and `minionDetours` are deleted. Add a test that kills minions and checks that capacity returns.
- [The cap changes gameplay in very long pushes because waves can be skipped.] → The cap of 8 per lane is above the number of minions normally alive in a lane. The constant is easy to adjust after playtests.
- [Skipped waves make stalemates less visible.] → Keep the existing one-time warning for deferred spawns. Skipping at the cap is silent so logs do not fill up.

## Migration Plan

The change is server-only and has no persisted state. Rollback is a normal revert.
