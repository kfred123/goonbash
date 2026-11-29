# Android Game Client

## Purpose

Define the installable Android version of GoonBash, including landscape touch play, shared multiplayer, recovery from Android interruptions, and Google Play distribution.

## ADDED Requirements

### Requirement: Installable Android game
GoonBash SHALL be installable as a standalone Android application on supported Android 10 and newer phones with an up-to-date system WebView. The installed app SHALL contain the client and required game assets, and SHALL open the main menu without requiring an external browser or a hosted frontend.

#### Scenario: First launch without network access
- **WHEN** a player opens the installed app for the first time with networking disabled
- **THEN** the app renders the main menu and name entry from its installed files without opening a browser
- **AND** attempting to load the multiplayer lobby list shows a connection error and a way to retry

#### Scenario: Previously entered name
- **WHEN** the player relaunches the installed app after saving a valid display name
- **THEN** the main menu pre-fills that name and lets the player edit or confirm it

### Requirement: Landscape layout and touch navigation
The Android client SHALL present gameplay in landscape and keep essential controls visible within the usable area outside display cutouts and system insets. It SHALL allow the full game flow using touch and the Android on-screen keyboard, with essential menu and HUD control hit areas at least 48 by 48 dp and not overlapping.

#### Scenario: Touch-only match flow
- **WHEN** a player starts on a supported landscape phone without a hardware keyboard or mouse
- **THEN** they can enter or edit a name, create or join a lobby, choose their team and role, use host and readiness controls as permitted, play the match, inspect the results and return to the menu

#### Scenario: Software keyboard opens during name entry
- **WHEN** the player edits their display name or lobby name using the on-screen keyboard
- **THEN** the focused field remains visible and the player can submit or dismiss the keyboard to reach the form actions without losing their text

#### Scenario: System UI changes the usable area
- **WHEN** system bars or a cutout reduce the usable area in landscape
- **THEN** the app keeps the essential controls inside it and preserves alignment between visuals and touch hit areas

### Requirement: Touch arena commands and gestures
The Android client SHALL let players tap eligible ground or visible enemies to issue the same move or attack commands as the browser client. It SHALL support arena pinch zoom without issuing a command. HUD, minimap and cancelled touches SHALL NOT become arena commands.

#### Scenario: Tap after zooming
- **WHEN** the player finishes a two-finger pinch and then taps the arena with one finger
- **THEN** the pinch sends no game command and the subsequent tap resolves to the world position or eligible target shown under that finger at the current zoom

#### Scenario: Touch is part of an interrupted gesture
- **WHEN** a touch is cancelled by Android, is part of a multi-touch gesture, or ends outside its control
- **THEN** it does not trigger a move, attack, ability activation or purchase on release

### Requirement: Touch ability targeting
The Android client SHALL expose separate touch controls for ability activation and learning or upgrading. Targeted abilities SHALL show the active mode and a touch-accessible cancel action. Ground-targeted abilities SHALL preview the selected point before a separate confirmation; invalid targets and cancellation SHALL NOT issue gameplay commands or consume cooldown.

#### Scenario: Use a unit-targeted ability
- **WHEN** the player activates Homing Rocket or Rescue Impulse and taps an eligible visible unit
- **THEN** the app requests only that ability against the tapped unit
- **AND** tapping an ineligible or concealed unit does not send an attack, move or ability command

#### Scenario: Aim and confirm a ground-targeted ability
- **WHEN** the player taps the arena while aiming Mortar or Barricade
- **THEN** the app previews that point and indicates whether it can be confirmed without casting
- **AND** a separate confirmation on a valid point requests only that ability at the previewed world point

#### Scenario: Cancel targeting
- **WHEN** the player uses the visible cancel action or Android Back with targeting active and the software keyboard closed
- **THEN** the app closes targeting and clears the preview without casting, moving, attacking or leaving the match

#### Scenario: Back in an active match without targeting
- **WHEN** the player uses Android Back in an active match with no targeting or keyboard open
- **THEN** the app asks before leaving and dismissing the prompt preserves the match connection

### Requirement: Cross-platform multiplayer
The Android client SHALL use the same authoritative multiplayer service and visibility rules as the browser client in the same environment. Release builds SHALL use explicitly configured HTTPS and secure WebSocket endpoints, with no fallback to the app's local origin or to cleartext connections.

#### Scenario: Android and browser share a match
- **WHEN** one player creates a lobby and a player on the other platform opens the lobby list in the same environment
- **THEN** both players can enter that lobby, participate in the same server-authoritative match and see its results

### Requirement: Recover from Android interruptions
Android lifecycle and network interruptions SHALL NOT suspend the server match or queue stale local inputs for replay. If the connection drops, the app SHALL attempt to recover the existing player session within the server's reconnection window and otherwise return to a usable menu with an explicit explanation.

#### Scenario: Return while the room reservation is valid
- **WHEN** the app returns to the foreground after a connection loss and the server accepts reconnection
- **THEN** the app resumes the same player session with current server state and no duplicate player or replayed input

#### Scenario: Return after the session is no longer recoverable
- **WHEN** the room closes, the reconnection window expires, or Android restarts the killed app
- **THEN** the player reaches a usable menu with the saved name intact for normal relaunches, rather than a hung arena or a spurious new participant
- **AND** a failed attempt to resume a live session is reported

### Requirement: Google Play release
The Android release SHALL provide an upload-signed Android App Bundle that meets the current Google Play target SDK requirement and uses a stable application ID and increasing version codes. The release SHALL be installable from a Play testing track before production submission.

#### Scenario: Tester installs through Google Play
- **WHEN** an authorized tester installs a candidate from the Play testing track
- **THEN** the app installs and opens with the intended release version and test environment

#### Scenario: Release is submitted to production
- **WHEN** the account's required tests, store listing, privacy and data disclosures, and production-access checks are complete
- **THEN** the authorized publisher can submit the signed production bundle for Play review using the approved live backend

#### Scenario: Approved release is published
- **WHEN** Google Play approves the release and the publisher starts production distribution
- **THEN** eligible players in the selected regions can install the game from its production listing and join the live multiplayer service
