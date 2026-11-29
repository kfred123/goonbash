# Spec Delta

## ADDED Requirements

### Requirement: Adaptive Minion Spawn Interval
The backend SHALL lengthen each team lane's spawn interval as that team lane's minion count grows, counting active minions and pending spawns. Waves SHALL keep their fixed cadence, and a team lane SHALL spawn on a wave only when enough waves have passed since its last spawn for its current count. A team lane with few minions SHALL spawn on every wave when it has available population and pending-spawn capacity.

#### Scenario: Lane with few minions
- **WHEN** a wave fires and a team lane has fewer minions than the first slowdown threshold, with available population and pending-spawn capacity
- **THEN** that team lane receives a minion in this wave

#### Scenario: Crowded lane slows down
- **WHEN** a team lane's minion count has reached a slowdown threshold
- **THEN** that team lane skips waves until the required number of waves has passed since its last spawn
- **AND** other team lanes below the threshold with available population and pending-spawn capacity still spawn on every wave

#### Scenario: Lane recovers its rhythm
- **WHEN** minions in a slowed team lane die and its count drops below the slowdown threshold
- **THEN** that team lane spawns on every wave again when it has available population and pending-spawn capacity

### Requirement: Bound Minion Population
The backend SHALL cap each team's minions per lane, counting active minions and pending spawns together. When a team lane is at its cap, it SHALL pause spawning until its count drops. A minion that dies or never activates because the match ended SHALL NOT count toward the cap.

#### Scenario: Lane reaches its cap
- **WHEN** waves fire and a team lane already has its maximum number of active and pending minions
- **THEN** no new minion is created for that team lane, however many waves pass

#### Scenario: Capacity frees up
- **WHEN** a minion in a capped team lane dies
- **THEN** that team lane may spawn again on a later wave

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
- **AND** later waves resume spawning according to the adaptive interval and cap
