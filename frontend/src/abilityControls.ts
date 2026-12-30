import type { AbilityId, Role } from "shared";
import { ROLE_ABILITY_IDS, barricadePointRejection, mortarPointRejection, getAbilityDefinition } from "shared";

export type WeaponSelection = "rocket" | "mortar" | "barricade" | "shock" | "rescue" | null;
export const ABILITY_KEYS = ["SPACE", "E", "R"] as const;

export const ABILITY_SELECTIONS = {
  "damagedealer-homing-rocket": "rocket",
  "damagedealer-mortar": "mortar",
  "tank-barricade": "barricade",
  "scout-shockshot": "shock",
  "healer-rescue-impulse": "rescue"
} satisfies Partial<Record<AbilityId, Exclude<WeaponSelection, null>>>;

export function isTargetedAbility(id: AbilityId): id is keyof typeof ABILITY_SELECTIONS {
  return id in ABILITY_SELECTIONS;
}

export function nextWeaponSelection(current: WeaponSelection, requested: Exclude<WeaponSelection, null>): WeaponSelection {
  return current === requested ? null : requested;
}

export function getRoleAbilityAtIndex(role: string, index: number): AbilityId | null {
  if (!(role in ROLE_ABILITY_IDS)) return null;
  return ROLE_ABILITY_IDS[role as Role][index] ?? null;
}

export interface RocketClickTarget {
  id?: string;
  team: string;
  x: number;
  y: number;
  hp?: number;
  state?: string;
  kind?: "tank" | "minion" | "base" | "tower" | "barricade";
}

export interface AbilityHudProgress {
  level: number;
  cooldownEndsAt: number;
  cooldownMax: number;
  activeUntil: number;
}

export type AbilityHudStatus =
  | { state: "locked"; remainingMs: 0; cooldownFraction: 0 }
  | { state: "active"; remainingMs: number; cooldownFraction: number }
  | { state: "cooldown"; remainingMs: number; cooldownFraction: number }
  | { state: "ready"; remainingMs: 0; cooldownFraction: 0 };

export function getAbilityHudStatus(ability: AbilityHudProgress, now: number): AbilityHudStatus {
  if (ability.level <= 0) return { state: "locked", remainingMs: 0, cooldownFraction: 0 };
  const remainingMs = Math.max(0, ability.cooldownEndsAt - now);
  const cooldownFraction = ability.cooldownMax > 0 ? Math.min(1, remainingMs / ability.cooldownMax) : 0;
  if (now < ability.activeUntil) return { state: "active", remainingMs, cooldownFraction };
  if (remainingMs > 0) return { state: "cooldown", remainingMs, cooldownFraction };
  return { state: "ready", remainingMs: 0, cooldownFraction: 0 };
}

export function isRocketTargetClickValid(
  shooter: { team: string; x: number; y: number },
  target: RocketClickTarget | null,
  range: number
): boolean {
  return target !== null &&
    target.team !== shooter.team &&
    (target.hp === undefined || target.hp > 0) &&
    target.state !== "dead" &&
    Math.hypot(target.x - shooter.x, target.y - shooter.y) <= range;
}

export type ArenaClickAction =
  | { type: "rocket"; targetId: string }
  | { type: "shock"; targetId: string }
  | { type: "rescue"; targetId: string }
  | { type: "mortar"; x: number; y: number }
  | { type: "barricade"; x: number; y: number }
  | { type: "attack"; targetId: string; x: number; y: number }
  | { type: "move"; x: number; y: number }
  | { type: "ignore" };

export function resolveArenaClick(
  selection: WeaponSelection | boolean,
  shooter: { team: string; x: number; y: number },
  target: RocketClickTarget | null,
  worldPoint: { x: number; y: number },
  rocketRange: number,
  shockRange = 650
): ArenaClickAction {
  if (selection === "rescue") {
    return target?.id && (target.kind === "tank" || target.kind === "minion") && target.team === shooter.team
      && target.hp !== undefined && target.hp > 0 && target.state !== "dead"
      && Math.hypot(target.x - shooter.x, target.y - shooter.y) <= getAbilityDefinition("healer-rescue-impulse").config.range!
      ? { type: "rescue", targetId: target.id }
      : { type: "ignore" };
  }
  if (selection === "mortar") {
    return mortarPointRejection(shooter, worldPoint.x, worldPoint.y, getAbilityDefinition("damagedealer-mortar").config.range!) === null
      ? { type: "mortar", x: worldPoint.x, y: worldPoint.y }
      : { type: "ignore" };
  }
  if (selection === "barricade") {
    const config = getAbilityDefinition("tank-barricade").config;
    return barricadePointRejection(shooter, worldPoint.x, worldPoint.y, config.placementRange!) === null
      ? { type: "barricade", x: worldPoint.x, y: worldPoint.y }
      : { type: "ignore" };
  }
  if (selection === "shock") {
    return target?.id && isRocketTargetClickValid(shooter, target, shockRange)
      ? { type: "shock", targetId: target.id }
      : { type: "ignore" };
  }
  if (selection === "rocket" || selection === true) {
    return target?.id && isRocketTargetClickValid(shooter, target, rocketRange)
      ? { type: "rocket", targetId: target.id }
      : { type: "ignore" };
  }
  if (target) {
    return target.team === shooter.team
      ? { type: "ignore" }
      : target.id
        ? { type: "attack", targetId: target.id, x: target.x, y: target.y }
        : { type: "ignore" };
  }
  return { type: "move", x: worldPoint.x, y: worldPoint.y };
}

export function shouldCancelRocketTargetSelection(pointerButton: number, key?: string): boolean {
  return pointerButton === 2 || key === "Escape";
}

export function shouldHandleAbilityKeydown(event: Pick<KeyboardEvent, "repeat">): boolean {
  return !event.repeat;
}
