# Proposal

## Why

GoonBash is playable in a browser but has no Android app players can find and install through Google Play. A landscape Android release lets phone players complete the same multiplayer flow as browser players without needing a mouse or hardware keyboard.

## What Changes

- Package the existing Phaser client and game assets as an Android game for Google Play, with landscape gameplay on phones.
- Make name entry, lobby setup, combat, ability targeting and match results operable by touch; keep existing browser controls and gameplay rules.
- Use the same Colyseus backend and rooms as the corresponding browser environment; handle Android backgrounding, network loss and return to the game.
- Prepare an installable development build, a signed Play release bundle and a test-to-production release path, including store and privacy requirements.
- Out of scope: a separate native game engine, iOS, offline matches, new gameplay, or separate matchmaking for Android.

## Capabilities

### New Capabilities

- `android-game-client`: Installable landscape Android client with touch-first play, shared multiplayer, Android lifecycle handling and Google Play distribution.

### Modified Capabilities

None. The Android-specific requirements build on the existing browser capabilities without changing their contracts.

## Impact

- Frontend: viewport and safe-area layout, touch controls and targeting, text input, lifecycle integration and backend URL configuration.
- Android: native shell, Android Studio/Gradle toolchain, application identity, signing and Play Console release process.
- Backend: reuse existing lobby APIs, Colyseus protocol and authoritative simulation; verify connectivity and compatibility with the packaged client. No gameplay or protocol changes are planned.
