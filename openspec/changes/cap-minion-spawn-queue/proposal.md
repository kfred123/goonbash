# Proposal

## Why

Every 10-second wave queues one minion per lane for each team, and blocked spawns stay in a pending queue that is retried without limit. Nothing caps active or pending minions. In a headless playtest stalemate, a 12-minute simulated match took about 985 seconds of wall time, while other matches took 20–35 seconds. Simulation work grows without bound as the match goes on.

## What Changes

- Cap each team's minion population per lane, counting both active and pending minions. If a team lane is at its cap, the wave skips that lane instead of queuing another minion.
- Limit how many spawns can wait in each team lane. Later waves do not add to a lane whose pending slots are full, so the queue stays bounded during blocked-spawn stalemates.
- Retry every pending spawn on each tick, so one blocked lane or team cannot starve the others. Pending spawns still activate only at collision-safe positions.
- Make room under the cap again when a minion dies or a pending spawn activates. Clear all pending and lane-tracking state when the match ends or the room is disposed.
- Add a focused backend regression test. It runs many waves while spawns stay blocked and verifies that active and pending counts stay within the caps, every lane is retried, and spawning resumes when space clears.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `game-backend`: Add a requirement that bounds minion population and pending spawn retries during long or stalled matches.

## Impact

- Backend: `backend/src/rooms/GameRoom.ts` (`spawnWave`, `resolvePendingMinions`, minion removal, and `clearMovementState`). Per-minion lane tracking is server-only.
- Tests: Add regression coverage in `backend/src/rooms/movement.test.ts`. The existing saturated-wave test stays valid because two blocked waves fit within the pending limit.
- Protocol and shared schema: No changes. The client sees fewer minions only when a lane is at its cap.
