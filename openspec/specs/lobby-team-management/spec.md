## Purpose

Define synchronized player names and team assignments, host-only lobby controls, host succession, and empty-room cleanup.

## Requirements

### Requirement: Assign players to balanced teams
The system SHALL assign every player joining a waiting lobby to either the red or blue team. It SHALL assign the player to the team with fewer members and SHALL assign red when both teams have the same number of members.

#### Scenario: Player joins a team with fewer members
- **WHEN** a player joins a waiting lobby and blue has fewer members than red
- **THEN** the system assigns the player to the blue team
- **AND** synchronizes the assignment to all lobby participants

#### Scenario: Player joins evenly sized teams
- **WHEN** a player joins a waiting lobby and red and blue have equal member counts
- **THEN** the system assigns the player to the red team

### Requirement: Change team before match start
The system SHALL allow a not-ready human player in a waiting lobby to change their own team between red and blue. Human self-service requests SHALL reject another participant's team, invalid team values, changes by ready players, and changes during countdown or after match start. Host-authorized bot team changes SHALL use the separate bot-management behavior and SHALL NOT grant authority to move another human.

#### Scenario: Player switches teams while waiting
- **WHEN** a not-ready player selects the blue team while the lobby is waiting
- **THEN** the system assigns that player to blue
- **AND** synchronizes the updated roster to all lobby participants

#### Scenario: Player attempts to switch after start
- **WHEN** a player requests a team change after the match has started
- **THEN** the system leaves the team assignments unchanged

#### Scenario: Ready player attempts to switch teams
- **WHEN** a ready player requests a team change while waiting
- **THEN** the system rejects the request and leaves their team unchanged

#### Scenario: Player attempts to switch during countdown
- **WHEN** any player requests a team change during countdown
- **THEN** the system rejects the request and leaves all team assignments unchanged

### Requirement: Restrict lobby management to its creator
The first human to join SHALL become host. Only the host SHALL be able to request start while waiting and all participants are ready. No participant SHALL be able to rename the lobby. If the host leaves or disconnects, a remaining connected human SHALL become host if one exists. In any phase, the system SHALL delete lobbies with no connected humans unless a started match has a valid reconnection reservation.

#### Scenario: Non-host attempts a host action
- **WHEN** a non-host player requests a lobby rename or match start
- **THEN** the system leaves the lobby name and match phase unchanged

#### Scenario: Host leaves while other players remain
- **WHEN** the host leaves or disconnects and at least one other human player is still connected to the lobby
- **THEN** the system designates one of the remaining connected human players as the new host
- **AND** synchronizes the new host assignment to all lobby participants
- **AND** the new host gains authorization to request match start while waiting and everyone is ready
- **AND** neither the old nor new host gains permission to rename the lobby

#### Scenario: Last active player leaves a waiting lobby
- **WHEN** the only remaining player in a waiting lobby leaves or disconnects
- **THEN** the system removes the lobby from the active lobby list

#### Scenario: Last active player leaves a started lobby
- **WHEN** no human player remains connected in a started lobby and no reconnection reservation remains valid
- **THEN** the system removes the lobby from the active lobby list

#### Scenario: Last active player leaves a finished lobby
- **WHEN** the only remaining player leaves an ended match from its result screen or disconnects
- **THEN** the system deletes the empty lobby

#### Scenario: Last active player leaves during countdown
- **WHEN** the last connected human participant leaves or disconnects during countdown
- **THEN** the system cancels the countdown and deletes the empty lobby
- **AND** no delayed start can recreate or start that lobby

### Requirement: Start the match for all participants
The system SHALL keep a new lobby waiting until its host requests start with every current participant, including the host, ready. An accepted request SHALL begin a shared five-second countdown, not gameplay. The system SHALL transition to started and enable gameplay for all participants only after the uninterrupted countdown expires and the remaining participants are still ready.

#### Scenario: Host starts a lobby
- **WHEN** the host starts a waiting lobby in which every participant is ready
- **THEN** every connected participant receives the countdown state
- **AND** after five uninterrupted seconds every connected participant receives the started state
- **AND** the system begins normal gameplay simulation exactly once

#### Scenario: Host attempts to start before everyone is ready
- **WHEN** the host requests start while any participant, including the host, is not ready
- **THEN** the system rejects the request, stays waiting, and does not schedule a countdown

#### Scenario: Repeated start requests during countdown
- **WHEN** the host sends additional start requests during an active countdown
- **THEN** the active countdown is neither restarted nor duplicated
- **AND** gameplay initialization still occurs at most once

### Requirement: Synchronize player name with team assignment
The system SHALL associate each connected player's display name with their team assignment in the synchronized lobby state, so every client can render the roster with names instead of generic labels.

#### Scenario: Player joins with a display name
- **WHEN** a player joins a waiting lobby and supplies a display name
- **THEN** the system stores that name alongside the player's team assignment
- **AND** synchronizes it to all lobby participants

#### Scenario: Player joins without a display name
- **WHEN** a player joins a waiting lobby without supplying a display name
- **THEN** the system assigns a default placeholder name
- **AND** synchronizes it to all lobby participants

### Requirement: Require an immutable creation-time game name
The system SHALL require a string name whose trimmed value contains 1 to 48 characters when creating a lobby. It SHALL store and publish the trimmed value without substituting a default. Invalid creation requests SHALL return an actionable validation error and create no lobby. The accepted name SHALL remain immutable for the lobby's lifetime.

#### Scenario: Named lobby creation succeeds
- **WHEN** a creation request supplies a valid name with surrounding whitespace
- **THEN** the created lobby uses the trimmed name in both lobby listings and synchronized room state

#### Scenario: Invalid creation request
- **WHEN** a creation request omits the name or supplies a non-string, blank, or over-48-character trimmed value
- **THEN** the service returns a validation error and creates no lobby

#### Scenario: Host attempts a legacy rename
- **WHEN** the host sends a rename request at any time after creation
- **THEN** neither the synchronized name nor the listed name changes

### Requirement: Synchronize participant readiness
The system SHALL initialize each joining human participant as not ready and synchronize readiness to all lobby participants. While waiting, each human participant SHALL be able to set only their own readiness to a boolean value, including returning to not ready. Readiness changes during countdown or gameplay, malformed values, and changes targeting another participant SHALL be rejected without changing state.

#### Scenario: Participant joins while others are ready
- **WHEN** a new human participant joins a waiting lobby whose existing participants are ready
- **THEN** the newcomer is not ready and the existing participants retain their readiness
- **AND** host start is unavailable until the newcomer becomes ready

#### Scenario: Participant toggles readiness
- **WHEN** a participant requests a valid change to their own readiness while waiting
- **THEN** all participants receive the updated readiness
- **AND** setting not ready allows that participant to change team or role again

#### Scenario: Invalid or cross-player readiness request
- **WHEN** a participant sends a malformed readiness value or attempts to change another participant's readiness
- **THEN** the system rejects the request without modifying any readiness

#### Scenario: Readiness change during countdown or gameplay
- **WHEN** a participant requests a readiness change during countdown, started, or ended phase
- **THEN** the system rejects the request and keeps readiness unchanged

### Requirement: Cancel countdown when a participant leaves
The system SHALL cancel an active countdown if any participant leaves or disconnects before match start, clear its pending start, return remaining participants to waiting, and synchronize the cancellation reason. Remaining participants SHALL retain readiness. Host succession SHALL still apply, and a new countdown SHALL require another explicit host start request.

#### Scenario: Non-host disconnects during countdown
- **WHEN** a non-host participant disconnects before the countdown expires
- **THEN** the system removes them, cancels the pending start, and returns the room to waiting
- **AND** remaining participants retain readiness and receive a player-left cancellation reason
- **AND** the previous deadline cannot start gameplay

#### Scenario: Host leaves during countdown
- **WHEN** the host leaves before countdown completion and human participants remain connected
- **THEN** the system cancels the countdown and chooses a remaining connected human participant as host
- **AND** the new host must explicitly request a new countdown when all remaining participants are ready

### Requirement: Reject new joins during countdown
The system SHALL reject new room joins during countdown and SHALL NOT advertise counting-down lobbies as joinable. Cancellation SHALL restore availability subject to existing capacity rules. Join rejection SHALL NOT change the roster, readiness, player count, or countdown.

#### Scenario: Stale lobby listing is used
- **WHEN** a player attempts to join a lobby that began countdown after their last listing refresh
- **THEN** the service rejects the join with an unavailable-lobby error
- **AND** the existing countdown and participants remain unchanged

#### Scenario: Countdown cancellation restores availability
- **WHEN** a countdown is cancelled and the waiting lobby has free capacity
- **THEN** the lobby becomes joinable and appears as available again
- **AND** a subsequent new participant joins as not ready

### Requirement: Host manages computer players while waiting
The system SHALL allow only the current human host to add or remove computer players while the lobby is waiting. Each valid add request SHALL specify the bot's team, role, and difficulty. The host SHALL be able to change these values through the separate bot-management actions while waiting. Bot changes SHALL be rejected during countdown and after match start.

#### Scenario: Host adds a computer player
- **WHEN** the human host requests adding a bot while waiting and the request specifies a valid team, role, and difficulty
- **THEN** the bot appears in the synchronized lobby roster with the requested team, role, and difficulty

#### Scenario: Non-host or late bot-management request
- **WHEN** a non-host requests a bot change, or any participant requests one outside the waiting phase
- **THEN** the system rejects the request without changing the roster

#### Scenario: Host removes a waiting bot
- **WHEN** the host removes a bot while the lobby is waiting
- **THEN** the bot is removed from the roster and its seat becomes available

### Requirement: Computer players occupy ready lobby seats
The system SHALL count each bot toward lobby capacity and team balance, and SHALL consider bots ready by default. Bots SHALL NOT count as connected human clients.

#### Scenario: Bot occupies the final lobby seat
- **WHEN** the host adds a bot to the last available seat
- **THEN** the lobby becomes full and rejects additional human joins until a seat is freed

#### Scenario: Host starts with ready humans and bots
- **WHEN** every human participant is ready and the lobby contains bots
- **THEN** the bots' default readiness does not prevent the host from starting the match

#### Scenario: Human team assignment balances against bots
- **WHEN** a human joins a waiting lobby after bots have been assigned to teams
- **THEN** the team-balancing decision includes those bots in each team's member count

### Requirement: Bots cannot hold lobby host authority
Only a connected human participant SHALL hold lobby host authority. Host succession SHALL select a remaining human and SHALL never select a bot.

#### Scenario: Host leaves while a bot and human remain
- **WHEN** the host leaves and the lobby contains at least one other connected human and one or more bots
- **THEN** host authority transfers to a remaining human participant

#### Scenario: No connected human remains
- **WHEN** every human participant has left a waiting lobby, even if bots remain
- **THEN** bots do not keep the lobby active or retain host authority

### Requirement: Host changes a waiting computer player's team
The system SHALL allow only the current human host to assign an existing bot to red or blue while waiting, regardless of host or bot readiness. It SHALL preserve the bot's identity, name, role, difficulty, and readiness, synchronize its team and match-statistics team, and leave occupied seats and human connections unchanged. Requests targeting humans, missing bots, invalid values, or other phases SHALL be rejected with a visible lobby error.

#### Scenario: Host moves a ready bot
- **WHEN** the current human host requests moving an existing ready red bot to blue while waiting
- **THEN** the bot and its match-statistics entry are assigned to blue
- **AND** all clients receive the new team without bot replacement or changes to identity, name, role, difficulty, or readiness
- **AND** lobby occupancy and human connection counts remain unchanged
- **AND** the same operation works from blue to red even if the host is ready

#### Scenario: Bot is already on the requested team
- **WHEN** the host submits a valid waiting-lobby request for a bot's current team
- **THEN** the request leaves the roster and participant counts unchanged without duplicating or replacing the bot

#### Scenario: Invalid or unauthorized request
- **WHEN** a non-host or former host requests a bot team change, or the request has an invalid team, malformed bot identifier, missing bot, or human target
- **THEN** the server rejects it through the lobby error channel
- **AND** roster, statistics, readiness, and counts remain unchanged

#### Scenario: Request arrives after the waiting phase
- **WHEN** a bot team-change request arrives during countdown, gameplay, or match results
- **THEN** the server rejects it without changing teams, statistics, or the current phase

#### Scenario: Later human join uses the updated roster
- **WHEN** a bot has moved teams and a human subsequently joins the waiting lobby
- **THEN** the normal team-balancing decision includes the bot in its new team

### Requirement: Host updates waiting computer player settings
The system SHALL allow only the current human host to change an existing bot's role or difficulty while waiting, regardless of host or bot readiness. It SHALL validate the target and requested value, preserve the bot's identity, team, readiness and occupied seat, and synchronize accepted settings to all participants.

#### Scenario: Host changes one setting
- **WHEN** the current human host changes a waiting bot's role to any supported role or difficulty to easy, medium, or hard
- **THEN** all clients receive the accepted setting for that same bot
- **AND** its other setting, name, team, readiness, identity and occupancy remain unchanged
- **AND** the chosen role's normal gameplay characteristics apply when the match starts

#### Scenario: Host selects the current setting
- **WHEN** the host submits a valid request for a bot's current role or difficulty
- **THEN** the roster and participant counts remain unchanged without replacing the bot

#### Scenario: Unauthorized or invalid request
- **WHEN** a non-host or former host requests a change, or the request identifies a human, a missing bot, an invalid value, or malformed settings
- **THEN** the server rejects the request through the lobby error channel
- **AND** bot settings, roster, readiness and counts remain unchanged

#### Scenario: Request arrives after waiting
- **WHEN** a bot-settings request arrives during countdown, gameplay, or match results
- **THEN** the server rejects it without changing settings or the match phase

#### Scenario: Authority changes
- **WHEN** host authority transfers to another human while the lobby is waiting
- **THEN** the new host can change bot settings and the former host cannot
