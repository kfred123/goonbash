## MODIFIED Requirements

### Requirement: Render Game World
The frontend SHALL render the 2D game world using an HTML5 canvas engine, including an image-textured tilemap arena background, tanks, minions, bases, lane towers, in-flight projectiles, and player/unit health bars. It SHALL draw only the portion of the world within the camera's viewport rather than fitting the entire map on screen. Visible streets SHALL follow the same lane path geometry the backend uses for minion movement and tower placement, with entities rendered above the tilemap. Terrain outside the local team's current shared vision SHALL be dimmed. Enemy entity presentation SHALL be shown only within team vision, while allied presentation follows existing life-state rules. Projectile rendering SHALL follow the visibility rules in unit-combat-targeting.

#### Scenario: Rendering game state
- **WHEN** a state update is received from the server
- **THEN** the frontend updates the positions and animations of eligible allied and team-visible enemy entities currently within the camera's viewport, including lane towers, above the tilemap background

#### Scenario: Streets match lane paths
- **WHEN** the arena is rendered
- **THEN** the drawn street for each of the two lanes visually follows that lane's actual right-angled path (vertical from the base, horizontal along the lane row, vertical into the enemy base) rather than a fixed, independently authored tile layout
- **AND** the two lanes together form one closed road ring through both bases, with grass and no street between the lane rows

#### Scenario: Rendering combat feedback
- **WHEN** a projectile is added to or removed from the replicated game state, or a unit's HP changes
- **THEN** the frontend renders eligible projectiles traveling toward their targets while present and within the viewport, and updates health bars only for entities whose presentation is visible

#### Scenario: Rendering player death and respawn
- **WHEN** a player tank's state changes to dead or back to alive
- **THEN** the frontend hides the tank's sprite, name, decorations, and health bar while dead, and shows them at the respawned position once alive and within the viewport if allied or currently team-visible

#### Scenario: Arena background is visible on game start
- **WHEN** the arena phase starts and the game world is displayed
- **THEN** the tilemap background and initial team fog are rendered before enemy entities can appear

#### Scenario: World larger than the viewport
- **WHEN** the game world's dimensions exceed the size of the visible screen
- **THEN** the frontend does not attempt to fit the whole world on screen at once, relying on the camera to determine what is currently visible
- **AND** the minimap provides the separate whole-arena overview

#### Scenario: Enemy becomes concealed between render frames
- **WHEN** a state update places an enemy outside current team vision
- **THEN** its entire presentation is hidden on that update even if interpolation or a deferred fog texture refresh would otherwise keep it onscreen

#### Scenario: Late effect callback for a concealed enemy
- **WHEN** a tween or state callback updates an enemy effect after that enemy loses team visibility
- **THEN** the callback does not reshow the effect or expose the concealed enemy

#### Scenario: Network removes a concealed entity
- **WHEN** an entity is removed from the receiving client's visibility-scoped state
- **THEN** the frontend destroys its complete presentation, health bar, effects, interpolation, shot-count cache and any target markers as applicable, and removes its minimap dot without treating concealment as a death event

#### Scenario: Network restores an unchanged structure
- **WHEN** a stationary enemy base or tower is added again after a scout reveals it
- **THEN** its current allowed appearance is recreated without replaying shots missed while concealed
