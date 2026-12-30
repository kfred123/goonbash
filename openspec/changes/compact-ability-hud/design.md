# Design

## Context

See [proposal.md](proposal.md) for the motivation. Android currently gives the HUD its own grid row below the arena, with a header and rows of full-text buttons. The browser HUD uses Phaser and reserves a full-width bottom input strip. Both layouts must keep activation and purchasing separate. Android additionally needs touch-accessible aiming confirmation and cancellation, safe-area placement, and non-overlapping hit targets of at least 48 by 48 dp.

## Goals / Non-Goals

**Goals:** Make the icons recognizable at a glance and gain usable tablet arena space without changing zoom, requiring a second tap to reveal skills, or weakening touch targets.

**Non-Goals:** No changes to the minimap's behavior, targeting rules, progression, or server messages. No player-facing layout toggle.

## Decisions

### Selected layout: B2 corner overlay

The arena fills the usable viewport. Role slots 1, 2, and 3 sit to the left of the corner, above it, and in the corner respectively. The compact progression readout stays at the lower left. At the bottom center, a small `↑ LVL` control appears when the living player can spend a point. It becomes `X` with the menu open. The row above it shows each role skill icon and `+ 1`; maxed skills cannot be purchased. A purchase sends only that skill's upgrade request. With more eligible purchases the menu can remain open; when synchronized progression leaves none, it closes automatically.

```text
+---------------------------------------------+
|                    ARENA                    |
|             [S1 +1][S2 +1][S3 +1]      [S2] |
| LV / XP / SP          [ X ]       [S1] [S3] |
+---------------------------------------------+
```

Use the same DOM overlay over the Phaser canvas on both platforms. Anchor it to the Android safe-area container or browser arena. Only visible controls and their opaque readouts receive input; overlay gaps do not. At narrow widths move the left readout up rather than shrinking touch targets or moving the ability slots. Android's aim actions stay accessible in their own group. Roles, key bindings, targeting, and gameplay requests do not change.

### Earlier layout drafts

These sketches capture the initial comparison, not the selected purchase flow. `S1` to `S3` stand for skill artwork, `^` for the per-skill arrow from those drafts, and `LV / XP / SP` for the progression readout. Sketches are not to scale.

**A. Compact footer** — Keep the arena and HUD separate. Put progression on the left and the skill pairs on the right in a single shallow row on tablets. On narrower views keep the skill pairs in one row and place progression on a short line above them if needed. Put transient targeting actions in the HUD, wrapping only when necessary.

```text
+---------------------------------------------+
|                                             |
|                    ARENA                    |
|                                             |
+---------------------------------------------+
| LV / XP / SP         [S1][^] [S2][^] [S3][^] |
+---------------------------------------------+
```

Best for an unobstructed arena: no controls cover units and taps never hit UI inside the arena. A full-width strip still costs height, including space left empty between groups.

**B. Bottom-right overlay** — Let the arena fill the usable viewport. Float three horizontal skill pairs near the bottom-right safe edge and place a narrow progression chip separately at the lower left. Show targeting actions in a transient row above the skills, clear of the minimap and other persistent controls. Make gaps between buttons pass arena input through; avoid a full-width background or hit region.

```text
+---------------------------------------------+
|                                             |
|                    ARENA                    |
|                        [Confirm] [Cancel]   |
| LV / XP / SP         [S1][^] [S2][^] [S3][^] |
+---------------------------------------------+
```

The strongest candidate for recovering arena height and keeping skills within reach of the right thumb. It covers a small but tactically relevant part of the arena, so input leakage and accidental taps near the cluster need particular attention. Prefer this draft if the same-viewport comparison confirms the gain and the controls fit without collisions.

**C. Right-edge rail** — Give the HUD a narrow column beside the arena with three stacked skill pairs, progression at the top, and targeting actions below the skills when needed. On short landscape screens arrange targeting actions side by side or reserve a compact strip for them rather than shrinking targets.

```text
+--------------------------------+------------+
|                                | LV/XP/SP   |
|                                | [S1][^]    |
|              ARENA             | [S2][^]    |
|                                | [S3][^]    |
|                                | aim actions|
+--------------------------------+------------+
```

Recovers arena height without covering any of the arena. The cost is lost horizontal field of view, and the upper button can be less comfortable to reach on a large tablet.

### Shared control behavior

- Use role abilities in their current order. Keep compact level, lock, active/targeted, and cooldown cues on the icons; do not rely on color alone. Preserve keyboard shortcuts and their labels where applicable. Name controls for assistive technology (for example, `Activate Mortar`, `Learn Mortar`, and `Upgrade Mortar`).
- Opening or closing the level-up menu does not move skill icons. Hidden controls have no focus or hit target. In overlay layouts the empty space must not block arena input.
- Keep the server-authoritative flow. Use existing active, locked, cooldown, and level information; render purchase availability independently from activation (a locked ability can be learned and a cooling ability can be upgraded).
- Share the icon mapping, state cues, and layout across Android and browser. Keep arena bounds and HUD hit testing consistent after resize. Retain the existing targeting inputs, including right-click cancellation on browser HUD controls, and hide the deployment badge while the arena HUD is present so it cannot cover skill labels.

## Risks / Trade-offs

- Reclaiming canvas pixels can merely move the obstruction onto the arena. Compare usable arena area, not canvas height alone: at fixed viewport, insets, camera zoom, and match state, subtract reserved strips, opaque HUD regions and HUD hit regions from the usable viewport without double counting. Keep the minimap and other unchanged UI constant. Record the comparison with the upgrade menu closed and open, and check transient aiming controls separately.
- Upgrade choices and targeting controls can collide on small screens. Verify landscape tablet and smaller Android safe areas with the menu open, and adapt anchoring without shrinking touch targets.
- HUD input can become an unintended world action if only the visuals move. Check control taps, cancelled gestures, and uncovered adjacent arena taps, including the former bottom HUD region if it becomes playable.

## Arena-area comparison

The previous Android DOM HUD was measured using 1024 × 600 and 640 × 360 CSS viewports, no system insets, unchanged camera zoom, and a living level-3 Damagedealer with three level-1 skills, 140 XP, one unspent point, and no active aim. Its 160-pixel footer left an arena of 1024 × 440 (450,560 px²) and 640 × 200 (128,000 px²), respectively, before subtracting unchanged arena overlays such as the minimap.

The same fixture gives the following areas after subtracting the new HUD's visible interactive or opaque regions. This compares the HUD only; shared arena overlays are excluded from both measurements.

| Landscape viewport | Previous HUD | B2 menu closed | B2 menu open | B2 menu and Mortar aim open |
|---|---:|---:|---:|---:|
| 1024 × 600 | 450,560 px² | 596,624 px² | 589,712 px² | 577,701 px² |
| 640 × 360 | 128,000 px² | 212,624 px² | 205,712 px² | 193,701 px² |

The Phaser acceptance fixture exercises both the browser and Android client paths at both sizes using simulated room state. It checks the actual hit regions and the Android layout after changing landscape insets with the menu open. Server ability and progression behavior is covered separately; this does not represent a live multiplayer match on a physical Android device.
