import { ARENA_LANES, laneEntryPoint, PLAYER_COLLISION_RADIUS } from "shared";
import type { AbilityActivationRequest, AbilityId } from "shared";
import { chooseBotAbility, chooseBotUpgrade } from "./botAbilities.js";
import { isMobileUnit, type BotEntity, type BotObservation } from "./botObservation.js";
import { isWithinRange, type Point } from "./combat.js";

export interface BotDecision {
  command: { targetId: string } | Point;
  upgrade?: AbilityId;
  ability?: AbilityActivationRequest;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const COVER_GAP = 3 * PLAYER_COLLISION_RADIUS;
const PATH_CLEARANCE = 12;
const LANE_REJOIN_DISTANCE = 2 * PLAYER_COLLISION_RADIUS;

function botObstacleRadius(entity: BotEntity): number {
  if (entity.radius) return entity.radius;
  if (entity.kind === "base") return 48;
  if (entity.kind === "minion") return 11;
  return PLAYER_COLLISION_RADIUS;
}

function distanceToSegment(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x, dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0
    : Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared));
  return distance(point, { x: from.x + t * dx, y: from.y + t * dy });
}

function segmentClearsAllies(from: Point, to: Point, self: BotObservation["self"], allies: BotEntity[]): boolean {
  for (const ally of allies) {
    if (ally.id === self.id) continue;
    const clearance = self.radius + botObstacleRadius(ally) + PATH_CLEARANCE;
    const startDistance = distance(from, ally);
    const endDistance = distance(to, ally);
    const minimumDistance = distanceToSegment(ally, from, to);
    if (endDistance < clearance || (startDistance < clearance
      ? minimumDistance < Math.min(startDistance, endDistance) - 1e-6
      : minimumDistance < clearance)) return false;
  }
  return true;
}

function routeAroundAlly(self: BotObservation["self"], goal: Point, allies: BotEntity[]): Point {
  const dx = goal.x - self.x, dy = goal.y - self.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return goal;
  const ux = dx / length, uy = dy / length;
  const px = -uy, py = ux;
  const blockers = allies.map(entity => {
    const along = (entity.x - self.x) * ux + (entity.y - self.y) * uy;
    const lateral = (entity.x - self.x) * px + (entity.y - self.y) * py;
    const clearance = self.radius + botObstacleRadius(entity) + PATH_CLEARANCE;
    return { entity, along, lateral, clearance };
  }).filter(({ along, lateral, clearance }) => along > 0 && along <= length
    && Math.abs(lateral) < clearance)
    .sort((a, b) => a.along - b.along || a.entity.id.localeCompare(b.entity.id));

  for (const { entity, lateral, clearance } of blockers) {
    const preferredSide = Math.abs(lateral) > 1 ? -Math.sign(lateral) : self.team === "blue" ? -1 : 1;
    for (const side of [preferredSide, -preferredSide]) {
      const currentOffset = (self.x - entity.x) * px + (self.y - entity.y) * py;
      const targetOffset = side * (Math.max(Math.abs(currentOffset), clearance) + 24);
      const diversion = {
        x: self.x + px * (targetOffset - currentOffset),
        y: self.y + py * (targetOffset - currentOffset)
      };
      if (segmentClearsAllies(self, diversion, self, allies)) return diversion;
    }
  }
  return goal;
}

function laneObjective(self: BotObservation["self"], allies: BotEntity[], laneIndex?: number): Point {
  const base = allies.find(ally => ally.kind === "base");
  let nearestDistance = Infinity;
  let goal: Point = self;
  let nearestPath: Point[] | undefined;
  const lanes = laneIndex !== undefined && ARENA_LANES[laneIndex] ? [ARENA_LANES[laneIndex]] : ARENA_LANES;
  for (const lane of lanes) {
    const path = self.team === "blue" ? lane : [...lane].reverse();
    for (let index = 1; index < path.length; index += 1) {
      const from = path[index - 1], to = path[index];
      const dx = to.x - from.x, dy = to.y - from.y;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared === 0) continue;
      const t = Math.max(0, Math.min(1, ((self.x - from.x) * dx + (self.y - from.y) * dy) / lengthSquared));
      const projection = { x: from.x + t * dx, y: from.y + t * dy };
      const separation = distance(self, projection);
      if (separation >= nearestDistance) continue;
      nearestDistance = separation;
      nearestPath = path;
      const waypointOccupied = allies.some(ally => ally.id !== self.id && distance(ally, to)
        < self.radius + botObstacleRadius(ally) + PATH_CLEARANCE);
      goal = separation > LANE_REJOIN_DISTANCE && !(index === 1 && t === 0)
        && segmentClearsAllies(self, projection, self, allies) && segmentClearsAllies(projection, to, self, allies) ? projection
        : t >= 1 - 1e-6 && index + 1 < path.length ? path[index + 1]
          : waypointOccupied && index + 1 < path.length ? path[index + 1] : to;
    }
  }
  if (base && nearestPath && !segmentClearsAllies(self, goal, self, [base])) {
    return orbitBase(self, base, laneEntryPoint(nearestPath, base, self.radius + botObstacleRadius(base) + PATH_CLEARANCE));
  }
  return goal;
}

/**
 * Steps around the allied base toward the point where the lane's road leaves it.
 * Each step spans at most 45° on a radius whose chords stay clear of the base.
 */
function orbitBase(self: BotObservation["self"], base: BotEntity, laneEntry: Point): Point {
  const clearance = self.radius + botObstacleRadius(base) + PATH_CLEARANCE;
  const radius = clearance / Math.cos(Math.PI / 8) + 2;
  const exitAngle = Math.atan2(laneEntry.y - base.y, laneEntry.x - base.x);
  const currentAngle = Math.atan2(self.y - base.y, self.x - base.x);
  let delta = exitAngle - currentAngle;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta <= -Math.PI) delta += 2 * Math.PI;
  const angle = currentAngle + Math.max(-Math.PI / 4, Math.min(Math.PI / 4, delta));
  return { x: base.x + Math.cos(angle) * radius, y: base.y + Math.sin(angle) * radius };
}

function structureThreat(enemies: BotEntity[], allies: BotEntity[]): BotEntity | undefined {
  const threats = allies.filter(ally => ally.kind === "base" || ally.kind === "tower")
    .flatMap(structure => enemies.filter(isMobileUnit)
      .filter(enemy => distance(structure, enemy) <= structure.fireRange + enemy.fireRange + (structure.radius ?? 0))
      .map(enemy => ({ enemy, base: structure.kind === "base", separation: distance(structure, enemy) })));
  threats.sort((a, b) => Number(b.base) - Number(a.base)
    || a.separation - b.separation || a.enemy.id.localeCompare(b.enemy.id));
  return threats[0]?.enemy;
}

function defensivePosition({ self, enemies, allies }: BotObservation, structureThreat?: BotEntity): Point | undefined {
  if (self.difficulty === "easy") return;
  const wounded = self.hp <= self.maxHp * (self.difficulty === "hard" ? 0.65 : 0.5);
  if (!wounded && self.role === "tank") return;

  // A distant objective seen by a teammate is not necessarily a threat to this bot.
  let threat: BotEntity | undefined = wounded ? undefined : structureThreat;
  let clearance = 2 * COVER_GAP;
  if (!threat) {
    for (const enemy of enemies) {
      const gap = distance(self, enemy) - enemy.fireRange;
      if (enemy.fireRange > 0 && (gap < clearance || (gap === clearance && (!threat || enemy.id < threat.id)))) {
        threat = enemy;
        clearance = gap;
      }
    }
  }
  if (!threat) return;
  const dx = self.x - threat.x, dy = self.y - threat.y;
  const separation = Math.hypot(dx, dy);
  let cover: Point | undefined;
  let bestTravel = Infinity;
  for (const ally of allies) {
    if (ally.id === self.id || !isMobileUnit(ally) || ally.hp <= ally.maxHp / 2
      || !isWithinRange(self, ally, self.fireRange * 1.5)) continue;
    const ax = ally.x - threat.x, ay = ally.y - threat.y;
    const length = Math.hypot(ax, ay);
    if (length === 0 || ax * dx + ay * dy < 0) continue; // Don't cross the threat to find cover.
    const ux = ax / length, uy = ay / length;
    // Approach one shoulder, not straight through an allied tank's collision body.
    const side = ux * dy - uy * dx >= 0 ? 1 : -1;
    const point = {
      x: ally.x + ux * COVER_GAP - uy * side * PLAYER_COLLISION_RADIUS * 2,
      y: ally.y + uy * COVER_GAP + ux * side * PLAYER_COLLISION_RADIUS * 2
    };
    const standoff = distance(point, threat);
    if (wounded ? standoff < Math.min(separation, threat.fireRange) : standoff > self.fireRange) continue;
    const travel = distance(self, point);
    if (travel < bestTravel) {
      cover = point;
      bestTravel = travel;
    }
  }
  if (cover || !wounded) return cover;

  const safeRange = threat.fireRange + COVER_GAP;
  // Hold inside the wider alert band instead of alternating between retreat and chase every tick.
  if (separation >= safeRange) return { x: self.x, y: self.y };
  const awayX = separation ? dx / separation : (self.team === "blue" ? -1 : 1);
  const awayY = separation ? dy / separation : 0;
  return { x: threat.x + awayX * safeRange, y: threat.y + awayY * safeRange };
}

/** `laneIndex` is the lane the bot committed to; without it the bot follows the nearest lane. */
export function decideBot(observation: BotObservation, now: number, laneIndex?: number): BotDecision {
  const { self, enemies, allies } = observation;
  const priority = (entity: BotEntity) => {
    if (self.difficulty === "easy") return 0;
    if (self.difficulty === "medium") return entity.kind === "base" || entity.kind === "tower" ? -100 : 0;
    const nearbyAllies = allies.filter(ally => distance(ally, entity) < 250).length;
    return (entity.kind === "tank" ? -80 : 0) - nearbyAllies * 30;
  };
  const ordered = enemies.map(entity => ({ entity, score: distance(self, entity) + priority(entity) }))
    .sort((a, b) => a.score - b.score || a.entity.id.localeCompare(b.entity.id)).map(({ entity }) => entity);
  const threat = structureThreat(enemies, allies);
  const target = threat ?? ordered.find(entity => isWithinRange(self, entity, self.fireRange * 2));
  if (threat) {
    ordered.splice(ordered.indexOf(threat), 1);
    ordered.unshift(threat);
  }
  const position = defensivePosition(observation, threat);
  const approach = target && !isWithinRange(self, target, self.fireRange)
    ? routeAroundAlly(self, target, allies) : undefined;
  const command = position ?? (target
    ? approach && (approach.x !== target.x || approach.y !== target.y) ? approach : { targetId: target.id }
    : routeAroundAlly(self, laneObjective(self, allies, laneIndex), allies));
  const moving = "targetId" in command ? !!target && !isWithinRange(self, target, self.fireRange) : !isWithinRange(self, command, 2);
  return {
    command, upgrade: chooseBotUpgrade(self), ability: chooseBotAbility(observation, ordered, moving, now)
  };
}
