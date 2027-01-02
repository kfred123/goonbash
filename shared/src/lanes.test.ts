import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLanePath, getLaneWaypoints, isPointOnLane, laneEntryPoint, nearestLaneTangent, pointAlongPath, samplePathWithTangent, LANE_EDGE_Y, LANE_PINCH_DEPTH, LANE_ROAD_WIDTH, LANE_SAMPLE_STEP } from "./lanes.js";
import type { LanePoint } from "./lanes.js";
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

const pathLength = (lane: { x: number; y: number }[]) => lane.slice(1)
  .reduce((sum, point, index) => sum + Math.hypot(point.x - lane[index].x, point.y - lane[index].y), 0);

test("builds smooth curved lanes from base to base without right-angled corners", () => {
  for (const [index, lane] of getLaneWaypoints(blueBase, redBase).entries()) {
    assert.deepEqual(lane[0], blueBase);
    assert.deepEqual(lane[lane.length - 1], redBase);
    assert.deepEqual(buildLanePath(blueBase, redBase, LANE_EDGE_Y[index]), lane.slice(1));
    let maxTurn = 0;
    for (let point = 1; point < lane.length - 1; point += 1) {
      const incoming = Math.atan2(lane[point].y - lane[point - 1].y, lane[point].x - lane[point - 1].x);
      const outgoing = Math.atan2(lane[point + 1].y - lane[point].y, lane[point + 1].x - lane[point].x);
      const turn = Math.abs(outgoing - incoming);
      maxTurn = Math.max(maxTurn, Math.min(turn, 2 * Math.PI - turn));
    }
    assert.ok(maxTurn <= Math.PI / 12, `lane ${index} turns ${maxTurn * 180 / Math.PI} degrees at one waypoint`);
    const steps = lane.slice(1).map((point, step) => Math.hypot(point.x - lane[step].x, point.y - lane[step].y));
    assert.ok(Math.max(...steps) <= LANE_SAMPLE_STEP * 1.5 && Math.min(...steps) > 0);
    assert.ok(lane.every((point) => Math.abs(point.y - 600) <= Math.abs(LANE_EDGE_Y[index] - 600) + 1e-9),
      "no lane point lies further out than its row");
  }
});

test("returns two equal-length mirrored lanes that pinch toward the center without touching", () => {
  const lanes = getLaneWaypoints(blueBase, redBase);
  assert.equal(lanes.length, 2);
  assert.ok(Math.abs(pathLength(lanes[0]) - pathLength(lanes[1])) < 1e-6);
  for (const lane of lanes) {
    for (const point of lane) {
      assert.ok(lane.some((other) => Math.abs(other.x - (2400 - point.x)) < 1e-9 && Math.abs(other.y - point.y) < 1e-9),
        "each lane is mirrored between the teams");
      assert.ok(lanes.some((other) => other !== lane
        && other.some((mirror) => Math.abs(mirror.x - point.x) < 1e-6 && Math.abs(mirror.y - (1200 - point.y)) < 1e-6)),
        "upper and lower lanes mirror each other");
    }
  }
  const pinch = lanes.map((lane) => lane.reduce((best, point) => Math.abs(point.x - 1200) < Math.abs(best.x - 1200) ? point : best));
  assert.deepEqual(pinch.map((point) => point.x), [1200, 1200]);
  assert.ok(Math.abs(pinch[0].y - (LANE_EDGE_Y[0] + LANE_PINCH_DEPTH)) < 1e-9);
  assert.ok(pinch[1].y - pinch[0].y - LANE_BORDER_WIDTH >= 300, "clear grass remains at the pinch");
  for (const point of lanes[0]) {
    if (point.x < 500 || point.x > 1900) continue;
    assert.equal(isPointOnLane(point, [lanes[1]], LANE_BORDER_WIDTH * 2 + 300), false, "lanes stay apart away from the bases");
  }
});

test("lane segments never cross each other", () => {
  const cross = (a: LanePoint, b: LanePoint, c: LanePoint) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (const lane of getLaneWaypoints(blueBase, redBase)) {
    for (let first = 1; first < lane.length; first += 1) {
      for (let second = first + 2; second < lane.length; second += 1) {
        const [a, b, c, d] = [lane[first - 1], lane[first], lane[second - 1], lane[second]];
        const intersects = cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
        assert.equal(intersects, false, `segments ${first} and ${second} intersect`);
      }
    }
  }
});

test("finds the lane entry point just outside a base", () => {
  const lane = ARENA_LANES[0];
  const entry = laneEntryPoint(lane, blueBase, 120);
  assert.ok(Math.hypot(entry.x - blueBase.x, entry.y - blueBase.y) > 120);
  const before = lane[lane.indexOf(entry) - 1];
  assert.ok(Math.hypot(before.x - blueBase.x, before.y - blueBase.y) <= 120);
  const redEntry = laneEntryPoint(lane, redBase, 120);
  assert.ok(redEntry.x > 1800 && Math.hypot(redEntry.x - redBase.x, redEntry.y - redBase.y) > 120);
});
test("interpolates by distance along each segment", () => {
  assert.deepEqual(pointAlongPath([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }], 0.5), {
    x: 3,
    y: 0.5
  });
});

test("classifies points inside the rendered lane width as lane terrain", () => {
  const lanes = getLaneWaypoints(blueBase, redBase);
  const pinchY = LANE_EDGE_Y[1] - LANE_PINCH_DEPTH;
  assert.equal(isPointOnLane({ x: 1200, y: pinchY }, lanes), true);
  assert.equal(isPointOnLane({ x: 1200, y: pinchY + 55 }, lanes), true);
  assert.equal(isPointOnLane({ x: 1200, y: pinchY - 77 }, lanes), true);
  assert.equal(isPointOnLane({ x: 1200, y: pinchY - 78 }, lanes), false);
  assert.equal(isPointOnLane({ x: 1200, y: 600 }, lanes), false);
  assert.equal(isPointOnLane(laneEntryPoint(lanes[0], blueBase, 150), lanes), true);
  assert.equal(isPointOnLane({ x: 100, y: 600 }, lanes), false);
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
