# Tasks

## 1. Responsive roster layout

- [x] 1.1 Compute waiting-lobby panel bounds, visible row count, and roster offsets from the viewport. Cover side-by-side and stacked panels, width and height overflow, and offset clamping on resize in focused layout checks.
- [x] 1.2 Render single-line human and bot rows within those bounds, with room for role, difficulty, and readiness. Verify long names truncate without displacing status or controls, and a full single-team roster and an empty opposing panel remain usable.

## 2. Inline bot controls

- [x] 2.1 Place the existing settings dropdowns, opposite-team arrow, and trash-can button in each managed bot row. Verify distinct hit targets, descriptive names, both move directions, and removal through the existing request paths, with no bot controls shown on human rows or to non-hosts.
- [x] 2.2 Keep dropdown options and the dismissal backdrop within the visible area. Verify lower and outer rows, pointer and touch input, and that losing authority or entering countdown closes the menu and prevents stale actions.

## 3. Lobby integration

- [ ] 3.1 Check the complete waiting screen on desktop and Android at wide, narrow, and short viewport sizes, including resize with a populated roster. Confirm every participant is reachable and the add, readiness, start, and leave controls still work. Run the frontend build.
  - Desktop and Android-mode browser checks and both frontend builds passed. A native Android touch smoke test is still open.

## Workflow follow-up

- Consolidate the three earlier bot-lobby changes before archiving this change so its modified bot-row requirement is applied to the correct baseline.
