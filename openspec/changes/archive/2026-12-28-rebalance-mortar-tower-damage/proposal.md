# Proposal

## Why

Mortar's 3× building bonus lets damage-dealer bots repeatedly shell fixed tower coordinates with little risk. Siege damage should supplement a committed push rather than dominate tower removal from safety.

## What Changes

- Reduce Mortar's building multiplier from 3.0 to 1.5 at every rank, preserving unit damage, cooldown, range, and flight behavior.
- Let bots choose towers and bases for Mortar only when currently visible and within their normal attack range; retain long-range mobile-unit targeting and other ability choices.
- Add regression coverage for building damage, mitigation, and bot targeting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `damagedealer-mortar-ability`: Reduce the building bonus and specify bot siege-target eligibility.

## Impact

Shared ability configuration, backend bot selection, and existing shared/backend tests. No new dependencies, protocol changes, or tower-stat changes. Resolves #53.
