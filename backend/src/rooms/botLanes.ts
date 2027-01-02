export interface LaneSituation {
  /** Allied tanks already committed to or standing on the lane, excluding the choosing bot. */
  alliedTanks: number;
  ownTowersAlive: number;
  /** Enemy tower ruins on the lane that the team has seen. */
  knownEnemyRuins: number;
}

export const LANE_WEIGHTS = Object.freeze({ alliedTank: -1, ownTower: 0.25, enemyRuin: 0.5 });

export function laneScore(lane: LaneSituation): number {
  return lane.alliedTanks * LANE_WEIGHTS.alliedTank
    + lane.ownTowersAlive * LANE_WEIGHTS.ownTower
    + lane.knownEnemyRuins * LANE_WEIGHTS.enemyRuin;
}

/** Picks a lane index with probability proportional to exp(score); `random` returns values in [0, 1). */
export function chooseBotLane(lanes: LaneSituation[], random: () => number = Math.random): number {
  if (lanes.length === 0) throw new Error("Cannot choose a lane without lanes");
  const scores = lanes.map(laneScore);
  const best = Math.max(...scores);
  const weights = scores.map(score => Math.exp(score - best));
  let remaining = Math.min(Math.max(random(), 0), 1 - Number.EPSILON) * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [index, weight] of weights.entries()) {
    if (remaining < weight) return index;
    remaining -= weight;
  }
  return lanes.length - 1;
}

/** Reads the lane index encoded in lane-tower IDs (`<team>-tower-lane-<index>-…`). */
export function towerLaneIndex(towerId: string): number | undefined {
  const match = /-tower-lane-(\d+)-/.exec(towerId);
  return match ? Number(match[1]) : undefined;
}
