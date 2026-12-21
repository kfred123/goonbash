# Spec Delta

## MODIFIED Requirements

### Requirement: Add computer players from their team list
The client SHALL show the waiting host a `Hinzufuegen` button in each team roster, including empty rosters. Activating it SHALL immediately request a Medium Tank bot for that roster's team without a configuration popup or confirmation.

#### Scenario: Host adds a computer player to either team
- **WHEN** the host activates `Hinzufuegen` in the red or blue roster while a seat is available
- **THEN** the client requests a bot in that team with Medium difficulty and the Tank role
- **AND** the roster shows the new bot only after server synchronization

#### Scenario: Lobby capacity is exhausted
- **WHEN** the waiting lobby has no available participant seat
- **THEN** both roster add buttons are disabled and the UI indicates that the lobby is full
- **AND** add actions become available again after a seat is freed

### Requirement: Manage computer players from their roster row
The client SHALL display separate difficulty and role dropdown buttons and the existing `Team wechseln` and `Entfernen` actions for each bot row to the waiting host. The dropdowns SHALL show the confirmed current values and offer all supported values. Bot details and all actions SHALL remain reachable and distinguishable on desktop and Android.

#### Scenario: Host changes difficulty or role
- **WHEN** the host chooses a difficulty or role from the corresponding bot-row dropdown
- **THEN** the client requests that change for the selected bot
- **AND** all participants see the new value only after server acceptance and synchronization

#### Scenario: Host switches a computer player's team
- **WHEN** the host activates a red bot's `Team wechseln` button
- **THEN** the client requests moving that bot to blue
- **AND** after server acceptance every client displays it exactly once in the blue roster with unchanged role, difficulty, and readiness
- **AND** switching a blue bot follows the same behavior toward red

#### Scenario: Host removes a computer player
- **WHEN** the host activates a bot's `Entfernen` button
- **THEN** the client requests removal of that bot
- **AND** after server acceptance the bot disappears and the occupied participant count decreases

#### Scenario: Full roster remains usable
- **WHEN** all available lobby seats are occupied by participants assigned to one team on desktop or Android
- **THEN** every participant and each available bot action and dropdown option can be reached without overlapping text, neighboring rows, or other lobby controls

### Requirement: Keep bot controls consistent with current authority
The client SHALL expose bot management only to the current human host while waiting, independently of that host's own readiness. Human rows SHALL NOT receive bot actions. Losing authority, leaving, or a phase change SHALL close any open dropdown and remove bot actions. Bot action failures SHALL be visible and SHALL NOT be shown as confirmed roster changes.

#### Scenario: Non-host or human row
- **WHEN** a non-host views the lobby or the host views a human participant's row
- **THEN** the non-host sees no bot management controls
- **AND** the human row has no bot configuration, team-switch, or removal buttons

#### Scenario: Ready host manages bots
- **WHEN** the human host is ready and the lobby is still waiting
- **THEN** bot management remains available while the host's own team and role choices remain locked

#### Scenario: Dropdown becomes unauthorized
- **WHEN** host authority is lost, the lobby leaves waiting, or the local player leaves while a dropdown is open
- **THEN** the dropdown closes and cannot submit a bot request
- **AND** no stale bot buttons remain usable

#### Scenario: Server rejects an action
- **WHEN** the server rejects adding, updating, switching, or removing a bot, including a capacity race
- **THEN** the client displays the rejection in the lobby
- **AND** the server-confirmed roster remains visible without a fabricated success
