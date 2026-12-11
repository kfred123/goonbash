import assert from "node:assert/strict";
import { test } from "node:test";
import {
  distributeKillXp,
  findEligibleTanksForKillXp,
  applyTankProgressionStats,
  purchaseAbilityUpgrade,
  ProgressionTank
} from "./progressionService.js";
import {
  KILL_XP_MINION,
  KILL_XP_PLAYER,
  KILL_XP_TOWER,
  KILL_XP_RADIUS,
  HP_PER_LEVEL,
  DAMAGE_PER_LEVEL,
  ROLE_STATS,
  MAX_ABILITY_LEVEL,
  ABILITY_IDS
} from "shared";
import type { AbilityId } from "shared";
import { AbilityProgress } from "./progressionService.js";

function createMockTank(partial: Partial<ProgressionTank> = {}): ProgressionTank {
  return {
    id: "tank-1",
    team: "blue",
    role: "tank",
    state: "alive",
    x: 0,
    y: 0,
    level: 1,
    xp: 0,
    skillPoints: 0,
    abilities: new Map(ABILITY_IDS.map((id) => [id, {
      level: 0,
      cooldownEndsAt: 0,
      cooldownMax: 0,
      activeUntil: 0
    }] as [AbilityId, AbilityProgress])),
    hp: ROLE_STATS.tank.maxHp,
    maxHp: ROLE_STATS.tank.maxHp,
    fireDamage: ROLE_STATS.tank.fireDamage,
    ...partial
  };
}

test("findEligibleTanksForKillXp selects only living scoring-team tanks within radius", () => {
  const victimPos = { x: 100, y: 100 };
  const nearAlive = createMockTank({ id: "near-alive", x: 200, y: 100 }); // dist = 100
  const boundaryAlive = createMockTank({ id: "boundary", x: 100 + KILL_XP_RADIUS, y: 100 }); // dist = 500
  const outsideAlive = createMockTank({ id: "outside", x: 100 + KILL_XP_RADIUS + 1, y: 100 }); // dist = 501
  const nearDead = createMockTank({ id: "near-dead", x: 150, y: 100, state: "dead" });
  const victimTeam = createMockTank({ id: "victim-team", x: 150, y: 100, team: "red" });

  const eligible = findEligibleTanksForKillXp(
    victimPos, "red", [nearAlive, boundaryAlive, outsideAlive, nearDead, victimTeam]
  );
  assert.deepEqual(eligible.map((t) => t.id), ["near-alive", "boundary"]);
});

test("distributeKillXp awards minion (10), player (50) and tower (50) XP to the scoring team only", () => {
  const victimPos = { x: 0, y: 0 };
  const scorer = createMockTank({ id: "scorer", x: 50, y: 0, level: 5, xp: 0 });
  const victimSide = createMockTank({ id: "victim-side", team: "red", x: 80, y: 0, level: 1, xp: 0 });

  distributeKillXp(victimPos, "red", "minion", [scorer, victimSide]);
  assert.equal(scorer.xp, KILL_XP_MINION);
  assert.equal(victimSide.xp, 0);

  distributeKillXp(victimPos, "red", "player", [scorer, victimSide]);
  assert.equal(scorer.xp, KILL_XP_MINION + KILL_XP_PLAYER);
  assert.equal(victimSide.xp, 0);

  distributeKillXp(victimPos, "red", "tower", [scorer, victimSide]);
  assert.equal(scorer.xp, KILL_XP_MINION + KILL_XP_PLAYER + KILL_XP_TOWER);
  assert.equal(victimSide.xp, 0);
});

test("distributeKillXp triggers level-up, gives skill points, and updates stats immediately", () => {
  const victimPos = { x: 0, y: 0 };
  const tank = createMockTank({ level: 1, xp: 80, skillPoints: 0 });

  // Player kill (+50 XP): 80 + 50 = 130 -> advances to level 2 with 30 XP, 1 skill point
  distributeKillXp(victimPos, "red", "player", [tank]);
  assert.equal(tank.level, 2);
  assert.equal(tank.xp, 30);
  assert.equal(tank.skillPoints, 1);
  assert.equal(tank.maxHp, ROLE_STATS.tank.maxHp + HP_PER_LEVEL);
  assert.equal(tank.fireDamage, ROLE_STATS.tank.fireDamage + DAMAGE_PER_LEVEL);
});

test("applyTankProgressionStats is non-compounding and derives from base role stats", () => {
  const tank = createMockTank({ role: "healer", level: 3 });
  applyTankProgressionStats(tank);
  assert.equal(tank.maxHp, ROLE_STATS.healer.maxHp + 2 * HP_PER_LEVEL);
  assert.equal(tank.fireDamage, ROLE_STATS.healer.fireDamage + 2 * DAMAGE_PER_LEVEL);

  // Calling multiple times does not compound
  applyTankProgressionStats(tank);
  applyTankProgressionStats(tank);
  assert.equal(tank.maxHp, ROLE_STATS.healer.maxHp + 2 * HP_PER_LEVEL);
  assert.equal(tank.fireDamage, ROLE_STATS.healer.fireDamage + 2 * DAMAGE_PER_LEVEL);
});

test("purchaseAbilityUpgrade learns or upgrades an available ability independently", () => {
  const tank = createMockTank({ skillPoints: 2 });

  const learned = purchaseAbilityUpgrade(tank, "tank-shield");
  assert.equal(learned, true);
  assert.equal(tank.abilities.get("tank-shield")?.level, 1);
  assert.equal(tank.skillPoints, 1);

  const upgraded = purchaseAbilityUpgrade(tank, "tank-shield");
  assert.equal(upgraded, true);
  assert.equal(tank.abilities.get("tank-shield")?.level, 2);
  assert.equal(tank.skillPoints, 0);

  const rejected = purchaseAbilityUpgrade(tank, "tank-shield");
  assert.equal(rejected, false);
  assert.equal(tank.abilities.get("tank-shield")?.level, 2);
  assert.equal(tank.skillPoints, 0);
  assert.equal(tank.abilities.get("tank-barricade")?.level, 0);
});

test("Scout purchases are role restricted and each ability upgrades independently", () => {
  const scout = createMockTank({ role: "scout", skillPoints: 3 });
  assert.equal(purchaseAbilityUpgrade(scout, "scout-weitsicht"), true);
  assert.equal(purchaseAbilityUpgrade(scout, "scout-offroad"), true);
  assert.equal(purchaseAbilityUpgrade(scout, "scout-shockshot"), true);
  assert.equal(scout.skillPoints, 0);
  assert.deepEqual(
    ["scout-weitsicht", "scout-offroad", "scout-shockshot"].map((id) => scout.abilities.get(id)?.level),
    [1, 1, 1]
  );
  assert.equal(purchaseAbilityUpgrade(createMockTank({ skillPoints: 1 }), "scout-weitsicht"), false);
});

test("Rescue Impulse purchases are Healer-only and do not change other abilities", () => {
  const healer = createMockTank({ role: "healer", skillPoints: 2 });
  assert.equal(purchaseAbilityUpgrade(healer, "healer-rescue-impulse"), true);
  assert.equal(healer.abilities.get("healer-rescue-impulse")!.level, 1);
  assert.equal(purchaseAbilityUpgrade(healer, "healer-rescue-impulse"), true);
  assert.equal(healer.abilities.get("healer-rescue-impulse")!.level, 2);
  assert.equal(healer.skillPoints, 0);
  assert.equal(purchaseAbilityUpgrade(healer, "healer-rescue-impulse"), false);
  assert.equal(healer.abilities.get("healer-aura")!.level, 0);
  assert.equal(healer.abilities.get("healer-speed")!.level, 0);
  healer.skillPoints = 1;
  healer.abilities.get("healer-rescue-impulse")!.level = MAX_ABILITY_LEVEL;
  assert.equal(purchaseAbilityUpgrade(healer, "healer-rescue-impulse"), false);
  assert.equal(healer.skillPoints, 1);
  for (const role of ["tank", "damagedealer", "scout"]) {
    const other = createMockTank({ role, skillPoints: 1 });
    assert.equal(purchaseAbilityUpgrade(other, "healer-rescue-impulse"), false);
    assert.equal(other.skillPoints, 1);
    assert.equal(other.abilities.get("healer-rescue-impulse")!.level, 0);
  }
});

test("purchaseAbilityUpgrade rejects upgrade if already at max level 10", () => {
  const tank = createMockTank({ skillPoints: 5 });
  tank.abilities.get("tank-shield")!.level = MAX_ABILITY_LEVEL;
  const rejected = purchaseAbilityUpgrade(tank, "tank-shield");
  assert.equal(rejected, false);
  assert.equal(tank.abilities.get("tank-shield")?.level, MAX_ABILITY_LEVEL);
  assert.equal(tank.skillPoints, 5); // skill points preserved
});

test("purchaseAbilityUpgrade rejects invalid or unavailable ability IDs without spending points", () => {
  const tank = createMockTank({ skillPoints: 2 });
  assert.equal(purchaseAbilityUpgrade(tank, "healer-speed"), false);
  assert.equal(purchaseAbilityUpgrade(tank, "not-an-ability"), false);
  assert.equal(tank.skillPoints, 2);
  assert.equal(tank.abilities.get("tank-shield")?.level, 0);
});
