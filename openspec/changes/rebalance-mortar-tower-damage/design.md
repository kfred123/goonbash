# Design

## Context

See proposal.md for motivation. Mortar snapshots its shared building multiplier at launch and uses the existing damage pipeline. Bots select abilities from copied, team-visible observations, but currently prioritize any tower or base within Mortar's 900-unit range.

## Goals / Non-Goals

**Goals:** Reduce risk-free structure damage without changing the shell's unit-combat behavior or bypassing existing mitigation.

**Non-Goals:** Change tower targeting/range, player blind-fire permissions, movement policy, protocols, or other ability tuning.

## Decisions

- Set the shared building multiplier to 1.5 for all ranks. At 12 fire damage this gives 36 building damage at rank 1 and 68.4 at rank 10, before mitigation: half the previous damage but still 50% more than unit damage. Increasing cooldown would also weaken unit combat; reducing player range would remove intended artillery reach.
- Filter bot Mortar candidates so towers and bases must also lie within the bot's normal fire range. Apply this before both structure priority and the fallback choice so an excluded tower cannot leak through the fallback. Mobile-unit candidates retain full Mortar range. Random aim offsets or remembered coordinates would obscure the cause rather than require a committed siege.
- Preserve existing structure priority among eligible candidates and preserve rocket/rapid-fire fallback. No new state or targeting memory is needed; every decision uses current observations.

## Risks / Trade-offs

- [Bots lose long-range structure siege] → They retain mortar during normal-range pushes and full-range attacks on mobile units; tests cover both.
- [The multiplier alone cannot establish ideal match balance] → It provides a measurable 50% reduction; future playtests can tune further without changing this targeting rule.

## Migration Plan

Deploy shared configuration and backend policy together through the existing workspace build. No stored-state migration is required. Roll back the configuration and policy together if playtesting reveals undesirable siege pacing.
