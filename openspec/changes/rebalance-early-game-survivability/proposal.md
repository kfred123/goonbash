# Proposal

## Why

The current recovery loop favors dying: level-1 tanks respawn after only 2 seconds, while damaged units have no health recovery outside healer abilities. This makes early deaths frequent and low-cost instead of providing a slow, always-active recovery option.

## What Changes

- Add server-authoritative permanent health regeneration for all living player tanks.
- Heal at 1% of each tank's current maximum HP per second.
- Exclude dead tanks and clamp healed HP to each tank's current maximum.
- Rebalance the respawn delay so early deaths carry a meaningful cost while preserving the existing level-scaled progression.
- Keep role base HP and healer abilities unchanged.
- Add focused combat tests for passive-healing eligibility and respawn timing.

## Capabilities

### New Capabilities

- `passive-healing`: Living player tanks recover 1% of their current maximum HP per second while the match is running, with server-authoritative tick healing and clear exclusions for dead tanks and minions.

### Modified Capabilities

- `player-respawn`: Change the respawn-delay formula and tests from the current exact `level * 2000 ms` behavior to a minimum early-game delay with continued level scaling.

## Impact

- Backend: `backend/src/rooms/GameRoom.ts` gains a passive-healing simulation step; `backend/src/rooms/combat.ts` changes the respawn-delay helper.
- Shared data: player-tank maximum-HP values are reused to derive the passive healing rate; no protocol field is required.
- Tests: focused Node test coverage in `backend/src/rooms/combat.test.ts` and relevant room integration tests.
- UI: no new controls or persistent state are required; existing health bars and respawn countdowns remain the presentation surface.
- No dependencies or database migrations.
