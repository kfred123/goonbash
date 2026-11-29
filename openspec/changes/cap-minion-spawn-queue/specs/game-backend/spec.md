# Spec Delta

## ADDED Requirements

### Requirement: Bound Minion Population
The backend SHALL cap each team's minions per lane, counting active minions and pending spawns together. When a team lane is at its cap, a wave SHALL skip that lane rather than queue another minion. A minion that dies or never activates because the match ended SHALL NOT count toward the cap.

#### Scenario: Wave reaches a full lane
- **WHEN** the spawn timer fires and a team lane already has its maximum number of active and pending minions
- **THEN** no new minion is created for that team lane in this wave
- **AND** lanes below their cap still receive their wave minion

#### Scenario: Capacity frees up
- **WHEN** a minion in a capped team lane dies
- **THEN** the next wave may spawn a new minion for that team lane

### Requirement: Bounded Pending Spawn Retries
The backend SHALL limit how many spawns can wait in each team lane for a clear activation position. A wave SHALL NOT queue a spawn for a team lane whose pending limit is reached. Every pending spawn SHALL be retried on each tick, so one blocked lane or team cannot starve the others. Pending spawns SHALL still activate only at collision-safe positions.

#### Scenario: Sustained blocked spawns
- **WHEN** the spawn areas of both bases stay blocked through many consecutive waves
- **THEN** the number of pending spawns never exceeds the per-lane pending limit multiplied by the number of team lanes
- **AND** no active minion overlaps a blocker

#### Scenario: Blocked lane does not starve others
- **WHEN** one team lane's spawn area is blocked and another lane's spawn area is clear
- **THEN** the clear lane's pending spawn activates on the next tick even though the blocked lane keeps retrying

#### Scenario: Spawning resumes after a stalemate clears
- **WHEN** blocked spawn areas become clear
- **THEN** the remaining pending spawns activate at collision-safe positions within their assigned lanes
- **AND** later waves resume queuing spawns up to the per-lane cap
