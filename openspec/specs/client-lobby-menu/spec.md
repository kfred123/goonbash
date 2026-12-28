## Purpose

Define the multiplayer lobby menu and waiting-lobby experience.

## Requirements

### Requirement: Display lobby menu
The client SHALL show the multiplayer lobby menu after the player confirms their display name on the main menu and before connecting to a game room, including a list of available lobbies and a visible action to create a game.

#### Scenario: Player opens the multiplayer client
- **WHEN** the player continues from the main menu with a valid display name
- **THEN** it displays the lobby menu instead of joining a game room automatically
- **AND** the menu shows the available lobby list and a `Create Game` action

### Requirement: List available lobbies
The client SHALL retrieve and display active joinable lobbies with an identifier or name and their current and maximum player counts.

#### Scenario: Player refreshes the lobby list
- **WHEN** the lobby menu is opened or refreshed
- **THEN** the client requests the active lobbies from the backend
- **AND** each returned lobby is displayed with its player count and a join action

#### Scenario: No lobbies are available
- **WHEN** the backend returns an empty lobby list
- **THEN** the client displays an explicit empty-state message
- **AND** the create-game action remains available

### Requirement: Create a game lobby
The client SHALL require the player to enter a game name before creating a lobby and entering its waiting state. The trimmed name MUST contain 1 to 48 characters. Invalid input SHALL display a validation message without creating a lobby.

#### Scenario: Player creates a game
- **WHEN** the player activates `Create Game`, enters a valid name, and confirms creation
- **THEN** the backend creates a new lobby and room with the trimmed name
- **AND** the client joins that room
- **AND** the client displays the waiting lobby with its name and current player count

#### Scenario: Player submits an invalid name
- **WHEN** the player submits an empty, whitespace-only, or over-48-character trimmed name
- **THEN** the client displays a validation message and does not create a lobby
- **AND** the player can correct the input

#### Scenario: Player cancels creation
- **WHEN** the player cancels name entry
- **THEN** no lobby is created and the available-lobbies screen remains accessible

### Requirement: Join an existing lobby
The client SHALL allow a player to select an available lobby and join it.

#### Scenario: Player joins a listed lobby
- **WHEN** the player activates the join action for an available lobby
- **THEN** the client connects to the selected room
- **AND** the client displays the waiting lobby or game state for that room

#### Scenario: Selected lobby is unavailable
- **WHEN** the selected lobby no longer exists or is full
- **THEN** the client remains in the lobby menu
- **AND** it displays an actionable error
- **AND** it can refresh the lobby list

### Requirement: Wait for players in a lobby
The client SHALL show the waiting lobby after creation or join until the countdown completes. It SHALL show the immutable lobby name and two clearly separated Team Red and Team Blue rosters, with each participant's name, selected role (Healer, Tank, or Damagedealer), and readiness. Team and role controls SHALL be available only to the local not-ready player while waiting. Only the host SHALL see the start control; no player SHALL see rename controls.

#### Scenario: Additional player joins
- **WHEN** another player joins the waiting lobby
- **THEN** the player count and team roster update for all clients in that lobby
- **AND** the new participant's name and selected role are shown in their team panel
- **AND** the new participant is shown as not ready

#### Scenario: Player changes team
- **WHEN** the local not-ready player selects the other team while waiting
- **THEN** the client sends the team-change request
- **AND** displays the synchronized team roster, including each participant's name and selected role, returned by the server

#### Scenario: Host manages the waiting lobby
- **WHEN** the local player is the lobby host
- **THEN** the client shows the start control, enabled only when every participant including the host is ready
- **AND** it hides the start control from non-host players
- **AND** it shows no rename controls to any participant

#### Scenario: Host starts the game
- **WHEN** the server synchronizes that the countdown has completed and the match has started
- **THEN** the client removes the waiting-lobby controls
- **AND** displays the gameplay state

#### Scenario: Player changes role
- **WHEN** the local not-ready player selects a role (Healer, Tank, or Damagedealer) while waiting
- **THEN** the client sends the role-change request
- **AND** displays the synchronized role roster returned by the server

#### Scenario: Roster shows each participant's role
- **WHEN** the waiting lobby roster is displayed
- **THEN** each participant's currently selected role is shown alongside their name in their team panel

#### Scenario: Team rosters remain distinct
- **WHEN** the lobby has participants on either or both teams
- **THEN** two separately bounded and labeled Team Red and Team Blue lists are available, both visible when space allows or individually visible via the team switcher
- **AND** each participant appears exactly once in their assigned team
- **AND** an empty team retains its panel and shows an empty-state indication when visible

### Requirement: Handle lobby service errors
The client SHALL display a clear status when the lobby backend cannot be reached or returns an error.

#### Scenario: Lobby request fails
- **WHEN** loading, creating, or joining a lobby fails due to a network or server error
- **THEN** the client displays the failure in the lobby UI
- **AND** the player can retry or return to the lobby list

### Requirement: Return to the main menu from the lobby menu
The client SHALL provide a `Back to Main Menu` action from both the available-lobbies screen and the waiting-lobby screen that disconnects the player from any active room and returns to the main menu.

#### Scenario: Player backs out from the available-lobbies screen
- **WHEN** the player activates `Back to Main Menu` while viewing the available-lobbies screen
- **THEN** the client navigates to the main menu
- **AND** no room connection is left open

#### Scenario: Player backs out from the waiting lobby
- **WHEN** the player activates `Back to Main Menu` while in the waiting-lobby screen
- **THEN** the client disconnects from the lobby's room
- **AND** it navigates to the main menu
- **AND** the lobby's player count is decremented as a result of the disconnect

### Requirement: Display and control readiness
The client SHALL provide a local readiness toggle while waiting and show a green checkmark with an accessible ready label for each ready participant in their team list. A ready local player SHALL have disabled team and role controls until they become not ready again. Pending or rejected changes SHALL NOT appear as confirmed server state.

#### Scenario: Player becomes ready
- **WHEN** the local player selects `Bereit` and the server accepts it
- **THEN** every participant sees the player's green checkmark and ready label
- **AND** the local team and role controls are disabled
- **AND** the readiness control allows returning to not ready while waiting

#### Scenario: Player becomes not ready
- **WHEN** the server accepts the local player's request to become not ready
- **THEN** every participant sees that player's ready checkmark removed
- **AND** the local team and role controls become available
- **AND** the host start control is disabled

### Requirement: Present shared start countdown
The client SHALL show every participant the same server-derived countdown from 5 to 1 before gameplay. During countdown, team, role, readiness, and start controls SHALL be disabled and no rename control SHALL exist. Leaving the lobby SHALL remain possible. Countdown cancellation SHALL restore the waiting view with an explicit cancellation message; the client MUST NOT start gameplay based on its own timer.

#### Scenario: Countdown begins
- **WHEN** the server accepts the all-ready host's start request
- **THEN** every participant sees the countdown begin at 5 and progress toward match start
- **AND** all lobby configuration and readiness controls are locked
- **AND** gameplay remains hidden until the server reports the started phase

#### Scenario: Participant leaves during countdown
- **WHEN** the server cancels the countdown after any participant leaves or disconnects
- **THEN** remaining clients remove the countdown and show that it was cancelled because a player left
- **AND** the waiting rosters and remaining participants' readiness are displayed
- **AND** ready players remain team/role locked until they choose not ready
- **AND** the host must explicitly start a new countdown

#### Scenario: Selected lobby begins its countdown before joining
- **WHEN** the player's join request is rejected because the selected lobby is counting down
- **THEN** the client shows an actionable unavailable-lobby error and permits refreshing the lobby list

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
