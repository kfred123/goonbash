# Spec Delta

## Purpose

Provides slow server-authoritative recovery for living player tanks so damaged tanks regain health permanently over time instead of relying exclusively on abilities or respawning.

## ADDED Requirements

### Requirement: Permanent Passive Tank Recovery
The system SHALL regenerate 1% of each living player tank's current maximum HP per second.

#### Scenario: Living tank heals passively
- **WHEN** a living tank has less than its current maximum HP
- **THEN** the server regenerates 1% of that tank's current maximum HP per second and clamps its HP at the current maximum

#### Scenario: Healing stops at full HP
- **WHEN** a living player tank reaches its current maximum HP
- **THEN** the server applies no additional passive-healing recovery

### Requirement: Passive Healing Eligibility
Passive healing SHALL apply only to living player tanks.

#### Scenario: Both teams receive passive healing
- **WHEN** living player tanks from either team are damaged
- **THEN** the server increases their HP using 1% of their current maximum HP per second

#### Scenario: Minions receive no passive healing
- **WHEN** a damaged minion is alive
- **THEN** the server does not increase the minion's HP from passive healing

#### Scenario: Dead tanks receive no passive healing
- **WHEN** a dead player tank would otherwise qualify for passive healing
- **THEN** the server does not increase or alter its zero HP

#### Scenario: Healing is server authoritative
- **WHEN** elapsed simulation time passes while eligible player tanks remain alive
- **THEN** only the server-owned simulation state changes HP and synchronized clients observe the resulting values
