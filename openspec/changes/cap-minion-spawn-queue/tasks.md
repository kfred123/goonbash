# Tasks

## 1. Lane Accounting

- [ ] 1.1 Add server-only `minionLanes` tracking and the `MAX_MINIONS_PER_TEAM_LANE` and `MAX_PENDING_MINIONS_PER_TEAM_LANE` constants in `backend/src/rooms/GameRoom.ts`. Record each queued minion's `"<team>:<laneIndex>"` key in `spawnWave`. Verify with `npm run build --workspace=backend` (or `tsc --noEmit`).
- [ ] 1.2 Release lane entries in the minion-removal path and in `clearMovementState()`. Add a test in `backend/src/rooms/movement.test.ts` that kills minions in a capped lane and checks that the next wave spawns into that lane again.

## 2. Bounded Spawning and Retries

- [ ] 2.1 In `spawnWave`, skip a team lane when its active and pending count is at `MAX_MINIONS_PER_TEAM_LANE`, or when its pending count is at `MAX_PENDING_MINIONS_PER_TEAM_LANE`. Do not use a minion id for skipped spawns. Add a test that runs many waves with clear spawn areas and stalled minions, then checks the per-team-lane counts.
- [ ] 2.2 Change `resolvePendingMinions` to retry every pending entry on each tick instead of the first 12. Keep the one-time deferred warning and the rotation of failed entries. Add a test where one blocked lane does not delay activation in a clear lane.
- [ ] 2.3 Add a regression test for sustained blocked spawns. Block both bases' spawn areas and run dozens of waves through `room.update`. Check that `pendingMinions.size` never exceeds 12 and that no active minion overlaps a blocker. Then clear the blockers and check that pending spawns activate and waves resume up to the cap.
- [ ] 2.4 Confirm that the existing saturated-wave test still passes unchanged with `npm test --workspace=backend`.

## 3. Integration Check

- [ ] 3.1 Run the full backend suite with `npm test --workspace=backend`, and run the shared and frontend builds. Then run a long simulated stalemate, such as a minions-only match. Check that minion counts plateau and that tick time does not keep growing.
