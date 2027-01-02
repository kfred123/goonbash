# Spec Delta

## MODIFIED Requirements

### Requirement: Show and Operate Progression in the Match HUD
The in-match HUD SHALL show the local player's level, XP progress toward the next level, and an explicitly labeled count of unspent skill points, including zero. It SHALL show each role ability's learned or locked state and current level. Purchases SHALL use an accessible bottom-center level-up control with an up arrow and `LVL`, visible only while an unspent skill point can be used.

#### Scenario: Player checks progression
- **WHEN** the local player's progression changes
- **THEN** the HUD displays the updated level, experience progress, and skill-point count

#### Scenario: Experience progress is shown within the current level
- **WHEN** the local player has earned 50 XP toward the 200 XP required to advance from level 2
- **THEN** the HUD displays a 25-percent-filled progress bar followed by `50 / 200 XP`, not a cumulative lifetime XP count

#### Scenario: Experience counter resets at the next level
- **WHEN** a level-1 player reaches exactly 100 XP and advances to level 2
- **THEN** the HUD displays an empty progress bar followed by `0 / 200 XP`

#### Scenario: Excess experience becomes progress in the new level
- **WHEN** a level-1 player with 90 XP receives a 50 XP reward
- **THEN** the player advances to level 2 and the HUD displays a 20-percent-filled progress bar followed by `40 / 200 XP`

#### Scenario: Player chooses an ability purchase
- **WHEN** the local player has an available skill point and selects an eligible skill's `+ 1` control in the level-up menu
- **THEN** the HUD sends a purchase request identifying that ability
- **AND** the HUD reflects the resulting server-authoritative ability state

#### Scenario: Open and cancel level-up menu
- **WHEN** the player opens the `↑ LVL` control
- **THEN** one `+ 1` control with an identifying icon per role skill appears in a row above it and the trigger becomes `X`
- **AND** selecting `X` hides the row and restores the trigger without spending a point

#### Scenario: Activation and upgrade are separate actions
- **WHEN** the player selects a ready ability's activation control
- **THEN** the HUD sends only an activation request or enters targeting as appropriate and does not request an upgrade or spend a skill point

#### Scenario: Upgrade does not activate the ability
- **WHEN** the player selects an ability's learn or upgrade control
- **THEN** the HUD sends only a purchase request and does not activate the ability

#### Scenario: Available skill points decrease after a purchase
- **WHEN** the server confirms a purchase that spends the player's last unspent skill point
- **THEN** the HUD shows zero available skill points and hides the menu and trigger without moving ability activation controls or disabling otherwise eligible activation

#### Scenario: Skill points are available for some abilities only
- **WHEN** the local player has an unspent skill point and their role has an unlearned, a partially learned, and a maxed ability
- **THEN** the opened menu offers purchase controls for the unlearned and partially learned abilities and shows the maxed choice as unavailable
- **AND** the available controls have accessible names identifying the ability and distinguishing learning from upgrading
- **AND** hidden choices cannot be clicked, tapped, or focused
