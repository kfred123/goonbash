/** Base damage reduction granted by each living friendly tower. */
export const BASE_PROTECTION_PER_TOWER = 0.1;
export const MAX_BASE_PROTECTION = 0.8;
/** Minion HP/damage bonus per destroyed enemy tower, capped at MAX_MINION_LEVEL levels. */
export const MINION_BONUS_PER_LEVEL = 0.1;
export const MAX_MINION_LEVEL = 3;

export function baseProtectionForTowers(livingTowers: number): number {
  return Math.min(MAX_BASE_PROTECTION, Math.max(0, livingTowers) * BASE_PROTECTION_PER_TOWER);
}

export function minionLevelForDestroyedTowers(destroyedEnemyTowers: number): number {
  return Math.min(MAX_MINION_LEVEL, Math.max(0, Math.floor(destroyedEnemyTowers)));
}

export function minionLevelMultiplier(level: number): number {
  return 1 + MINION_BONUS_PER_LEVEL * level;
}
