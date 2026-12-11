# Proposal

## Why

Kill XP is currently shared by every living tank within 500 units of a death, including the victim's own team. Enemies profit from their own losses, and towers give no XP at all. Radius sharing itself is worth keeping, because attribution to the killer would favour damage dealers over supporting roles.

## What Changes

- Kill XP is awarded only to living tanks of the team that scored the kill (the team opposing the victim). The victim's team receives nothing.
- The 500-unit radius sharing stays: every eligible tank of the scoring team within range gets the full reward, independent of who dealt the damage.
- Destroying a tower now awards XP equal to a player-tank kill (50) under the same team and radius rules.
- Minion kills (10) and player-tank kills (50) keep their current amounts.

## Capabilities

### New Capabilities

### Modified Capabilities
- `player-progression`: the "Award Kill Experience to Nearby Players" requirement changes from team-agnostic to scoring-team-only and gains tower kills as an XP source.

## Impact

- `backend/src/rooms/progressionService.ts`: `distributeKillXp` / `findEligibleTanksForKillXp` need the scoring team and a tower reward.
- `backend/src/rooms/GameRoom.ts`: `applyDamage` death handling passes the victim's team and triggers XP on tower death.
- `shared/src/progression.ts`: new tower XP constant.
- Tests in `backend/src/rooms/progressionService.test.ts` and `shared/src/progression.test.ts`.
- No schema or client changes.
