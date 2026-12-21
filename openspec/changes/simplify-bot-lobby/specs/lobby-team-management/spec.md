# Spec Delta

## ADDED Requirements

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
