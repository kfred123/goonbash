# Tasks

## 1. Authoritative bot settings

- [x] 1.1 Add a waiting-host-only bot-settings message that validates a bot ID and exactly one supported role or difficulty, preserves unrelated state, and uses the existing error channel; verify valid, no-op, malformed, unauthorized, non-bot, missing-target, and non-waiting cases with backend tests.
- [x] 1.2 Verify through backend match-start tests that changed roles receive normal role statistics and bot identity, readiness, seat counts and the other setting remain unchanged.

## 2. Waiting lobby interaction

- [x] 2.1 Replace the add popup with an immediate team-local Medium Tank request and remove obsolete draft handling; verify both teams, capacity and rejected requests with frontend tests.
- [x] 2.2 Add two separate bot-row dropdowns for all supported difficulty and role choices, keeping team-switch and removal; verify selected values are displayed only after server synchronization.
- [x] 2.3 Handle dropdown dismissal, target removal, authority transfer, leaving and phase changes using live state; verify ready-host, non-host and human-row behavior with focused tests.
- [x] 2.4 Adapt desktop and Android roster layout and paging to keep all controls and menu options usable without overlap or clipping; verify full single-team rosters and long names on both layouts.

## 3. Integration

- [x] 3.1 Exercise two connected clients through creation, settings changes, rejection and host succession; verify synchronized values and unchanged existing team-switch/removal behavior.

## Workflow follow-up

- Before archiving this change, incorporate the completed `add-team-ai-players` and `improve-bot-lobby-controls` deltas into the main specifications in that order, reconciling intervening changes.
