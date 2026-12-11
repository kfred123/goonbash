## MODIFIED Requirements

### Requirement: Award Kill Experience to Nearby Players
The system SHALL award the same fixed experience reward to every living player tank of the scoring team within 500 world units of a minion, player-tank, or tower death, regardless of damage dealt. The scoring team is the team opposing the victim; the victim's team SHALL receive no experience. A minion kill SHALL award 10 experience, and a player-tank kill or tower destruction SHALL award 50 experience.

#### Scenario: Nearby players share a minion reward
- **WHEN** an enemy minion dies and multiple living player tanks of the scoring team are within 500 world units of its death position
- **THEN** each of those tanks receives 10 experience, independent of damage dealt

#### Scenario: Nearby players share a player reward
- **WHEN** an enemy player tank dies and multiple living player tanks of the scoring team are within 500 world units of its death position
- **THEN** each of those tanks receives 50 experience, independent of damage dealt

#### Scenario: Tower destruction rewards the scoring team
- **WHEN** a tower is destroyed and living player tanks of the opposing team are within 500 world units of it
- **THEN** each of those tanks receives 50 experience

#### Scenario: Victim's team receives nothing
- **WHEN** a minion, player tank, or tower dies and living player tanks of the victim's own team are within 500 world units
- **THEN** those tanks receive no experience for that death

#### Scenario: Supporting player without damage still earns experience
- **WHEN** a scoring-team tank that dealt no damage stands within 500 world units of the death
- **THEN** it receives the full reward

#### Scenario: Player is outside the reward radius
- **WHEN** a minion, player tank, or tower dies more than 500 world units from a living scoring-team tank
- **THEN** that tank receives no experience for that death

#### Scenario: Dead tanks receive nothing
- **WHEN** a scoring-team tank is dead at the time of the kill
- **THEN** it receives no experience
