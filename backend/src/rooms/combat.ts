import { Base, getBaseCannonAimAngle, getBaseCannonMuzzlePosition, Projectile, Tower, TOWER_CANNON_MUZZLE_DISTANCE } from "shared";

export interface CombatCandidate {
  id: string;
  x: number;
  y: number;
  team: string;
}

export interface Point {
  x: number;
  y: number;
}

/** Advances a projectile toward its target using the target's current position. */
export function stepProjectileTowardTarget(
  projectile: Point,
  target: Point,
  speed: number,
  elapsedSeconds: number
): Point {
  const dx = target.x - projectile.x;
  const dy = target.y - projectile.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { ...projectile };
  const step = Math.min(distance, speed * elapsedSeconds);
  return {
    x: projectile.x + (dx / distance) * step,
    y: projectile.y + (dy / distance) * step
  };
}

export type HomingProjectileStep =
  | { status: "target-lost" }
  | { status: "flying" | "impact"; position: Point };

/** Advances a homing projectile toward its designated target, or reports target loss. */
export function stepHomingProjectile(
  projectile: Point,
  target: Point | undefined,
  speed: number,
  elapsedSeconds: number,
  hitRadius: number
): HomingProjectileStep {
  if (!target) return { status: "target-lost" };
  const position = stepProjectileTowardTarget(projectile, target, speed, elapsedSeconds);
  return {
    status: hasProjectileReachedTarget(position.x, position.y, target.x, target.y, hitRadius) ? "impact" : "flying",
    position
  };
}

export interface ShootingUnit extends CombatCandidate {
  targetId: string;
  fireRange: number;
  fireCooldown: number;
  fireCooldownMax: number;
  fireDamage: number;
}

export interface ShootableTarget {
  id: string;
}

export function createShotProjectile(shooter: ShootingUnit, target: CombatCandidate, id: string): Projectile {
  const projectile = new Projectile();
  projectile.id = id;
  projectile.team = shooter.team;
  projectile.ownerId = shooter.id;
  projectile.targetId = target.id;
  let origin = shooter instanceof Base ? getBaseCannonMuzzlePosition(shooter, target) : shooter;
  projectile.x = origin.x;
  projectile.y = origin.y;
  projectile.damage = shooter.fireDamage;
  if (shooter instanceof Base) {
    shooter.shotAngle = getBaseCannonAimAngle(shooter, target);
    shooter.shotCount += 1;
  } else if (shooter instanceof Tower) {
    shooter.shotAngle = Math.atan2(target.y - shooter.y, target.x - shooter.x);
    shooter.shotCount += 1;
    origin = {
      x: shooter.x + Math.cos(shooter.shotAngle) * TOWER_CANNON_MUZZLE_DISTANCE,
      y: shooter.y + Math.sin(shooter.shotAngle) * TOWER_CANNON_MUZZLE_DISTANCE
    };
    projectile.x = origin.x;
    projectile.y = origin.y;
  }
  return projectile;
}

/** Keeps destroyed towers out of targeting without removing them from the caller's collection. */
export function getLivingTowers<T extends { hp: number }>(towers: Iterable<T>): T[] {
  return [...towers].filter((tower) => !hasDied(tower.hp));
}

/** Acquires a target and fires when ready; returns the target only when a shot is fired. */
export function tickShooter<T extends ShootingUnit, U extends CombatCandidate>(
  unit: T,
  candidates: Iterable<U>,
  deltaTime: number,
  fire: (shooter: T, target: U) => void
): U | null {
  const target = findNearestEnemyInRange(unit, candidates, unit.fireRange);
  unit.targetId = target?.id ?? "";
  if (unit.fireCooldown > 0) unit.fireCooldown = Math.max(0, unit.fireCooldown - deltaTime);
  if (!target || unit.fireCooldown > 0) return null;
  fire(unit, target);
  unit.fireCooldown = unit.fireCooldownMax;
  return target;
}

/**
 * Finds the closest candidate belonging to an enemy team within range.
 * Friendly-team candidates are always excluded from consideration, so they
 * can never be selected as a target and never "block" a closer enemy from
 * being picked.
 */
export function findNearestEnemyInRange<T extends CombatCandidate>(
  shooter: { x: number; y: number; team: string },
  candidates: Iterable<T>,
  range: number
): T | null {
  let nearest: T | null = null;
  let nearestDistSq = range * range;
  for (const candidate of candidates) {
    if (candidate.team === shooter.team) continue;
    const dx = candidate.x - shooter.x;
    const dy = candidate.y - shooter.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= nearestDistSq) {
      nearest = candidate;
      nearestDistSq = distSq;
    }
  }
  return nearest;
}

/** Whether a projectile has traveled close enough to its target to register a hit. */
export function hasProjectileReachedTarget(
  projectileX: number,
  projectileY: number,
  targetX: number,
  targetY: number,
  hitRadius: number
): boolean {
  const dx = targetX - projectileX;
  const dy = targetY - projectileY;
  return dx * dx + dy * dy <= hitRadius * hitRadius;
}

/** Whether an entity's HP has been depleted and it should be treated as destroyed/dead. */
export function hasDied(hp: number): boolean {
  return hp <= 0;
}

/** Applies damage to HP, clamped so it never drops below zero. */
export function applyDamage(hp: number, damage: number): number {
  return Math.max(0, hp - damage);
}

export interface RespawnedTankState {
  hp: number;
  x: number;
  y: number;
  state: "alive";
  respawnAt: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Minimum/maximum distance (in px) a near-base position may be offset from the base's exact coordinates. */
const NEAR_BASE_MIN_RADIUS = 80;
const NEAR_BASE_MAX_RADIUS = 140;

/**
 * Computes a randomized point near a base - far enough to sit outside the base
 * structure itself, but close enough to clearly belong to it - clamped to the
 * playable world bounds.
 */
export function nearBasePosition(baseX: number, baseY: number, bounds: WorldBounds): Point {
  const radius = NEAR_BASE_MIN_RADIUS + Math.random() * (NEAR_BASE_MAX_RADIUS - NEAR_BASE_MIN_RADIUS);
  const angle = Math.random() * Math.PI * 2;
  const point = { x: baseX + Math.cos(angle) * radius, y: baseY + Math.sin(angle) * radius };
  return clampToBounds(point, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY);
}

export function respawnDelayMs(level: number): number {
  return 5_000 + Math.max(0, Math.floor(level) - 1) * 2_000;
}

/** Restores a tank at the position selected when it died. */
export function respawnTank(maxHp: number, x: number, y: number): RespawnedTankState {
  return { hp: maxHp, x, y, state: "alive", respawnAt: 0 };
}

/** Whether a dead tank's respawn delay has elapsed and it should reappear. */
export function isReadyToRespawn(tank: { state: string; respawnAt: number }, now: number): boolean {
  return tank.state === "dead" && now >= tank.respawnAt;
}

/** Clamps a point's coordinates to stay within the given rectangular world bounds. */
export function clampToBounds(
  point: Point,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): Point {
  return {
    x: Math.max(minX, Math.min(maxX, point.x)),
    y: Math.max(minY, Math.min(maxY, point.y))
  };
}

/** Whether a point is within a given range of another point (inclusive). */
export function isWithinRange(a: Point, b: Point, range: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy <= range * range;
}

/**
 * Moves a point one step toward a destination at the given speed (units per tick).
 * Snaps to the destination and reports arrival once within `arrivalEpsilon`, or once
 * this step's speed is enough to cover the remaining distance, so a unit stops
 * exactly on its target instead of oscillating around it.
 */
export function stepToward(
  current: Point,
  destination: Point,
  speed: number,
  arrivalEpsilon: number = 2
): { x: number; y: number; arrived: boolean } {
  const dx = destination.x - current.x;
  const dy = destination.y - current.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= arrivalEpsilon || distance <= speed) {
    return { x: destination.x, y: destination.y, arrived: true };
  }
  const step = Math.min(distance, speed);
  return {
    x: current.x + (dx / distance) * step,
    y: current.y + (dy / distance) * step,
    arrived: false
  };
}
