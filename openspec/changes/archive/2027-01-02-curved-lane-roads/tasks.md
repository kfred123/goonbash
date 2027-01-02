# Tasks

## 1. Shared curve geometry

- [x] 1.1 In `shared/src/lanes.ts`, replace the right-angled `buildLanePath` with a centripetal Catmull-Rom lane built from mirrored control points (design section 1). Resample it by arc length to about 40 units, clamp outward overshoot to the lane row (section 2), and build the red half and the lower lane by mirroring (section 3). `getLaneWaypoints` and `ARENA_LANES` keep their signatures.
- [x] 1.2 Add `laneEntryPoint(lane, base, clearance)` to `shared/src/lanes.ts` and export it from the shared index.
- [x] 1.3 Rewrite the right-angle assertions in `shared/src/lanes.test.ts` as property tests. Cover: endpoints at the bases, equal lane lengths, exact red/blue and top/bottom mirroring, maximum turn ≤ 15°, no point beyond the row, pinch gap ≥ 300, no self-intersection, and `laneEntryPoint`. Verify with `npm test --workspace=shared`.
- [x] 1.4 Add per-lane bounding-box pre-rejection to `TeamVision` in `shared/src/vision.ts`. Compare a fixed sightline benchmark before and after the curve. If the cost stays above 2× the baseline, raise the sampling step to 60. Record the numbers in this task's notes. Verify that the shared vision tests still pass.
  - Notes: 100k random sightlines took 249 ms on the old 4-point lanes, and 956 ms on the curve without pre-rejection (3.8x). With 8-segment bounding-box chunks and one circle per joint, the curve takes 340 ms (1.37x the old baseline; the old geometry itself now takes 112 ms). Sight-cost sums are unchanged.

## 2. Backend consumers

- [x] 2.1 Update `backend/src/rooms/towerPlacement.test.ts` and `laneTowerPairs.test.ts` for curved lanes. Assert: all 16 towers are on grass with clearance from every road segment, red towers mirror blue towers, and the midpoints are at 20%/40%. Verify with `npm test --workspace=backend`.
- [x] 2.2 Replace `path[1]` in `backend/src/rooms/botPolicy.ts` `orbitBase` and its callers with `laneEntryPoint`. Update `botRouting.test.ts`, `botObservation.test.ts`, and the base-detour tests in `lobbyLifecycle.test.ts` to target the entry point. Verify that the backend suite passes three times in a row.
- [x] 2.3 Add a movement test that runs one minion per lane from its base to the enemy base. Assert that its progress along the lane increases monotonically and that it arrives. Fix any fixtures that assumed the old corner coordinates (grep for `ARENA_LANES[`, `[1]` corners, and y = 232.74/967.26 used as on-road points away from the rows). Verify with `npm test --workspace=backend`.

## 3. Frontend and verification

- [x] 3.1 Run `npm test --workspace=frontend` and fix any harness bounds or fixtures that relied on right-angled roads.
- [x] 3.2 Play a local match in the browser with bots on both teams and capture a screenshot. Check:
  - the roads are smooth and leave each base diagonally;
  - the roads pinch toward the center;
  - all towers stand on grass;
  - the minimap shows the same curves;
  - minions and bots use both lanes.
- [x] 3.3 Update the README map description to describe the curved two-lane loop.

## Workflow follow-up

- Archive `two-lane-ring-map` before archiving this change, because both rewrite the same requirements.
