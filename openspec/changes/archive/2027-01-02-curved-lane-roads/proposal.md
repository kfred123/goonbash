# Proposal

## Why

The two-lane ring map reads as an artificial rectangular frame: roads leave each base vertically, turn at 90°, and run perfectly straight. Gently curved roads make the arena look organic. A narrower pinch point mid-map also gives players a faster rotation spot between the lanes, while both lanes stay equally long and mirrored so the map remains fair.

## What Changes

- **BREAKING** Replace each right-angled lane with a smooth, continuous curve. The road leaves the base diagonally in a wide arc, runs along the lane row, and dips toward the map center around x = 1200 before mirroring back into the enemy base. It has no sharp corners.
- The lane curve is sampled into a dense polyline, and all existing consumers use that polyline unchanged: minion waypoints, tower placement, bot lane projection, road rendering, minimap, terrain speed, barricade placement, and road-based vision.
- The lane rows stay the outermost road positions. Curves only bend inward toward the center, so outer towers and world bounds remain valid.
- Tower pairs stay at 20%/40% of the (new) lane length and keep a positive clearance from every road on curved sections.
- Bots that route around their base aim at the lane's entry point instead of the former vertical corner.
- Lanes remain mirror-symmetric: left/right between the teams and top/bottom between the lanes. Both lanes have equal length.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `game-backend`: The lane path definition becomes a smooth mirrored curve instead of right-angled segments.
- `game-frontend`: Rendered streets follow the curved lane paths.
- `lane-towers`: Tower pairs are placed on curved road sections with clearance on both sides.
- `tilemap-rendering`: Lane rows become the outermost centerline positions, and a minimum grass gap applies at the central pinch.

## Impact

- `shared/src/lanes.ts`, `shared/src/arena.ts`: curve construction and sampling; lane tests change from exact waypoint lists to property checks (length, symmetry, smoothness, bounds).
- `backend/src/rooms/towerPlacement.ts` and tests: placement on curved sections.
- `backend/src/rooms/botPolicy.ts` and bot routing tests: lane entry point instead of `path[1]`.
- `shared/src/vision.ts`: many more road segments per sightline query, which may need a cheap per-lane bounding-box pre-filter.
- `frontend/src/GameScene.ts`, `FogPresentation.ts`: no logic change expected; visual verification only.
- Builds on the unarchived `two-lane-ring-map` change, which must be archived first.
