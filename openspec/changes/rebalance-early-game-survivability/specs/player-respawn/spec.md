# Spec Delta

## MODIFIED Requirements

### Requirement: Respawn at Team Base
After dying during an ongoing match, a player tank SHALL respawn after a server-authoritative delay of five seconds for level 1 plus two seconds for each level above 1. The delay SHALL be calculated once per death and SHALL NOT be restarted or recalculated during the wait. At the first simulation update at or after the deadline while the match is started, the tank SHALL return to active play with full current maximum HP at its existing preview position without another relocation. Role-based stats, progression bonuses, and learned ability levels SHALL be retained.

#### Scenario: Respawn timer elapses
- **WHEN** the level-scaled respawn deadline has been reached during a started match
- **THEN** the tank's HP is restored to its current maximum at the preview position near its team's main base
- **AND** it becomes fully opaque, targetable, and controllable again and the respawn countdown disappears

#### Scenario: Player attempts to move while dead
- **WHEN** a player sends movement input while their tank is dead and awaiting respawn
- **THEN** the input is ignored until the tank has respawned
- **AND** the ignored input is not queued for execution after respawn

#### Scenario: Level determines delay
- **WHEN** a level-1, level-5, or level-10 player dies
- **THEN** the respective respawn delay is 5, 13, or 23 seconds from that death

#### Scenario: Deadline has not been reached
- **WHEN** the server time is earlier than the calculated respawn deadline
- **THEN** the tank remains dead and inactive even if the local countdown has reached zero

#### Scenario: Repeated deaths have independent deadlines
- **WHEN** a player respawns, later gains a level, and dies again
- **THEN** the second death creates a new deadline using the new level and the time of the second death

#### Scenario: Match ends before respawn
- **WHEN** the match ends while a player is awaiting respawn
- **THEN** no subsequent timer expiry returns that player to active play in the ended match
- **AND** the result presentation does not display an active respawn countdown
