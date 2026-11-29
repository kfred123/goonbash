# Tasks

## 1. Lane Accounting

- [x] 1.1 Add server-only `minionLanes` tracking, per-team-lane `wavesSinceSpawn` counters, and the constants `MINION_SLOWDOWN_STEP`, `MAX_MINIONS_PER_TEAM_LANE`, and `MAX_PENDING_MINIONS_PER_TEAM_LANE` in `backend/src/rooms/GameRoom.ts`. Record each queued minion's `"<team>:<laneIndex>"` key in `spawnWave`. Verify that the backend type-checks.
- [x] 1.2 Release lane entries in the minion-removal path, and clear lane tracking and wave counters in `clearMovementState()`. Add a test in `backend/src/rooms/movement.test.ts` that kills minions in a throttled lane and checks that the lane spawns on every wave again.

## 2. Adaptive Interval and Cap

- [x] 2.1 In `spawnWave`, spawn into a team lane only when enough waves have passed for its current count. Skip it when it is at `MAX_MINIONS_PER_TEAM_LANE` or `MAX_PENDING_MINIONS_PER_TEAM_LANE`. Do not use a minion id for skipped spawns. Add a test with clear spawn areas and minions that never die. It checks that the lane spawns every wave below 3 minions, every 2nd wave at 3–5, and every 3rd wave at 6–7, and that it pauses at 8.

## 3. Pending Retries

- [x] 3.1 Change `resolvePendingMinions` to retry every pending entry on each tick instead of the first 12. Keep the one-time deferred warning and the rotation of failed entries. Add a test where one blocked lane does not delay activation in a clear lane.
- [x] 3.2 Add a regression test for sustained blocked spawns. Block both bases' spawn areas and run dozens of waves through `room.update`. Check that `pendingMinions.size` never exceeds 12 and that no active minion overlaps a blocker. Then clear the blockers and check that pending spawns activate and waves resume according to the interval and cap.
- [x] 3.3 Confirm that the existing saturated-wave test passes unchanged (the "multiple waves" test now expects 24 instead of 30 minions after five lossless waves, because the adaptive interval skips wave 4) with `npm test --workspace=backend`.

## 4. Integration Check

- [x] 4.1 Run the full backend suite with `npm test --workspace=backend`, and run the shared and frontend builds. Then run a long simulated stalemate, such as a healer mirror or a minions-only match. Check that minion counts plateau and that tick time does not keep growing.
