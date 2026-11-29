# Proposal

## Why

Every 10-second wave queues one minion per lane for each team, and blocked spawns stay in a pending queue that is retried without limit. Nothing caps active or pending minions. When minions stop dying, for example in a healer mirror where auras keep healing them or while a spawn area stays blocked, the minion population keeps growing. In a headless playtest stalemate, a 12-minute simulated match took about 985 seconds of wall time, while other matches took 20–35 seconds.

## What Changes

- **Adaptive spawn interval (primary mechanic):** Each team lane spawns less often as its own minion count grows. The count includes active minions and pending spawns. Waves keep their 10-second rhythm, but a crowded team lane sits out waves. With few minions in a lane, every wave spawns as before.
- **Hard cap (safety net):** When a team lane reaches its maximum minion count, it pauses until minions die. This bounds the population even when minions never die.
- **Bounded pending queue:** At most 2 spawns can wait in each team lane. Later waves skip a lane whose pending slots are full.
- **No starvation:** Every pending spawn is retried on each tick, so one blocked lane or team cannot delay the others. Pending spawns still activate only at collision-safe positions.
- **Releasing slots:** A minion's slot is released when it dies. All lane tracking is cleared when the match ends or the room is disposed.
- **Tests:** Add backend regression tests for the adaptive interval, the hard cap, and sustained blocked spawns.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `game-backend`: Add requirements for an adaptive per-lane spawn interval, a minion population cap, and bounded pending spawn retries.

## Impact

- Backend: `backend/src/rooms/GameRoom.ts` (`spawnWave`, `resolvePendingMinions`, minion removal, and `clearMovementState`). Lane tracking is server-only.
- Tests: Add regression coverage in `backend/src/rooms/movement.test.ts`. The existing saturated-wave test stays valid because two blocked waves fit within the pending limit and below the interval threshold.
- Gameplay: Lanes with few minions behave as before. Crowded lanes reinforce more slowly.
- Protocol and shared schema: No changes.
