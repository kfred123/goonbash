import assert from "node:assert/strict";
import { test, TestContext } from "node:test";
import { Base, KILL_XP_TOWER, Tank, Tower } from "shared";
import { GameRoom } from "./GameRoom.js";
import { lobbyRegistry } from "../lobbies/LobbyRegistry.js";

function setup(t: TestContext) {
  const room = new GameRoom();
  room.autoDispose = false;
  room.setPatchRate(null);
  room.setMetadata = async () => {};
  const lobby = lobbyRegistry.create("Tower progression test");
  room.onCreate({ lobbyId: lobby.id });
  room.setSimulationInterval();
  room.state.phase = "started";
  room["createLaneTowers"]();
  t.after(() => {
    room.onDispose();
    room.clock.stop();
    room.clock.clear();
    room.setSimulationInterval();
    lobbyRegistry.leave(lobby.id);
  });
  const base = room.state.bases.get("red-base") as Base;
  const towers = (team: string) => [...room.state.towers.values()].filter((tower: Tower) => tower.team === team);
  return { room, base, towers };
}

test("base damage is reduced per living friendly tower and rises as towers fall", (t) => {
  const { room, base, towers } = setup(t);
  const red = towers("red");
  assert.ok(red.length >= 8);
  assert.equal(base.protection, 0.8);
  const damage = (amount: number) => {
    const before = base.hp;
    room["applyDamage"](base, amount);
    return before - base.hp;
  };
  assert.ok(Math.abs(damage(100) - 20) < 1e-9);
  for (const tower of red.slice(0, red.length - 3)) room["applyDamage"](tower, tower.hp);
  assert.ok(Math.abs(base.protection - 0.3) < 1e-9);
  assert.ok(Math.abs(damage(100) - 70) < 1e-9);
  for (const tower of red) room["applyDamage"](tower, tower.hp);
  assert.equal(base.protection, 0);
  assert.equal(damage(100), 100);
});

test("new minions are stronger for each destroyed enemy tower, team-wide and capped", (t) => {
  const { room, towers } = setup(t);
  const spawned = () => {
    room.state.minions.clear();
    room["pendingMinions"].clear();
    room["minionLanes"].clear();
    room["laneWavesSinceSpawn"].clear();
    room["spawnWave"]();
    return [...room.state.minions.values()].filter((minion) => minion.team === "blue");
  };
  const base = spawned()[0];
  assert.equal(base.level, 0);
  const red = towers("red");
  room["applyDamage"](red[0], red[0].hp);
  const upgraded = spawned()[0];
  assert.equal(upgraded.level, 1);
  assert.equal(upgraded.maxHp, Math.round(base.maxHp * 1.1));
  assert.equal(upgraded.hp, upgraded.maxHp);
  assert.ok(Math.abs(upgraded.fireDamage - 5.5) < 1e-9);
  for (const tower of red) room["applyDamage"](tower, tower.hp);
  const capped = spawned()[0];
  assert.equal(capped.level, 3);
  assert.ok(Math.abs(capped.fireDamage - 6.5) < 1e-9);
});

test("destroying a tower awards XP only to nearby living tanks of the opposing team", (t) => {
  const { room, towers } = setup(t);
  const tower = towers("red")[0];
  const place = (id: string, team: string, dx: number) => {
    const tank = Object.assign(new Tank(), { id, team, x: tower.x + dx, y: tower.y, state: "alive" });
    room.state.tanks.set(id, tank);
    return tank;
  };
  const scorer = place("scorer", "blue", 100);
  const far = place("far", "blue", 900);
  const victimSide = place("victim-side", "red", 100);
  room["applyDamage"](tower, tower.hp);
  assert.equal(scorer.xp, KILL_XP_TOWER);
  assert.equal(far.xp, 0);
  assert.equal(victimSide.xp, 0);
});
