# Spec Delta

## MODIFIED Requirements

### Requirement: Ability HUD Display
The in-match HUD SHALL show every ability available to the local player's role as a distinct icon without a persistent ability-name label. Each slot SHALL show its independent learned or locked state, learned level, and cooldown. Role assignment alone SHALL NOT make an ability ready. All activation and purchase hit regions SHALL remain distinguishable and non-overlapping across supported viewport sizes and resize events.

#### Scenario: HUD shows ability icon
- **WHEN** the local player's tank has a role assigned
- **THEN** the HUD displays an icon for every ability available to that role, including each ability's learned or locked state
- **AND** each activation control has an accessible name identifying the ability

#### Scenario: HUD reflects independent cooldowns
- **WHEN** one learned ability is on cooldown and another learned ability is ready
- **THEN** the HUD shows the remaining cooldown only for the ability that is cooling down
- **AND** the other ability remains available

#### Scenario: HUD reflects cooldown
- **WHEN** a learned ability is on cooldown
- **THEN** the HUD visually indicates that ability's remaining cooldown with a fill or countdown
- **AND** once its cooldown elapses the HUD indicates that ability is ready

#### Scenario: Ability levels are independent
- **WHEN** the local player upgrades one ability
- **THEN** the HUD updates that ability's level without changing another ability's level

#### Scenario: Three Damagedealer slots
- **WHEN** the local player is a Damagedealer
- **THEN** the HUD displays Rapid Fire, Homing Rocket, and Mortar in that order with independent activation and purchase controls and the labeled shortcuts SPACE, E, and R on keyboard layouts

#### Scenario: Other roles retain their controls and shortcuts
- **WHEN** the local player is a Tank, Healer, or Scout
- **THEN** the HUD preserves the role's independent ability controls and keyboard shortcuts

#### Scenario: Viewport changes
- **WHEN** the viewport is resized within supported sizes while three Damagedealer slots and the level-up menu are open
- **THEN** all three slots and purchase controls remain visible and usable without overlapping hit regions

## ADDED Requirements

### Requirement: Compact HUD preserves usable arena space
The compact HUD SHALL overlay the ability icons in an L at the bottom right and leave more viewport area visible and available for arena interaction on landscape tablets at the same viewport, insets, zoom, and match state than the previous HUD. HUD controls SHALL NOT intercept arena input outside their intended hit regions.

#### Scenario: Role abilities occupy the corner
- **WHEN** three role abilities are visible
- **THEN** the third icon is in the lower-right corner, the first is immediately left of it, and the second is immediately above it

#### Scenario: Compare arena space on a landscape tablet
- **WHEN** the old and compact HUD are shown on the same landscape tablet viewport with three skills, each at an upgradeable level and with an unspent skill point
- **THEN** the compact HUD leaves a larger visible, tappable arena area after accounting for reserved or covered regions

#### Scenario: Aim near the HUD
- **WHEN** the player taps or clicks a HUD control while aiming a targeted ability
- **THEN** the input does not confirm the target or issue a move or attack command
- **AND** tapping or clicking eligible uncovered arena space next to the HUD still follows the normal targeting flow
