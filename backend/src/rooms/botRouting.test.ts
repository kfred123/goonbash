import assert from "node:assert/strict";
import { test } from "node:test";
import { ARENA_LANES, Base, GameState, isPointOnLane, Tank } from "shared";
import { observeBot, type BotEntity } from "./botObservation.js";
import { decideBot } from "./botPolicy.js";

function observation(team: "blue" | "red", x: number, y: number) {
  const state = new GameState();
  const bot = Object.assign(new Tank(), {
    id: "bot", team, x, y, controllerType: "bot", botDifficulty: "easy"
  });
  state.tanks.set(bot.id, bot);
  return observeBot(state, bot);
}

function entity(id: string, kind: BotEntity["kind"], x: number, y: number): BotEntity {
  return { id, kind, x, y, hp: 100, maxHp: 100, fireRange: 187.5 };
}

/** The lane waypoint at the central pinch (x = 1200), where the curved lane runs horizontally. */
function pinchIndex(lane: { x: number; y: number }[]) {
  return lane.findIndex(point => point.x === 1200);
}

test("bots follow the nearest lane in both directions and advance at turns", () => {
  for (const team of ["blue", "red"] as const) {
    for (const lane of ARENA_LANES) {
      const path = team === "blue" ? lane : [...lane].reverse();
      const bot = observation(team, (path[0].x + path[1].x) / 2, (path[0].y + path[1].y) / 2);
      assert.deepEqual(decideBot(bot, 0).command, path[1]);
      Object.assign(bot.self, path[1]);
      assert.deepEqual(decideBot(bot, 0).command, path[2]);
      Object.assign(bot.self, path[2]);
      assert.deepEqual(decideBot(bot, 0).command, path[3]);
    }
  }
});

test("bots rejoin a lane and do not cut across it for distant visible objectives", () => {
  const lane = ARENA_LANES[0];
  const pinch = lane[pinchIndex(lane)];
  const bot = observation("blue", 1200, pinch.y + 100);
  bot.enemies.push(entity("enemy-base", "base", 2160, 600));
  const rejoin = decideBot(bot, 0).command;
  assert.ok("x" in rejoin && Math.hypot(rejoin.x - pinch.x, rejoin.y - pinch.y) < 1e-6, "rejoins the lane at the nearest point");
  Object.assign(bot.self, pinch);
  assert.deepEqual(decideBot(bot, 0).command, lane[pinchIndex(lane) + 1]);
  bot.enemies[0] = entity("nearby", "tank", 1250, pinch.y);
  assert.deepEqual(decideBot(bot, 0).command, { targetId: "nearby" });
});

test("bots stay on their lane near their base when the base does not block the route", () => {
  const lane = ARENA_LANES[0];
  const bot = observation("blue", lane[4].x, lane[4].y);
  bot.allies.push(entity("base", "base", 240, 600));
  assert.deepEqual(decideBot(bot, 0).command, lane[5]);
});

test("bots behind their base detour toward a lane corner instead of the enemy base", () => {
  const bot = observation("blue", 160, 600);
  bot.allies.push(entity("base", "base", 240, 600));
  const command = decideBot(bot, 0).command;
  assert.ok(!("targetId" in command));
  assert.notDeepEqual(command, ARENA_LANES[0][1]);
  assert.ok(command.x < 600);
});

test("bots pass allied tanks occupying a lane turn", () => {
  const lane = ARENA_LANES[0];
  const bot = observation("blue", lane[2].x - 50, lane[2].y);
  bot.allies.push(entity("blocker", "tank", lane[2].x, lane[2].y));
  assert.notDeepEqual(decideBot(bot, 0).command, lane[2]);
  assert.notDeepEqual(decideBot(bot, 0).command, { targetId: "blocker" });
});

test("visible threats to the base and towers take priority over unrelated enemies", () => {
  for (const team of ["blue", "red"] as const) {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      const bot = observation(team, 1200, 900);
      bot.self.difficulty = difficulty;
      const baseX = team === "blue" ? 240 : 2160;
      bot.allies.push(entity("base", "base", baseX, 900), entity("tower", "tower", 1200, 400));
      bot.enemies.push(entity("nearby", "tank", 1250, 900),
        entity("tower-threat", "minion", 1200, 450), entity("base-threat", "tank", baseX, 1000));
      assert.deepEqual(decideBot(bot, 0).command, { targetId: "base-threat" });
      bot.enemies.pop();
      assert.deepEqual(decideBot(bot, 0).command, { targetId: "tower-threat" });
      bot.enemies.pop();
      assert.deepEqual(decideBot(bot, 0).command, { targetId: "nearby" });
    }
  }
});

test("healthy non-tanks position cover relative to a selected structure threat", () => {
  const bot = observation("blue", 1200, 800);
  bot.self.difficulty = "medium";
  bot.self.role = "support";
  const tower = entity("tower", "tower", 1200, 900);
  tower.fireRange = 0;
  bot.allies.push(tower, entity("cover", "tank", 1200, 900));
  bot.enemies.push(entity("unrelated", "tank", 1000, 800), entity("tower-threat", "tank", 1200, 1000));
  const command = decideBot(bot, 0).command;
  assert.ok(!("targetId" in command));
  assert.ok(Math.abs(command.x - 1248) < 1);
  assert.ok(Math.abs(command.y - 828) < 1);
});

test("concealed enemies near a structure do not affect defense decisions", () => {
  const state = new GameState();
  const bot = Object.assign(new Tank(), {
    id: "bot", team: "blue", x: 1200, y: 600, controllerType: "bot", botDifficulty: "easy"
  });
  const base = Object.assign(new Base(), { id: "base", team: "blue", x: 240, y: 600, sightRange: 0 });
  const enemy = Object.assign(new Tank(), { id: "enemy", team: "red", x: 300, y: 600 });
  state.tanks.set(bot.id, bot);
  state.bases.set(base.id, base);
  const before = decideBot(observeBot(state, bot), 0);
  state.tanks.set(enemy.id, enemy);
  assert.deepEqual(decideBot(observeBot(state, bot), 0), before);
  base.sightRange = 468;
  assert.deepEqual(decideBot(observeBot(state, bot), 0).command, { targetId: enemy.id });
});

test("a distant preferred objective does not mask a reachable enemy", () => {
  const bot = observation("blue", 1000, 900);
  bot.self.difficulty = "medium";
  bot.enemies.push(entity("tower", "tower", 1400, 900), entity("enemy", "tank", 690, 900));
  assert.deepEqual(decideBot(bot, 0).command, { targetId: "enemy" });
});

test("a committed bot keeps its lane even when standing on the other lane", () => {
  const lowerLane = ARENA_LANES[1];
  const bot = observation("blue", 1200, lowerLane[pinchIndex(lowerLane)].y);
  assert.deepEqual(decideBot(bot, 0).command, lowerLane[pinchIndex(lowerLane) + 1]);
  const command = decideBot(bot, 0, 0).command;
  assert.ok(!("targetId" in command));
  assert.ok(command.y < bot.self.y - 100);
  assert.ok(isPointOnLane(command, [ARENA_LANES[0]]));
});
