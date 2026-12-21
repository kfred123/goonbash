# Design

## Context

The Phaser waiting lobby has separate team rosters, a paged roster on Android, and an add-bot popup. The server validates `add_bot`, `change_bot_team`, and `remove_bot`; bot role and difficulty already replicate in the participant state. Only the current human host can manage bots while waiting, including when ready.

The implemented `add-team-ai-players` and `improve-bot-lobby-controls` changes remain unarchived. The modified client requirements in this change build on the latter's delta, not yet present in the main specification.

## Goals / Non-Goals

**Goals:**
- Keep the server authoritative, preserve existing seat accounting and readiness, and make changes visible to every client.
- Make separate in-row controls usable at desktop and Android viewport sizes.

**Non-Goals:**
- Change bot decision-making, difficulty balancing, human controls, or team assignment.
- Replace the existing team-switch and remove actions.

## Decisions

### Selected design: two dropdowns in each bot row

The host sees two separate buttons with the confirmed values, for example:

```text
Bot 1   [Medium v] [Tank v]   Bereit
        [Team wechseln] [Entfernen]
```

Each button opens only its corresponding options anchored to the row. Role options cover all supported roles including Scout; difficulty options are Easy, Medium, and Hard. Use current roster pagination and responsive layout, adjusting row spacing or menu positioning as needed to prevent overlap and clipping. The dropdown closes on selection, dismissal, removal, authority loss, leaving, or phase change. It must not block unrelated lobby actions after closing.

Two alternatives were offered and not selected:

1. A single `Medium · Tank` button opens a compact menu for both settings. It saves space but takes an extra navigation step.
2. An `Einstellungen` button expands the row to reveal two dropdowns. It keeps closed rows compact but shifts neighboring content.

### Direct creation with explicit defaults

The team-local add button sends the existing `add_bot` message with the originating team, `role: tank`, and `difficulty: medium`. Retain server validation and capacity handling; do not create an optimistic roster entry. Remove the obsolete draft/popup path rather than keeping two creation flows.

### Authoritative, single-setting updates

Add a bot-settings message carrying a bot ID and exactly one validated role or difficulty value. Separate updates avoid overwriting the other setting with a stale client value. Validate the current human host, waiting phase, target bot and value on the server before mutation, using the existing lobby error channel. Keep existing clients' add, team-change and remove message contracts unchanged. Changes replicate from the authoritative bot state; the client displays errors and never treats an unaccepted value as confirmed. Ensure role-derived stats are correct at match initialization using the existing role initialization path.

## Risks / Trade-offs

- [Two dropdowns plus actions can exceed available row space] -> Verify both platforms with full rosters, long names and open menus; adjust spacing and paging without hiding actions.
- [A menu can outlive its target or authority] -> Revalidate against live state on interaction and close it on roster, host, or phase changes.
- [Overlapping unarchived specification deltas] -> Incorporate `add-team-ai-players` and then `improve-bot-lobby-controls` into the main specs before archiving this change; reconcile any intervening changes rather than overwriting them.

## Migration Plan

Deploy server support before or together with the client that sends the new update message. Existing clients continue to use existing messages. Roll back the client first if reverting server support; no persistent-data migration is needed. Archive dependent specification changes in the order noted above before archiving this change.
