# Design

## Context

See `proposal.md` for motivation. The backend already performs a per-update simulation tick, tracks living state and HP for tanks, and has a shared `healOverTick` clamp. Player respawns currently use `respawnDelayMs(level)` and store the resulting absolute deadline once on death.

## Goals / Non-Goals

**Goals:** Add a small permanent recovery mechanic for living player tanks, keep healing authoritative and team-safe, and raise the early respawn cost without changing role progression or healer abilities.

**Non-Goals:** No new health HUD, passive-healing visual effects, healer-aura changes, role stat changes, protocol fields, or persistence.

## Decisions

### 1. Passive healing runs in the room simulation tick

Add a room-level passive-healing pass after elapsed simulation time is available and before/alongside existing healer-aura resolution. For each living player tank, if it is damaged, apply `healOverTick(hp, maxHp, maxHp * 0.01, elapsedSeconds)` so HP is elapsed-time-scaled and clamped. The rate recalculates from each tank's current maximum HP, so level progression and role HP changes are reflected without additional state.

The server owns both eligibility and state mutation. The existing tank schema and health replication remain sufficient; no client sends healing requests or base-repair state.

### 2. Use an explicit percentage with no extra tuning state

Keep the passive-healing percentage in the backend combat/healing module rather than the lobby or client. Passive healing is:

- Rate: 1% of current maximum HP per second
- Targets: living player tanks only
- No healing for dead units
- No healing for minions
- HP clamps to each tank's current maximum

This is slow enough to complement rather than replace combat healing or retreat. It remains active everywhere and applies consistently by role and progression.

### 3. Change respawn delay to a level-scaled minimum

Replace `level * 2_000` with `5_000 + max(0, level - 1) * 2_000`. This yields 5 seconds at level 1, 13 seconds at level 5, and 23 seconds at level 10. Keep the deadline calculation at death, preserve the absolute `respawnAt` field, and do not recalculate in later simulation updates.

A linear minimum formula avoids an overlong 2-second first-death result while retaining the existing pattern that higher-level tanks wait longer. Alternatives such as a fixed 10-second delay were rejected because they remove progression; a steeper exponential formula was rejected because it could frustrate late-game respawns.

### 4. Focus tests at the helper and room levels

Update helper tests for level-1/5/10 delays and integration tests for both-team player-tank healing, dead-tank exclusion, minion exclusion, full-HP behavior, and elapsed-time clamping. Reuse the existing room test setup and `healOverTick` implementation rather than creating client-authoritative healing.

## Risks / Trade-offs

- [Permanent healing may reduce the benefit of combat actions] -> Keep the rate at 1% of maximum HP per second and retain healer abilities as the stronger targeted recovery mechanic.
- [Respawn timing changes late-level behavior] -> Level scaling remains linear and the formula is isolated in one helper.
- [Simulation tick variance could over/under-heal] -> Use elapsed seconds and clamp to `maxHp`, matching existing aura healing behavior.

## Migration Plan

Deploy the backend with both formula and healing changes together. No stored data, protocol migration, or frontend deployment is required. If rollback is needed, restore the previous `respawnDelayMs` helper and remove the room-level passive-healing pass; role stats and existing respawn state remain compatible.
