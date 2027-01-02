# Proposal

## Why

The current arena has three lanes of unequal length. The middle lane is about 29% shorter than the outer lanes, and much of the 2400×1800 map is unused grass. The original game (Casual Collective "Minions") uses two parallel lanes that start beside each base. Moving to that layout makes the map more compact, gives both lanes the same length, and makes every lost lane tower reduce base protection.

## What Changes

- **BREAKING** Reduce the arena from three lanes to two parallel, mirrored lanes (upper and lower). Remove the middle lane completely. Minions do not travel through the central area.
- **BREAKING** Change each lane path into a right-angled "ring" side: base → straight vertical road to the lane row → straight horizontal road to the enemy side → straight vertical road into the enemy base. Together the two lanes form a closed road ring through both bases. Diagonal approaches are removed.
- **BREAKING** Reduce the arena height from 1800 to 1200 world units. Keep the width at 2400. Move the bases to the new vertical center (y = 600). Keep their x positions.
- Keep the existing road width, border width, clear grass gap between parallel lanes, and grass/road terrain rules. The grass between the lanes stays walkable at the existing grass speed and vision rules.
- Keep two roadside tower pairs per team per lane at 20% and 40% of the path. The result is 8 towers per team (16 total). At 10% per tower, the existing 80% base-protection cap now matches the full tower count.
- Keep the per-lane minion cap at 8, giving 16 minions per team.
- Replace nearest-lane bot behavior with a committed, tactical lane choice per life: bots spread across lanes, prefer lanes where their own towers stand or where the team has seen enemy towers fall, with some randomness.
- Regenerate the arena tilemap for the smaller height. Minimap and camera limits follow the new world size.
- Out of scope: static obstacles in front of the bases, as seen in the original game. These may be added in a later change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lane-towers`: Tower count and placement for two lanes on a right-angled ring path.
- `game-backend`: Minion lane path definition changes from three lanes with diagonals to two right-angled ring lanes.
- `game-frontend`: Rendered streets follow the two right-angled lanes.
- `tilemap-rendering`: Arena size changes to 2400×1200 and the tile grid shrinks accordingly. Lane geometry is defined for two lanes around a vertical center instead of three lanes around a middle lane.
- `computer-controlled-players`: Bots commit to a tactically chosen lane per life instead of following the nearest lane.

## Impact

- Shared: `worldScale.ts`, `lanes.ts`, and `arena.ts` (world height, base positions, lane rows, and lane path shape) and their tests. Barricade, mortar, and vision bounds use the new world size automatically.
- Backend: tower placement, minion spawning and wave counts (now 2 lanes), and bot lane objectives in `botPolicy.ts`. Also tests that assume 3 lanes, 24 towers, or y = 900.
- Frontend: `arena.json` tilemap (38×19 tiles), street drawing, minimap aspect ratio, and camera minimum zoom, which is derived from world size.
- Docs: README lane description.
- No network protocol or dependency changes. Matches in progress during a deployment are not migrated.
