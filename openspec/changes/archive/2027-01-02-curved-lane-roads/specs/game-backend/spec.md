## MODIFIED Requirements

### Requirement: Manage Minion AI
The backend SHALL handle the spawning and automated movement/targeting logic of the minions, using a single shared lane path definition (two mirrored lanes, each a smooth curve without sharp corners: leaving the owning base diagonally, following its lane row with a gentle inward bend toward the map center, then entering the enemy base diagonally) that is also used to derive roadside tower-pair checkpoints and the visually rendered streets. Tower-pair midpoints SHALL follow that lane path, with individual towers offset onto grass on opposite sides rather than positioned on the road; minion waypoints and street geometry SHALL remain unchanged. Living minions SHALL contribute shared team vision. Minions SHALL hold position to automatically engage team-visible enemies within fire range instead of advancing toward their waypoint, and resume their lane path when no visible enemy remains in range. Advancing minions SHALL locally avoid living minions, living lane towers, and living main bases without overlapping them, while remaining able to pass through player tanks. Detours SHALL preserve the shared lane path as the objective rather than modify tower positions or rendered streets. Wave spawning SHALL use clear positions near the owning base rather than overlapping the base or other minions.

#### Scenario: Minion spawning
- **WHEN** the spawn timer reaches zero
- **THEN** the server spawns a new wave of minions at clear positions near each base and sets their initial waypoints along the shared lane path definition
- **AND** those living minions begin contributing vision using their configured absolute sight ranges

#### Scenario: Two lanes without a middle route
- **WHEN** a wave is spawned for either team
- **THEN** its minions are assigned only to the upper or lower lane
- **AND** no minion waypoint lies in the grass area between the two lanes

#### Scenario: Smooth curved lane path
- **WHEN** a minion follows its lane from its own base
- **THEN** its path turns by no more than a small angle between consecutive path segments, with no right-angled corner
- **AND** the path never lies further from the map's horizontal center line than its lane row
- **AND** both lanes have the same path length, and each lane is mirror-symmetric between the two teams

#### Scenario: Central pinch point
- **WHEN** the two lanes are compared at the horizontal map center
- **THEN** both lane centerlines lie closer to the map center than their lane rows
- **AND** the grass between the two roads remains clear and free of minion waypoints

#### Scenario: Lane path reused for towers
- **WHEN** a match transitions to the "started" phase and lane towers are placed
- **THEN** each tower-pair midpoint is computed from the same lane path definition used for minion waypoints
- **AND** its members are placed on opposite grass verges with their full structure footprints clear of the road and its border, without changing the minion path or rendered street

#### Scenario: Minion encounters an enemy
- **WHEN** a minion has a team-visible enemy-team unit within its fire range
- **THEN** the minion stops advancing toward its waypoint and targets and fires at that enemy for as long as a visible enemy remains in range

#### Scenario: Minion loses its target
- **WHEN** a minion no longer has any team-visible enemy-team unit within its fire range because enemies died, left range, became concealed, or were destroyed
- **THEN** the minion resumes moving toward its waypoint along the shared lane path, avoiding blocking entities on the way

#### Scenario: Minion clears an obstacle
- **WHEN** a minion has detoured around a living structure or another living minion
- **THEN** it continues toward the same lane objective without skipping remaining lane segments
