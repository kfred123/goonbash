import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseBotLane, towerLaneIndex, type LaneSituation } from "./botLanes.js";

const lane = (overrides: Partial<LaneSituation> = {}): LaneSituation =>
  ({ alliedTanks: 0, ownTowersAlive: 4, knownEnemyRuins: 0, ...overrides });

function share(lanes: LaneSituation[], laneIndex: number, samples = 1000): number {
  let hits = 0;
  for (let index = 0; index < samples; index += 1) {
    if (chooseBotLane(lanes, () => (index + 0.5) / samples) === laneIndex) hits += 1;
  }
  return hits / samples;
}

test("equal lanes are chosen by the random value", () => {
  assert.equal(chooseBotLane([lane(), lane()], () => 0.25), 0);
  assert.equal(chooseBotLane([lane(), lane()], () => 0.75), 1);
  assert.ok(Math.abs(share([lane(), lane()], 0) - 0.5) < 0.01);
});

test("a lane with more allied tanks is chosen less often but not never", () => {
  const upper = share([lane({ alliedTanks: 2 }), lane()], 0);
  assert.ok(upper > 0.05 && upper < 0.2, `${upper}`);
});

test("own towers and seen enemy ruins attract bots", () => {
  assert.ok(share([lane({ ownTowersAlive: 4 }), lane({ ownTowersAlive: 1 })], 0) > 0.6);
  assert.ok(share([lane(), lane({ knownEnemyRuins: 2 })], 1) > 0.7);
});

test("lane indices are read from tower ids", () => {
  assert.equal(towerLaneIndex("red-tower-lane-1-0-left"), 1);
  assert.equal(towerLaneIndex("fixture-tower"), undefined);
});
