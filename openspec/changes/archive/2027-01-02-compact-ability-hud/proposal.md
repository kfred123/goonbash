# Proposal

## Why

The Android landscape HUD dedicates space below the arena to full-text skill and purchase buttons. Replacing those controls with compact icons should give players more visible and usable arena space, especially on tablets.

## What Changes

- Replace always-visible ability names with recognizable icons; retain learned/locked state, ability level, active/targeting feedback, and cooldowns. Keep existing keyboard shortcuts and give icon controls meaningful accessible names.
- Show a centered `↑ LVL` button only while there are unspent skill points and an eligible purchase. It opens a row of skill-icon `+ 1` buttons and becomes an `X` that closes the menu without spending a point. Keep the player level, XP progress, and explicit skill-point count.
- Ship B2, a bottom-right L-shaped overlay: one skill in the corner, one immediately above it, and one to its left.
- Preserve the existing match rules, ability order, purchase rules, and targeting flows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ability-hud`: Icon-only activation controls and a compact layout that frees playable arena space.
- `player-progression`: A conditional level-up menu without changing XP and skill-point feedback or server authority.

## Impact

- Frontend: a shared DOM HUD for Android and browser, Android safe-area layout, Phaser arena input boundaries, ability artwork, and HUD tests.
- Existing Android landscape and touch requirements still apply. No backend, network protocol, or dependency changes.
