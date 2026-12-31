import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BARRICADE_LENGTH, BARRICADE_THICKNESS, barricadeOverlapsCircle,
  barricadePlacementAt, barricadePointRejection, barricadesOverlap
} from "./barricade.js";
import { LANE_EDGE_Y, LANE_ROAD_WIDTH } from "./lanes.js";
import { ARENA_LANES } from "./arena.js";

const row = LANE_EDGE_Y[1];

test("validates barricade placement bounds, range, and road position", () => {
  const tank = { x: 1000, y: row - 100 };
  assert.equal(barricadePointRejection(tank, 1000, row, 100), null);
  assert.equal(barricadePointRejection(tank, 1000, row + 0.01, 100), "out_of_range");
  assert.equal(barricadePointRejection(tank, 1000, row - 200, 200), "off_lane");
  for (const value of [NaN, Infinity, undefined, null, "900", -1, 2401]) {
    assert.equal(barricadePointRejection(tank, value, row, 500), "invalid_point");
  }
});

test("aligns a road-width barricade perpendicular to the nearest lane segment", () => {
  const lowerLane = barricadePlacementAt({ x: 1200, y: row });
  assert.ok(lowerLane);
  assert.equal(lowerLane.length, LANE_ROAD_WIDTH);
  assert.equal(lowerLane.radius, BARRICADE_THICKNESS / 2);
  assert.ok(Math.abs(lowerLane.angle - Math.PI / 2) < 1e-9);

  const upperLane = ARENA_LANES[0];
  const point = { x: 2160, y: 400 };
  const placement = barricadePlacementAt(point, [upperLane]);
  assert.ok(placement);
  const from = upperLane[2];
  const to = upperLane[3];
  assert.ok(Math.abs(placement.angle - (Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2)) < 1e-9);
  assert.equal(BARRICADE_LENGTH, LANE_ROAD_WIDTH);
});

test("detects overlap with circular structures and other barricades", () => {
  const first = barricadePlacementAt({ x: 1200, y: row })!;
  const parallel = { ...first, x: 1215 };
  const separated = { ...first, x: 1225, y: row - 300 };
  assert.equal(barricadeOverlapsCircle(first, { x: 1200, y: row + 30, radius: 20 }), true);
  assert.equal(barricadeOverlapsCircle(first, { x: 1200, y: row + 100, radius: 10 }), false);
  assert.equal(barricadesOverlap(first, parallel), true);
  assert.equal(barricadesOverlap(first, separated), false);
});
