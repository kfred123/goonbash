## MODIFIED Requirements

### Requirement: Enemy-Only Area Damage and Building Bonus
At impact, Mortar SHALL damage each living enemy player tank, minion, lane tower, and main base whose center lies within or exactly on a 120-world-unit radius around the landing point, including enemies concealed by fog. Each eligible entity SHALL receive at most one hit, with no distance falloff. Allies, the shooter, dead units, and destroyed structures SHALL NOT take Mortar damage.

Base blast damage SHALL equal the shooter's role- and progression-adjusted fire damage at launch multiplied by `2.0 + 0.2 * (Mortar level at launch - 1)`. Towers and main bases SHALL receive a further `1.5` damage multiplier; tanks and minions SHALL NOT receive this building multiplier. Launch-time values SHALL remain fixed for that shell even if progression changes in flight.

#### Scenario: Multiple target types in the blast
- **WHEN** a rank-1 Mortar launched with 12 fire damage impacts with an enemy tank, minion, tower, and base inside its radius
- **THEN** the tank and minion each receive 24 damage before existing mitigation
- **AND** the tower and base each receive 36 damage before existing mitigation, unless the match has already ended

#### Scenario: Rank-10 damage
- **WHEN** a rank-10 Mortar launches with 12 fire damage
- **THEN** its blast damage is 45.6 against units before mitigation and 68.4 against buildings before mitigation

#### Scenario: Blast boundary uses entity centers
- **WHEN** enemies have centers at distances of 120 and 120.01 world units from impact
- **THEN** the first takes one full hit and the second takes no damage regardless of sprite or hitbox size

#### Scenario: Allied or destroyed entity in the blast
- **WHEN** the blast overlaps allies, the shooter, dead tanks, or ruined towers
- **THEN** those entities take no Mortar damage

#### Scenario: Upgrade during flight
- **WHEN** the shooter gains fire damage or upgrades Mortar after launching a shell
- **THEN** that shell retains its original damage while subsequent shells use the upgraded values

## ADDED Requirements

### Requirement: Bot Mortar Siege Commitment
Bots SHALL choose Mortar targets only from currently team-visible enemies within Mortar range. Towers and main bases SHALL additionally be within the bot's normal attack range before being chosen, including fallback selection. Mobile-unit Mortar targeting SHALL retain full Mortar range. Bots SHALL NOT reuse concealed structure coordinates.

#### Scenario: Visible distant structure
- **WHEN** a ready bot sees a tower or base within Mortar range but outside its normal attack range
- **THEN** it does not select that structure for Mortar, even when no other target is available

#### Scenario: Committed structure siege
- **WHEN** a ready bot sees a tower or base exactly at or inside both its normal attack range and Mortar range
- **THEN** that structure remains eligible for Mortar

#### Scenario: Mobile target beyond normal attack range
- **WHEN** an excluded distant structure and a visible mobile enemy within Mortar range are available to a bot with only Mortar ready
- **THEN** the bot selects the mobile enemy's current coordinates

#### Scenario: Structure becomes concealed
- **WHEN** a previously eligible structure is no longer visible to the bot's team
- **THEN** the bot does not reuse its previous coordinates for a Mortar shot
