import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Base, Minion, Tank, Tower } from "shared";
import { lobbyRegistry } from "../lobbies/LobbyRegistry.js";
import { GameRoom } from "./GameRoom.js";

function setup(t: TestContext) {
  const lobby = lobbyRegistry.create("Healer aura test");
  const room = new GameRoom();
  room.autoDispose = false;
  room.setPatchRate(null);
  room.setMetadata = async () => {};
  room.onCreate({ lobbyId: lobby.id });
  room.setSimulationInterval();
  room.clock.stop();
  room.state.bases.clear();
  const healer = Object.assign(new Tank(), {
    id: "healer", team: "blue", role: "healer", x: 1000, y: 900, hp: 40
  });
  Object.assign(healer.abilities.get("healer-aura")!, { level: 1, activeUntil: 2000 });
  room.state.tanks.set(healer.id, healer);
  t.after(() => {
    room.onDispose();
    room.clock.clear();
    lobbyRegistry.leave(lobby.id);
  });
  return { room, healer };
}

test("started room update passively heals living tanks but not dead tanks or minions", (t) => {
  const { room, healer } = setup(t);
  room.state.phase = "started";
  healer.abilities.get("healer-aura")!.activeUntil = 0;
  const livingTank = Object.assign(new Tank(), {
    id: "tick-living", team: "red", state: "alive", hp: 50, maxHp: 100
  });
  const deadTank = Object.assign(new Tank(), {
    id: "tick-dead", team: "red", state: "dead", hp: 0, maxHp: 100, respawnAt: Infinity
  });
  const minion = Object.assign(new Minion(), {
    id: "tick-minion", team: "red", hp: 10, maxHp: 50, waypointX: 1000, waypointY: 900
  });
  room.state.tanks.set(livingTank.id, livingTank);
  room.state.tanks.set(deadTank.id, deadTank);
  room.state.minions.set(minion.id, minion);

  room.update(1000);

  assert.equal(livingTank.hp, 51);
  assert.equal(deadTank.hp, 0);
  assert.equal(deadTank.state, "dead");
  assert.equal(minion.hp, 10);
});

test("passive healing heals living tanks on both teams but excludes dead tanks and minions", (t) => {
  const { room } = setup(t);
  const blue = Object.assign(new Tank(), { id: "blue-passive", team: "blue", state: "alive", hp: 50, maxHp: 100 });
  const red = Object.assign(new Tank(), { id: "red-passive", team: "red", state: "alive", hp: 80, maxHp: 145 });
  const full = Object.assign(new Tank(), { id: "full-passive", team: "blue", state: "alive", hp: 100, maxHp: 100 });
  const dead = Object.assign(new Tank(), { id: "dead-passive", team: "blue", state: "dead", hp: 0, maxHp: 100 });
  const minion = Object.assign(new Minion(), { id: "passive-minion", team: "blue", hp: 10, maxHp: 50 });
  room.state.tanks.set(blue.id, blue);
  room.state.tanks.set(red.id, red);
  room.state.tanks.set(full.id, full);
  room.state.tanks.set(dead.id, dead);
  room.state.minions.set(minion.id, minion);

  room["resolvePassiveTankHealing"](1);

  assert.equal(blue.hp, 51);
  assert.equal(red.hp, 81.45);
  assert.equal(full.hp, 100);
  assert.equal(dead.hp, 0);
  assert.equal(minion.hp, 10);

  room["resolvePassiveTankHealing"](100);
  assert.equal(blue.hp, 100);
  assert.equal(red.hp, 145);
});

test("active aura heals living allied minions at the same rate as tanks, up to max HP", (t) => {
  const { room, healer } = setup(t);
  const tank = Object.assign(new Tank(), { id: "ally", team: "blue", x: 1072, y: 996, hp: 10 });
  const minion = Object.assign(new Minion(), { id: "minion", team: "blue", x: 1072, y: 996, hp: 10 });
  const nearMax = Object.assign(new Minion(), { id: "capped", team: "blue", x: 1000, y: 900, hp: 49, maxHp: 50 });
  room.state.tanks.set(tank.id, tank);
  room.state.minions.set(minion.id, minion);
  room.state.minions.set(nearMax.id, nearMax);
  room["resolveHealerAuras"](0.5, 1000);
  assert.equal(healer.hp, 44);
  assert.equal(tank.hp, 14);
  assert.equal(minion.hp, 14);
  assert.equal(nearMax.hp, 50);
  healer.abilities.get("healer-aura")!.level = 10;
  room["resolveHealerAuras"](1, 1000);
  assert.equal(minion.hp, 29.2);
  assert.equal(tank.hp, 29.2);
});

test("aura excludes enemy, dead, out-of-range minions and structures and stops on expiry or caster death", (t) => {
  const { room, healer } = setup(t);
  const valid = Object.assign(new Minion(), { id: "valid", team: "blue", x: 1100, y: 900, hp: 10 });
  const enemy = Object.assign(new Minion(), { id: "enemy", team: "red", x: 1100, y: 900, hp: 10 });
  const dead = Object.assign(new Minion(), { id: "dead", team: "blue", x: 1100, y: 900, hp: 0 });
  const distant = Object.assign(new Minion(), { id: "distant", team: "blue", x: 1120.01, y: 900, hp: 10 });
  for (const minion of [valid, enemy, dead, distant]) room.state.minions.set(minion.id, minion);
  const tower = Object.assign(new Tower(), { id: "tower", team: "blue", x: 1000, y: 900, hp: 10 });
  const base = Object.assign(new Base(), { id: "base", team: "blue", x: 1000, y: 900, hp: 10 });
  room.state.towers.set(tower.id, tower);
  room.state.bases.set(base.id, base);
  room["resolveHealerAuras"](1, 1000);
  assert.deepEqual([valid.hp, enemy.hp, dead.hp, distant.hp, tower.hp, base.hp], [18, 10, 0, 10, 10, 10]);
  room["resolveHealerAuras"](1, 2000);
  assert.equal(valid.hp, 18);
  healer.state = "dead";
  room["resolveHealerAuras"](1, 1000);
  assert.equal(valid.hp, 18);
});
