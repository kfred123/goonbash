# Design

## Context

`GameRoom.applyDamage` calls `distributeKillXp(victimPos, isPlayerKill, tanks)` for tank and minion deaths. It selects all living tanks in range regardless of team (see `progressionService.ts`). Towers die in the same function but trigger only base-protection sync. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- Restrict kill XP to the scoring team while keeping radius sharing.
- Reward tower destruction with the player-kill amount.

**Non-Goals:**
- Killer attribution, assists, bonuses, or catch-up mechanics.
- Changing XP amounts for minions/players, level thresholds, or stat growth.
- XP for bases or barricades.

## Decisions

- **Scoring team = opposite of the victim's team**, not the attacker's team. Projectile owners can be towers or minions, and the victim's team is always known. Alternative (attacker team lookup) adds failure cases for no gain, since friendly fire does not exist.
- **Replace the `isPlayerKill` boolean with an explicit XP amount/victim kind** (e.g. `distributeKillXp(victimPos, victimTeam, amount, tanks)`), with `KILL_XP_TOWER = KILL_XP_PLAYER` in `shared/src/progression.ts`. A separate constant lets tower XP be tuned independently.
- **Team filter lives in `findEligibleTanksForKillXp`**, next to the existing alive and radius checks, so one function owns eligibility.
- **Tower XP is triggered in the existing Tower branch of `applyDamage`**, using the tower's position.

## Risks / Trade-offs

- [Teams with no tank nearby waste the XP] → Intended; radius sharing already behaves this way.
- [Tower pushes grant large XP to a group] → 50 XP equals a player kill; tune the constant if balance requires.
