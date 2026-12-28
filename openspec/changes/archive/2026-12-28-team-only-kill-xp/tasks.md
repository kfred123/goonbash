# Tasks

## 1. Shared constants

- [x] 1.1 Add `KILL_XP_TOWER` (50) to `shared/src/progression.ts`, and verify `npm test --workspace=shared` (or the shared test command) passes

## 2. Backend XP distribution

- [x] 2.1 Filter eligible tanks by scoring team (opposite of victim team) in `progressionService.ts` and update `distributeKillXp` to take the victim team and reward amount; verify with updated tests in `progressionService.test.ts` (enemy-only, victim team gets nothing, radius, dead tanks, no damage required)
- [x] 2.2 Pass victim team for tank and minion deaths in `GameRoom.applyDamage` and award `KILL_XP_TOWER` when a tower dies; verify with a test in `towerProgression.test.ts` or `progressionService.test.ts` that tower destruction rewards only nearby opposing tanks
- [x] 2.3 Run `cd backend && npx tsx --test "src/**/*.test.ts"` and verify all tests pass

## 3. Spec

- [x] 3.1 Run `openspec validate team-only-kill-xp --strict` and verify it passes
