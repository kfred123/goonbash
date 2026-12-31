import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLanePath, getLaneWaypoints, isPointOnLane, nearestLaneTangent, pointAlongPath, samplePathWithTangent, LANE_EDGE_Y, LANE_ROAD_WIDTH } from "./lanes.js";
import { ARENA_LANES, BLUE_BASE_POSITION, RED_BASE_POSITION, WORLD_WIDTH, WORLD_HEIGHT, LANE_BORDER_WIDTH } from "./arena.js";

const blueBase = { x: 240, y: 600 };
const redBase = { x: 2160, y: 600 };

test("samples unit tangents on straight and diagonal segments and the incoming segment at vertices", () => {
  const path = [{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 8, y: 4 }];
  assert.deepEqual(samplePathWithTangent(path, 0.25), {
    point: { x: 1.5, y: 2 }, tangent: { x: 0.6, y: 0.8 }
  });
  assert.deepEqual(samplePathWithTangent(path, 0.5), {
    point: { x: 3, y: 4 }, tangent: { x: 0.6, y: 0.8 }
  });
  assert.deepEqual(samplePathWithTangent(path, 0.75), {
    point: { x: 5.5, y: 4 }, tangent: { x: 1, y: 0 }
  });
  for (const fraction of [-1, 0, 0.25, 0.5, 0.75, 1, 2]) {
    assert.deepEqual(samplePathWithTangent(path, fraction).point, pointAlongPath(path, fraction));
  }
});

test("repeated points do not remove endpoint or vertex tangents", () => {
  const start = { x: 0, y: 0 };
  const turn = { x: 3, y: 0 };
  const end = { x: 3, y: 3 };
  const path = [start, start, turn, turn, end, end];
  assert.deepEqual(samplePathWithTangent(path, 0), { point: start, tangent: { x: 1, y: 0 } });
  assert.deepEqual(samplePathWithTangent(path, 0.5), { point: turn, tangent: { x: 1, y: 0 } });
  assert.deepEqual(samplePathWithTangent(path, 1), { point: end, tangent: { x: 0, y: 1 } });
  assert.deepEqual(pointAlongPath([start, start], 0.5), start);
});

test("tangent sampling explicitly rejects unusable paths and non-finite input", () => {
  for (const path of [[], [{ x: 1, y: 2 }], [{ x: 1, y: 2 }, { x: 1, y: 2 }]]) {
    assert.throws(() => samplePathWithTangent(path, 0.5), /non-zero segment/);
  }
  assert.throws(() => samplePathWithTangent([{ x: NaN, y: 0 }], 0.5), /non-finite/);
  assert.throws(() => samplePathWithTangent([blueBase, redBase], Infinity), /non-finite/);
});

test("builds right-angled lane waypoints out to the row, along it, and into the enemy base", () => {
  assert.deepEqual(buildLanePath(blueBase, redBase, 200), [
    { x: 240, y: 200 },
    { x: 2160, y: 200 },
    { x: 2160, y: 600 }
  ]);
  assert.deepEqual(buildLanePath(redBase, blueBase, 1000), [
    { x: 2160, y: 1000 },
    { x: 240, y: 1000 },
    { x: 240, y: 600 }
  ]);
});

test("returns two equal-length blue-to-red lanes forming a ring through both bases", () => {
  const lanes = getLaneWaypoints(blueBase, redBase);
  assert.equal(lanes.length, 2);
  for (const [index, lane] of lanes.entries()) {
    assert.deepEqual(lane, [
      blueBase,
      { x: 240, y: LANE_EDGE_Y[index] },
      { x: 2160, y: LANE_EDGE_Y[index] },
      redBase
    ]);
  }
  const length = (lane: { x: number; y: number }[]) => lane.slice(1)
    .reduce((sum, point, index) => sum + Math.hypot(point.x - lane[index].x, point.y - lane[index].y), 0);
  assert.ok(Math.abs(length(lanes[0]) - length(lanes[1])) < 1e-9);
  assert.deepEqual(lanes.flat().filter((point) => point.y > LANE_EDGE_Y[0] && point.y < LANE_EDGE_Y[1]),
    [blueBase, redBase, blueBase, redBase]);
});
test("interpolates by distance along each segment", () => {
  assert.deepEqual(pointAlongPath([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }], 0.5), {
    x: 3,
    y: 0.5
  });
});

test("classifies points inside the rendered lane width as lane terrain", () => {
  const lanes = getLaneWaypoints(blueBase, redBase);
  const row = LANE_EDGE_Y[1];
  assert.equal(isPointOnLane({ x: 1200, y: row }, lanes), true);
  assert.equal(isPointOnLane({ x: 1200, y: row + 55 }, lanes), true);
  assert.equal(isPointOnLane({ x: 1200, y: row + 77 }, lanes), true);
  assert.equal(isPointOnLane({ x: 1200, y: row + 78 }, lanes), false);
  assert.equal(isPointOnLane({ x: 1200, y: 600 }, lanes), false);
  assert.equal(isPointOnLane({ x: 240, y: 400 }, lanes), true);
});

test("finds the nearest lane tangent for straight, diagonal, and repeated segments", () => {
  const lanes = [[{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]];
  assert.deepEqual(nearestLaneTangent({ x: 5, y: 2 }, lanes), { x: 1, y: 0 });
  assert.deepEqual(nearestLaneTangent({ x: 12, y: 8 }, lanes), { x: 0, y: 1 });
  assert.deepEqual(nearestLaneTangent({ x: 2, y: 2 }, [[{ x: 0, y: 0 }, { x: 3, y: 4 }]]), { x: 0.6, y: 0.8 });
  assert.equal(nearestLaneTangent({ x: 0, y: 0 }, [[{ x: 0, y: 0 }, { x: 0, y: 0 }]]), undefined);
});

test("default lane geometry preserves bounds, anchors, and mirrored traversal", () => {
  assert.deepEqual([WORLD_WIDTH, WORLD_HEIGHT], [2400, 1200]);
  assert.deepEqual(BLUE_BASE_POSITION, blueBase);
  assert.deepEqual(RED_BASE_POSITION, redBase);
  assert.ok(Math.abs(LANE_ROAD_WIDTH - 154.56) < 1e-9);
  assert.ok(Math.abs(LANE_BORDER_WIDTH - 171.12) < 1e-9);
  assert.equal(ARENA_LANES.length, 2);
  for (let index = 0; index < 2; index += 1) {
    assert.ok(Math.abs(LANE_EDGE_Y[index] - [232.74, 967.26][index]) < 1e-9);
    assert.deepEqual(getLaneWaypoints(redBase, blueBase)[index], [...ARENA_LANES[index]].reverse());
  }
  assert.ok(Math.abs(LANE_EDGE_Y[1] - LANE_EDGE_Y[0] - LANE_BORDER_WIDTH - 563.4) < 1e-9);
});
