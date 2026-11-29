# Tasks

## 1. Respawn Balance

- [x] 1.1 Update the respawn-delay helper to return 5 seconds at level 1 plus 2 seconds per level above 1, and verify level 1, 5, and 10 helper cases pass.
- [x] 1.2 Update existing room/respawn test expectations and verify repeated deaths and match-end behavior still preserve independent deadlines.

## 2. Server Passive Healing

- [x] 2.1 Add permanent healing for living player tanks at 1% of each tank's current maximum HP per second, clamped to current maximum HP.
- [x] 2.2 Wire passive healing into the existing room simulation tick and verify it cannot heal dead units.
- [x] 2.3 Add focused combat or room tests for player-tank healing, minion exclusion, full-HP clamping, and elapsed-time scaling.

## 3. Integration Verification

- [x] 3.1 Run the focused backend combat/respawn tests and confirm all new healing and timing scenarios pass.
- [x] 3.2 Run the backend test suite and confirm existing combat, respawn, healer, and multiplayer behavior remains stable.
