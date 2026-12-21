# Proposal

## Why

Adding a computer player currently requires a configuration popup and a confirmation before the player appears. Hosts also cannot adjust an existing bot's role or difficulty, making iterative lobby setup unnecessarily cumbersome.

## What Changes

- Add a bot immediately to the selected team with Medium difficulty and the Tank role, without a creation popup.
- Allow the waiting host to change an existing bot's difficulty and role using two separate dropdowns directly in its roster row. Keep team switching and removal available.
- Synchronize accepted changes to every participant and reject invalid, unauthorized, or late requests without changing the roster.
- Keep the controls usable on desktop and Android, including full rosters and host succession.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `client-lobby-menu`: Immediate team-local creation and separate in-row difficulty and role dropdowns.
- `lobby-team-management`: Host-authorized updates to existing bots' difficulty and role.

## Impact

- Frontend waiting-lobby rendering, interaction state, presentation helpers, and tests.
- Backend lobby message handling and tests; add a host-authorized bot-settings request while retaining existing add, team-change, and removal messages.
- This builds on the implemented but unarchived `add-team-ai-players` and `improve-bot-lobby-controls` changes. Their relevant deltas must be incorporated before archiving this change; the creation-popup behavior is superseded.
- No bot AI policy or human role-selection changes are intended.
