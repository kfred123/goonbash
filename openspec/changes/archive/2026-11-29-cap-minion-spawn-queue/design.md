# Design

## Context

`GameRoom.spawnWave()` runs every 10 seconds. It adds one `PendingMinion` to `pendingMinions` for each team and lane, which is 6 entries with 3 lanes. `resolvePendingMinions()` runs on every tick. It takes at most the first 12 entries, calls `findLaneSpawn` for each one, and rotates failed entries to the back. Nothing limits how many entries can exist, or how many minions a team can have. Healer auras also heal allied minions, so in mirrored matches minions can stop dying entirely. Dead minions are removed in the entity-removal path (`state.minions.delete`, `minionPaths`, `minionDetours`). `clearMovementState()` empties the pending map when the match ends or the room is disposed. See proposal.md for the stalemate evidence.

## Goals / Non-Goals

**Goals:**
- Throttle crowded lanes smoothly, so that hitting the hard cap is rare in normal play.
- Keep active and pending minions within fixed limits, no matter how long a match lasts or whether minions die.
- Keep the per-tick spawn-retry cost bounded by a constant, and retry every pending spawn on each tick.
- Keep current behavior in uncrowded lanes: wave cadence, lane identity, collision-safe activation, and deferred-spawn warnings.

**Non-Goals:**
- Changing the base wave period (10 s), minion stats, or lane paths.
- Optimizing movement or collision checks beyond bounding the number of minions.
- Adding client-visible state or protocol changes.

## Decisions

1. **Count per team lane.** Track each active or pending minion in a server-only `minionLanes: Map<string, string>` from minion id to `"<team>:<laneIndex>"`. Derive per-key counts from this map when a wave fires; it has at most a few dozen entries. The `Minion` schema is not changed.
   - *Alternative:* count per team. Rejected because one stalled lane would throttle healthy lanes too.
   - *Alternative:* add a `lane` field to the shared schema. Rejected because it changes replication for a server-only concern.

2. **Adaptive interval in whole waves.** Keep the global 10-second wave timer. For each team lane, store `wavesSinceSpawn`. A team lane spawns on a wave when `wavesSinceSpawn + 1 >= 1 + floor(count / MINION_SLOWDOWN_STEP)`; otherwise it increments the counter. With `MINION_SLOWDOWN_STEP = 3`, a team lane with 0–2 minions spawns every wave (10 s), with 3–5 every 2nd wave (20 s), and with 6–7 every 3rd wave (30 s).
   - *Alternative:* separate continuous timers per team lane. Rejected because minions from different lanes would no longer arrive together, and timing would be harder to test.
   - *Alternative:* a larger fixed wave period. Rejected because it does not bound the population when minions stop dying, and it slows down healthy lanes too.

3. **Hard cap as a safety net.** `MAX_MINIONS_PER_TEAM_LANE = 8` (active and pending together). At or above it, a team lane pauses. With 2 teams and 3 lanes, the global maximum is 48 minions. The cap acts as an infinite interval, so the population is bounded even if no minion ever dies.

4. **Pending limit.** `MAX_PENDING_MINIONS_PER_TEAM_LANE = 2`, so at most 12 pending spawns exist globally. A wave skips a team lane whose pending slots are full. Existing pending entries are never evicted. Skipped spawns do not use up a `nextMinionId`. The existing test that calls `spawnWave()` twice directly still produces 12 pending entries, because a count of 1 is below the first slowdown threshold.

5. **Retry every pending spawn on each tick.** Because the queue is bounded, `resolvePendingMinions` processes the whole map, iterating over a copy and rotating failed entries for stable ordering.

6. **Release capacity on removal.** When a minion dies, the entity-removal path deletes its `minionLanes` entry. `clearMovementState()` clears `minionLanes` and the per-lane wave counters together with the pending, path, and detour maps.

## Risks / Trade-offs

- [Lane accounting can drift if a removal path is missed, which would throttle or block a lane permanently.] → Delete the lane entry where `minionPaths` and `minionDetours` are deleted. Add a test that kills minions and checks that spawning returns to every wave.
- [Crowded lanes reinforce more slowly, which changes how long pushes play out.] → Lanes with fewer than 3 minions are unaffected. The step and cap constants are easy to adjust after playtests.
- [Skipped waves make stalemates less visible.] → Keep the existing one-time warning for deferred spawns. Throttling and capping are silent so logs do not fill up.

## Migration Plan

The change is server-only and has no persisted state. Rollback is a normal revert.
