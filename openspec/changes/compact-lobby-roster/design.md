# Design

## Context

`GameScene.showWaitingLobby` uses two fixed-width panels and allocates separate lines to managed bot settings and actions. Its roster window shows one row per team on Android and two elsewhere. The shared menu transform scales desktop menus but leaves Android menu elements at their design size. See [proposal.md](proposal.md) for motivation.

## Goals / Non-Goals

**Goals:** Keep dense rows readable and operable, with a viewport-aware layout local to the waiting lobby.

**Non-Goals:** Change room contracts, permission checks, bot settings or behavior, or the layout of other screens.

## Decisions

- **Size columns before rendering rows.** Reserve space for confirmed difficulty and role, readiness, and the two action targets; give the remaining space to an ellipsized name. Keep the existing separate dropdowns instead of introducing a combined settings menu. Draw a consistent trash-can glyph with Phaser graphics rather than using a platform-dependent emoji. Give actions descriptive names, including the destination team for the arrow, so the stacked layout does not rely on arrow direction alone.
- **Compute layout from the available viewport.** Keep Red left and Blue right when both minimum row widths fit. Use spare width before stacking Red above Blue. Preserve separate labels and add buttons in either arrangement. Use a vertical overflow path when the stacked lobby is taller than the viewport, so controls below the rosters remain reachable. Do not solve overflow by shrinking fonts or touch targets.
- **Retain bounded roster navigation.** Derive the number of visible rows from the roster area and row height, keeping panel headers, navigation, and add actions outside the row area. Clamp offsets when the available row count changes. Rebuild waiting-lobby positions and hit areas on resize rather than stretching stale geometry.
- **Constrain dropdowns to the visible area.** Position menus relative to their row, shift or open upward near edges, and keep the dismissal backdrop aligned with the viewport. If the options do not fit vertically, page them with navigation beside the options so the touch targets stay full size. Reuse the current action request helpers and server-confirmed state. Existing closure and authority rules still apply; no new server requests or optimistic updates are needed.

## Risks / Trade-offs

- [Narrow or short views can clip controls] -> Verify real Android touch input and narrow desktop resizing, including the stacked layout and dropdowns near an edge.
- [Dense rows can make accidental removal easier] -> Use distinct, non-overlapping hit targets and preserve spacing around the trash-can control.
- [Pending deltas modify the same bot requirement] -> Consolidate `add-team-ai-players`, `improve-bot-lobby-controls`, and `simplify-bot-lobby` before archiving this change. Preserve unrelated requirements during consolidation.

## Migration Plan

This is a frontend-only change. Deploy or roll back the client independently of the server; no data migration is needed.
