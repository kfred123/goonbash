# Spec Delta

## ADDED Requirements

### Requirement: Present compact team rosters
The waiting lobby SHALL present each human and bot on one line in their assigned roster, with only roster rows scrolling. The title, leave, team and role selection, readiness, and host start controls SHALL remain visible without scrolling. No row SHALL wrap or require horizontal scrolling.

#### Scenario: Mixed roster with long names
- **WHEN** a team contains humans and bots, including a participant whose name does not fit
- **THEN** each visible participant occupies exactly one row with their name, role and readiness
- **AND** bot difficulty remains visible
- **AND** an overlong name is shortened before it can hide a status or action

#### Scenario: Narrow viewport
- **WHEN** the viewport is too narrow for two usable panels side by side
- **THEN** the panels stack when there is room, or a team switcher selects which roster is visible
- **AND** all roster and lobby controls remain reachable without horizontal scrolling

#### Scenario: Scrolling a populated roster
- **WHEN** a player scrolls or pages through a roster that has more participants than fit
- **THEN** only the participant rows change
- **AND** the lobby title and controls stay in place

## MODIFIED Requirements

### Requirement: Manage computer players from their roster row
The client SHALL display separate difficulty and role dropdowns, an opposite-team button, and a trash-can removal button inline for each bot row shown to the waiting host. Dropdowns SHALL show confirmed values and offer all supported values. The icon actions SHALL have descriptive names and distinct pointer and touch targets.

#### Scenario: Host changes difficulty or role
- **WHEN** the host chooses a difficulty or role from the corresponding bot-row dropdown
- **THEN** the client requests that change for the selected bot
- **AND** all participants see the new value only after server acceptance and synchronization

#### Scenario: Host switches a computer player's team
- **WHEN** the host activates `>>` on a red bot or `<<` on a blue bot
- **THEN** the client requests moving that bot to the opposite team
- **AND** after server acceptance every client displays it exactly once in the destination roster with unchanged role, difficulty, and readiness

#### Scenario: Host removes a computer player
- **WHEN** the host activates a bot's trash-can button
- **THEN** the client requests removal of that bot
- **AND** after server acceptance the bot disappears and the occupied participant count decreases

#### Scenario: Full roster remains usable
- **WHEN** all available lobby seats are occupied by participants assigned to one team on desktop or Android
- **THEN** every participant and each available bot action and dropdown option can be reached without clipping or overlapping text, neighboring rows, or other lobby controls
