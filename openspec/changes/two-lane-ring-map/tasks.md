# Tasks

## 1. Shared geometry

- [ ] 1.1 In `shared/src/worldScale.ts`, set the baseline height to 1200 and derive the vertical center as `height / 2` instead of `middleLaneY`. Make `laneRows` a 2-tuple at `center ± laneSpacing / 2`, and validate both outer road borders against 0 and the height. Update `worldScale.test.ts` and verify with `npm test --workspace=shared`:
  - default rows are 232.74/967.26
  - baseline factors give 225/975
  - out-of-bounds factors throw
- [ ] 1.2 In `shared/src/lanes.ts`, replace the diagonal `buildLanePath` with right-angled waypoints `[base, (base.x, row), (enemyBase.x, row), enemyBase]`, and remove `LANE_TURN_X` and its export from `index.ts`. Update `lanes.test.ts` and verify with `npm test --workspace=shared`:
  - 2 lanes
  - exact waypoints for both directions
  - equal path lengths
  - no waypoint between the rows
- [ ] 1.3 In `shared/src/arena.ts`, move the bases to (240, 600) and (2160, 600) and keep the width at 2400. Fix shared tests that assume 3 lanes, y = 900, or height 1800 (`barricade.test.ts`, `mortar.test.ts`, vision tests). Use coordinates derived from `ARENA_LANES` or `LANE_EDGE_Y` where a test needs an on-lane point. Verify the shared suite passes and `npm run build --workspace=shared` succeeds.

## 2. Backend

- [ ] 2.1 Verify tower placement yields 16 towers (4 per team per lane), with pair midpoints at 20%/40% on the horizontal sections. Add or update a backend test asserting that every tower footprint has positive clearance from all road borders, including the vertical base connectors, and stays inside the 2400×1200 bounds. Run with `npm test --workspace=backend`.
- [ ] 2.2 Verify waves spawn only for lane indices 0/1 and that the per-team-lane cap of 8 still applies, giving at most 16 minions per team. Update spawn, cap, and collision tests that assume 3 lanes or 6 pending entries per wave. Run with `npm test --workspace=backend`.
- [ ] 2.3 In `backend/src/rooms/botPolicy.ts`, remove the middle-lane priority and the middle-lane fallback. When the own base blocks the goal, route to the chosen lane's own corner waypoint. Update `botRouting.test.ts` and `botObservation.test.ts` fixtures to use lane-derived coordinates, and add a test that a bot standing at its base reaches a lane corner on either side. Run with `npm test --workspace=backend`.
- [ ] 2.4 Grep backend sources for remaining `ARENA_LANES[`, `LANE_EDGE_Y[`, and literal 900/1800/1740 world values, fix any 3-lane assumptions, and rewrite affected test fixtures (for example `collisionReplication`, `lobbyLifecycle`, `combat` bounds, `barricade`, `healerAura`) to stay valid in the 1200-high world. Verify the full backend suite passes.

## 3. Frontend

- [ ] 3.1 Trim `frontend/public/assets/maps/arena.json` to 38×19 tiles with exactly 722 grass tile IDs. Verify the file is valid JSON with `width: 38`, `height: 19`, and `layers[0].data.length === 722`.
- [ ] 3.2 Confirm street drawing, the minimap, and fog use the shared lanes and world size without 3-lane or 1800-height constants. Update `cameraZoom.test.ts` and any frontend tests with y = 900 lane fixtures for the new height. Verify with `npm test --workspace=frontend` and `npm run build --workspace=frontend`.
- [ ] 3.3 Update the lane description in `readme.md` to two lanes forming a ring, with 2 tower pairs per team per lane. Verify the README no longer mentions three lanes.

## 4. Integration check

- [ ] 4.1 Start backend and frontend locally and play a bot match. Check that:
  - two straight lanes form a ring through both bases, with grass in the middle and no minions there
  - 16 towers stand on grass beside the roads
  - minions of both teams use both lanes
  - bots leave the base onto both lanes
  - the minimap shows a 2:1 arena
  - the camera cannot scroll beyond 1200 height, including in Android landscape (`frontend/tests/android.html`)
