import { WORLD_DIMENSIONS } from "./worldScale";

export interface LanePoint {
  x: number;
  y: number;
}

export const LANE_EDGE_Y = WORLD_DIMENSIONS.laneRows;
export const LANE_ROAD_WIDTH = WORLD_DIMENSIONS.roadWidth;

/** Returns whether a point falls within the rendered stone width of any lane path. */
export function isPointOnLane(point: LanePoint, lanes: LanePoint[][], roadWidth = LANE_ROAD_WIDTH): boolean {
  return lanes.some((lane) => lane.slice(1).some((to, index) => {
    const from = lane[index];
    const segmentX = to.x - from.x;
    const segmentY = to.y - from.y;
    const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
    const projection = segmentLengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - from.x) * segmentX + (point.y - from.y) * segmentY) / segmentLengthSquared));
    const closestX = from.x + projection * segmentX;
    const closestY = from.y + projection * segmentY;
    return Math.hypot(point.x - closestX, point.y - closestY) <= roadWidth / 2;
  }));
}

/** Returns the unit tangent of the lane segment nearest to a point. */
export function nearestLaneTangent(point: LanePoint, lanes: LanePoint[][]): LanePoint | undefined {
  let nearest: LanePoint | undefined;
  let nearestDistanceSquared = Infinity;
  for (const lane of lanes) {
    for (let index = 1; index < lane.length; index += 1) {
      const from = lane[index - 1];
      const to = lane[index];
      const segmentX = to.x - from.x;
      const segmentY = to.y - from.y;
      const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
      if (segmentLengthSquared === 0) continue;
      const projection = Math.max(0, Math.min(1,
        ((point.x - from.x) * segmentX + (point.y - from.y) * segmentY) / segmentLengthSquared));
      const offsetX = point.x - from.x - projection * segmentX;
      const offsetY = point.y - from.y - projection * segmentY;
      const distanceSquared = offsetX * offsetX + offsetY * offsetY;
      if (distanceSquared < nearestDistanceSquared) {
        const segmentLength = Math.sqrt(segmentLengthSquared);
        nearest = { x: segmentX / segmentLength, y: segmentY / segmentLength };
        nearestDistanceSquared = distanceSquared;
      }
    }
  }
  return nearest;
}

/** Approximate arc-length spacing of sampled lane waypoints. */
export const LANE_SAMPLE_STEP = 40;
/** How far each lane bends from its row toward the map center at the central pinch point. */
export const LANE_PINCH_DEPTH = 110;
const CURVE_SUBDIVISIONS = 64;

/** Centripetal Catmull-Rom point between p1 and p2 at parameter u in [0, 1]. */
function catmullRomPoint(p0: LanePoint, p1: LanePoint, p2: LanePoint, p3: LanePoint, u: number): LanePoint {
  const knot = (a: LanePoint, b: LanePoint) => Math.max(1e-6, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)));
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const lerp = (a: LanePoint, b: LanePoint, ta: number, tb: number) => ({
    x: ((tb - t) * a.x + (t - ta) * b.x) / (tb - ta),
    y: ((tb - t) * a.y + (t - ta) * b.y) / (tb - ta)
  });
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  return lerp(lerp(a1, a2, t0, t2), lerp(a2, a3, t1, t3), t1, t2);
}

/** Resamples a dense polyline into nearly equal arc-length steps, keeping both endpoints exactly. */
function resampleByArcLength(points: LanePoint[], step: number): LanePoint[] {
  const cumulative = [0];
  for (let index = 1; index < points.length; index += 1) {
    cumulative.push(cumulative[index - 1] + Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y));
  }
  const total = cumulative[cumulative.length - 1];
  const count = Math.max(1, Math.round(total / step));
  const result: LanePoint[] = [{ ...points[0] }];
  let segment = 1;
  for (let sample = 1; sample < count; sample += 1) {
    const target = total * sample / count;
    while (cumulative[segment] < target) segment += 1;
    const span = cumulative[segment] - cumulative[segment - 1];
    const fraction = span === 0 ? 0 : (target - cumulative[segment - 1]) / span;
    const from = points[segment - 1];
    const to = points[segment];
    result.push({ x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction });
  }
  result.push({ ...points[points.length - 1] });
  return result;
}

/**
 * Builds a smooth lane from the left base to the pinch point at the horizontal center. The
 * right half is its mirror image, so both teams get identical paths.
 */
function buildLeftHalfLane(leftBase: LanePoint, rightBase: LanePoint, laneEdgeY: number): LanePoint[] {
  const centerX = (leftBase.x + rightBase.x) / 2;
  const inward = Math.sign(leftBase.y - laneEdgeY) || 1;
  const mirror = (point: LanePoint) => ({ x: leftBase.x + rightBase.x - point.x, y: point.y });
  const control: LanePoint[] = [
    { x: leftBase.x, y: leftBase.y },
    { x: leftBase.x + 90, y: leftBase.y + (laneEdgeY - leftBase.y) * 0.55 },
    { x: leftBase.x + 280, y: laneEdgeY + inward * 10 },
    { x: leftBase.x + 520, y: laneEdgeY },
    { x: centerX, y: laneEdgeY + inward * LANE_PINCH_DEPTH }
  ];
  const extended = [control[0], ...control, mirror(control[control.length - 2])];
  const dense: LanePoint[] = [{ ...control[0] }];
  for (let index = 1; index < extended.length - 2; index += 1) {
    for (let step = 1; step <= CURVE_SUBDIVISIONS; step += 1) {
      dense.push(catmullRomPoint(extended[index - 1], extended[index], extended[index + 1], extended[index + 2], step / CURVE_SUBDIVISIONS));
    }
  }
  dense[dense.length - 1] = { ...control[control.length - 1] };
  return resampleByArcLength(dense, LANE_SAMPLE_STEP).map((point) =>
    inward * (point.y - laneEdgeY) < 0 ? { x: point.x, y: laneEdgeY } : point);
}

/**
 * Builds smooth curved lane waypoints from one base to its opponent: leaving the base in a wide
 * arc, following the lane row with an inward bend at the center, then arcing into the opposing base.
 * The source base is intentionally omitted because moving units start there.
 */
export function buildLanePath(fromBase: LanePoint, toBase: LanePoint, laneEdgeY: number): LanePoint[] {
  const [leftBase, rightBase] = fromBase.x <= toBase.x ? [fromBase, toBase] : [toBase, fromBase];
  const half = buildLeftHalfLane(leftBase, rightBase, laneEdgeY);
  const mirrored = half.slice(0, -1).reverse().map((point) => ({ x: leftBase.x + rightBase.x - point.x, y: point.y }));
  mirrored[mirrored.length - 1] = { x: rightBase.x, y: rightBase.y };
  const leftToRight = [...half, ...mirrored];
  const path = leftBase === fromBase ? leftToRight : leftToRight.reverse();
  return path.slice(1);
}

/** Returns the first lane point farther than `clearance` from `base`, where a unit leaving that base joins the lane. */
export function laneEntryPoint(lane: LanePoint[], base: LanePoint, clearance: number): LanePoint {
  const ordered = Math.hypot(lane[0].x - base.x, lane[0].y - base.y)
    <= Math.hypot(lane[lane.length - 1].x - base.x, lane[lane.length - 1].y - base.y) ? lane : [...lane].reverse();
  return ordered.find((point) => Math.hypot(point.x - base.x, point.y - base.y) > clearance) ?? ordered[ordered.length - 1];
}

/** Returns each lane's complete ordered waypoint list from blue base to red base. */
export function getLaneWaypoints(blueBase: LanePoint, redBase: LanePoint): LanePoint[][] {
  return LANE_EDGE_Y.map((laneEdgeY) => [
    { x: blueBase.x, y: blueBase.y },
    ...buildLanePath(blueBase, redBase, laneEdgeY)
  ]);
}

/** Finds a point at a fractional distance along a polyline. */
export function pointAlongPath(path: LanePoint[], fraction: number): LanePoint {
  if (path.length === 0) throw new Error("Cannot find a point along an empty path");
  if (path.length === 1) return { ...path[0] };
  if (path.every((point) => point.x === path[0].x && point.y === path[0].y)) return { ...path[0] };
  return samplePathWithTangent(path, fraction).point;
}

/** Samples the incoming non-zero segment at a vertex, including its unit tangent. */
export function samplePathWithTangent(path: LanePoint[], fraction: number): { point: LanePoint; tangent: LanePoint } {
  if (!Number.isFinite(fraction) || path.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) {
    throw new Error("Cannot sample non-finite lane geometry");
  }
  const clampedFraction = Math.max(0, Math.min(1, fraction));
  const lengths: number[] = [];
  let totalLength = 0;
  let lastSegmentIndex = -1;
  for (let index = 1; index < path.length; index += 1) {
    const length = Math.hypot(path[index].x - path[index - 1].x, path[index].y - path[index - 1].y);
    lengths.push(length);
    totalLength += length;
    if (length > 0) lastSegmentIndex = index - 1;
  }
  if (!Number.isFinite(totalLength) || totalLength === 0) throw new Error("Cannot sample a lane without a non-zero segment");
  let remaining = totalLength * clampedFraction;
  for (let index = 0; index < lengths.length; index += 1) {
    const segmentLength = lengths[index];
    if (segmentLength === 0) continue;
    if (remaining <= segmentLength || index === lastSegmentIndex) {
      const from = path[index];
      const to = path[index + 1];
      const segmentFraction = Math.min(1, remaining / segmentLength);
      return {
        point: {
          x: from.x + (to.x - from.x) * segmentFraction,
          y: from.y + (to.y - from.y) * segmentFraction
        },
        tangent: { x: (to.x - from.x) / segmentLength, y: (to.y - from.y) / segmentLength }
      };
    }
    remaining -= segmentLength;
  }
  throw new Error("Cannot locate a segment in lane geometry");
}
