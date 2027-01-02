## MODIFIED Requirements

### Requirement: Configurable road width and clear inter-lane grass spacing

The arena SHALL provide centrally adjustable road-width and clear-grass-gap factors relative to the pre-change geometry. Their defaults SHALL be 1.38 and 0.90 respectively; the road-width default is 15% greater than the previously configured factor of 1.20. The road-width factor SHALL apply to both the paved width and the total outer-border width. The lane rows SHALL be the outermost centerline positions of the two curved lanes. The grass gap SHALL be measured perpendicular to the lane rows between the facing outer road borders at those rows, not between their centerlines. The two lane rows SHALL be mirrored around the arena's vertical center. Where the curved lanes bend toward the center, the facing road borders SHALL keep a clear grass gap of at least 300 world units. Arena bounds, base positions, and the two-lane topology SHALL remain unchanged.

#### Scenario: Default dimensions are applied
- **WHEN** an arena uses the default factors
- **THEN** the paved road width is 154.56 world units instead of 112 and the total outer-border width is 171.12 instead of 124
- **AND** the clear grass gap between the two lane rows is 563.4 world units instead of 626
- **AND** the upper and lower lane rows are at y = 232.74 and 967.26 respectively
- **AND** the arena remains 2400 by 1200 world units with bases at (240, 600) and (2160, 600)

#### Scenario: Curved lanes keep clear grass at the pinch
- **WHEN** the default arena is rendered with curved lanes
- **THEN** no lane centerline lies further from the arena's horizontal center than its lane row
- **AND** the facing outer road borders of the two lanes are at least 300 world units apart wherever the lanes run side by side

#### Scenario: Road width is adjusted independently of the grass gap
- **WHEN** the road-width factor changes while the grass-gap factor remains 0.90
- **THEN** road widths change relative to their original dimensions
- **AND** lane rows are recomputed so the clear grass gap between them remains 563.4 world units
- **AND** changing road width from 1.20 to 1.38 increases the paved width from 134.4 to 154.56 and the outer-border width from 148.8 to 171.12 world units

#### Scenario: Baseline geometry can be restored
- **WHEN** both geometry factors are set to 1.00
- **THEN** the road widths return to 112 and 124 world units
- **AND** the lane rows are at y = 225 and 975
- **AND** the clear grass gap between the lane rows returns to 626 world units

#### Scenario: Invalid geometry is rejected
- **WHEN** factors would place either lane's outer road border outside the 1200-unit arena height
- **THEN** world-dimension derivation fails instead of producing clipped roads
