# Tasks

## 1. Layout selection and baseline

- [x] 1.1 Record the requester-confirmed B2 layout, level-up menu, and narrow-viewport behavior in `design.md`.
- [x] 1.2 Capture the current arena bounds and HUD regions on a landscape tablet and a smaller landscape Android viewport. Record viewport, insets, zoom, and match state for a like-for-like comparison in `design.md`.

## 2. Skill controls and progression

- [x] 2.1 Render recognizable ability icons in both HUDs, with accessible names and existing shortcuts and status cues. Verify each role retains its skill order and that locked, ready, active/targeted, and cooling-down states remain distinguishable.
- [x] 2.2 Show the centered `↑ LVL` trigger for eligible purchases, three `+ 1` choices when opened, and `X` to cancel. Cover learning, upgrading, maxed skills, spending the final point, and purchase input not activating a skill. Verify hidden choices neither accept input nor shift skill icons and that progression feedback remains visible.

## 3. Layout and input

- [x] 3.1 Apply the chosen layout to the Android and browser HUDs. Verify safe-area placement, non-overlapping hit targets, Android's 48 by 48 dp minimum, and correct canvas/hit-region alignment after resizing with the level-up menu open.
- [x] 3.2 Update arena input routing for the chosen layout. Exercise skill and upgrade taps, uncovered arena input, minimap input, pinch or interrupted touches, and ground targeting preview, confirmation, and cancellation in the existing client checks.

## 4. Arena and match-flow verification

- [x] 4.1 Compare the result against the tablet baseline using the method in `design.md`; record the visible and interactive arena gain with the level-up menu open and closed, and check that transient aiming controls remain usable.
- [x] 4.2 Exercise the in-match HUD in the Android and browser acceptance fixture: gain a point, learn or upgrade, activate via touch or mouse and assigned keys where available, and verify synchronized progression and cooldown updates against simulated room state. Verify unchanged server rules in the focused ability and progression tests.
