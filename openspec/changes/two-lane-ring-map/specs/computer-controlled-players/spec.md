## ADDED Requirements

### Requirement: Bots commit to a tactically chosen lane
Each living bot SHALL commit to one lane when it first acts and again after each respawn, and SHALL follow that lane until it dies instead of switching to whichever lane is nearest. The choice SHALL favor lanes with fewer allied tanks, lanes where more of the bot's own towers still stand, and lanes where the team has seen more destroyed enemy towers, with a random component so equal situations do not always resolve the same way.

#### Scenario: Bots spread across both lanes
- **WHEN** several bots of one team choose lanes while both lanes are otherwise equal
- **THEN** a lane already chosen by more allied tanks is less likely to be chosen
- **AND** the team's bots end up on both lanes rather than all on one

#### Scenario: Own towers and known breaches attract bots
- **WHEN** one lane has more living allied towers or more enemy tower ruins the team has seen
- **THEN** that lane is more likely to be chosen than an otherwise equal lane

#### Scenario: Concealed enemy towers do not inform the choice
- **WHEN** an enemy tower is destroyed outside the team's vision
- **THEN** it does not count as a known breach until the team sees its ruin

#### Scenario: Commitment lasts until death
- **WHEN** a committed bot passes closer to the other lane
- **THEN** it keeps following its committed lane
- **AND** it chooses a lane again only after it respawns

#### Scenario: A bot already out on a lane keeps that lane
- **WHEN** a bot without a commitment acts while it is already away from its base
- **THEN** it commits to the lane it is standing on instead of walking back across the base

#### Scenario: A bot behind its base walks around it
- **WHEN** the allied base stands between a bot and its committed lane
- **THEN** the bot steers around the base toward the point where that lane leaves the base and reaches the lane
