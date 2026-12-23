# Proposal

## Why

Managed bots currently occupy three lines in the waiting lobby, so little of each team roster is visible at once. Compact rows make the lineup easier to scan without removing any bot controls.

## What Changes

- Show each human player and bot on one line, including both existing settings dropdowns for a managed bot.
- Replace the bot move and remove text buttons with `>>` for red bots, `<<` for blue bots, and a trash-can icon for removal.
- Use available width for the two team panels; stack the panels on narrow screens if needed to keep rows readable and controls usable by touch.
- Fit more rows into the roster area where space permits, while keeping all entries reachable through roster navigation.

## Capabilities

### New Capabilities

### Modified Capabilities

- `client-lobby-menu`: Require compact single-line participant rows, responsive team panels, and inline icon actions for managed bots.

## Impact

- Phaser waiting-lobby rendering and frontend layout checks for desktop and Android.
- No changes to server messages, lobby permissions, or bot behavior.
