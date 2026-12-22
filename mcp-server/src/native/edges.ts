/** Choosing the edges of a body by what they are. Works on what was read; needs no Plasticity. */

import type { EdgeChoice, EdgeInfo, Vec3 } from "./types.js";

/** An edge with what a choice needs beyond the listing. */
export interface EdgeProbe extends EdgeInfo {
  /** Unit tangents at the ends, both along the edge's own direction. */
  startDir: Vec3;
  endDir: Vec3;
  /** Distance to the point asked for with `nearMm`, when there is one. */
  distanceMm?: number;
}

export interface ChosenEdges {
  edges: EdgeProbe[];
  /** How many edges were left after each condition, in the order they were applied. */
  steps: Array<{ condition: string; left: number }>;
}

/** A point lies on an edge when it is this close; never "the nearest edge". */
export const ON_EDGE_MM = 0.01;

// Coordinates are reported rounded to a micron's thousandth; a point on the box wall is inside.
export const BOX_TOLERANCE_MM = 1e-6;

// Ends that are one vertex differ by the tolerance of the edges, not by rounding alone.
const SAME_POINT_MM = 1e-3;

// The angle up to which measure_continuity calls two faces tangent.
const TANGENT_COS = Math.cos((0.1 * Math.PI) / 180);

export const insideBox = (p: Vec3, box: { min: Vec3; max: Vec3 }): boolean =>
  p.every((v, i) => v >= box.min[i]! - BOX_TOLERANCE_MM && v <= box.max[i]! + BOX_TOLERANCE_MM);

const samePoint = (a: Vec3, b: Vec3) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= SAME_POINT_MM;

const reversed = (d: Vec3): Vec3 => [-d[0], -d[1], -d[2]];

const sameDirection = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= TANGENT_COS;

/** Both ends of an edge, each with the direction that leads away from the edge there. */
const endsOf = (edge: EdgeProbe): Array<{ point: Vec3; outward: Vec3 }> =>
  samePoint(edge.startMm, edge.endMm)
    ? []
    : [
        { point: edge.startMm, outward: reversed(edge.startDir) },
        { point: edge.endMm, outward: edge.endDir },
      ];

/**
 * The chosen edges and every edge that continues them tangentially, end to end. A run stops at
 * a corner, and where more than one edge continues. The order is that of `all`.
 */
export function withTangentRuns(all: EdgeProbe[], chosen: EdgeProbe[]): EdgeProbe[] {
  const taken = new Set(chosen.map((e) => e.id));
  const queue = [...chosen];
  for (let edge = queue.pop(); edge; edge = queue.pop()) {
    for (const { point, outward } of endsOf(edge)) {
      const next = all.filter(
        (other) =>
          other.id !== edge!.id &&
          // The neighbour is entered at this point, so away from it leads against our direction.
          endsOf(other).some((end) => samePoint(end.point, point) && sameDirection(reversed(end.outward), outward)),
      );
      if (next.length !== 1 || taken.has(next[0]!.id)) continue;
      taken.add(next[0]!.id);
      queue.push(next[0]!);
    }
  }
  return all.filter((e) => taken.has(e.id));
}

/** Apply a choice to the edges of one body. */
export function chooseEdges(all: EdgeProbe[], choice: EdgeChoice): ChosenEdges {
  const steps: ChosenEdges["steps"] = [];
  let edges = all;
  const keep = (condition: string, passes: (edge: EdgeProbe) => boolean) => {
    edges = edges.filter(passes);
    steps.push({ condition, left: edges.length });
  };
  const { convexity, kinds, minLengthMm, boxMm, nearMm } = choice;
  if (convexity) keep(convexity.join(" or "), (e) => convexity.includes(e.convexity));
  if (kinds) keep(`kind ${kinds.join(" or ")}`, (e) => kinds.includes(e.kind));
  if (minLengthMm !== undefined) keep(`at least ${minLengthMm} mm long`, (e) => e.lengthMm >= minLengthMm);
  if (boxMm) keep("inside the box", (e) => [e.startMm, e.midMm, e.endMm].every((p) => insideBox(p, boxMm)));
  if (nearMm) {
    keep(`through [${nearMm.join(", ")}]`, (e) => e.distanceMm !== undefined && e.distanceMm <= ON_EDGE_MM);
  }
  if (choice.run && edges.length > 0) {
    edges = withTangentRuns(all, edges);
    steps.push({ condition: "with their tangent runs", left: edges.length });
  }
  return { edges, steps };
}

/** "12 edges: 12 convex, 0 at least 100 mm long" - why a choice came out as it did. */
export function describeSteps(total: number, steps: ChosenEdges["steps"]): string {
  return `${total} edges: ${steps.map((s) => `${s.left} ${s.condition}`).join(", ")}`;
}

/** The edge as it is listed, without what only the choice needed. */
export function listed(edge: EdgeProbe): EdgeInfo {
  const { startDir: _start, endDir: _end, distanceMm: _distance, ...info } = edge;
  return info;
}
