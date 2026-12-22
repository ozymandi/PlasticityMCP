/** Topology and the operations on Solids and Sheets: boolean, cut, faces, edges, patch, join. */

import { COMMAND_TIMEOUT_MS, withHint } from "./core.js";
import { CurveEditTools } from "./curve-edit.js";
import { chooseEdges, describeSteps, type EdgeProbe, insideBox, listed, withTangentRuns } from "./edges.js";
import {
  BLEND_SHAPE_CODES,
  CONTINUITY_CODES,
  FILL_PREFERENCE_CODES,
  FILL_SMOOTHNESS_CODES,
  FILL_TOPOLOGY_CODES,
} from "./enums.js";
import {
  blendWarnings,
  booleanWarnings,
  checkWarnings,
  goodBlend,
  goodBoolean,
  isKernelRefusal,
  nextBlendStep,
  nextBooleanStep,
  type Trial,
} from "./feedback.js";
import { MM, toMeters } from "./math.js";
import { CHECK_BODIES, FIND_VIEW, commandFunction, trialFunction } from "./snippets.js";
import {
  BodyCheck,
  BodyTopology,
  BooleanOperation,
  Cutter,
  EdgeChoice,
  EdgeInfo,
  FilletConvexity,
  MutationResult,
  PatchOptions,
  PatchSource,
  Vec3,
  Warning,
} from "./types.js";

// Fill options shared by the patch factories; a field left undefined keeps the native default.
// The kernel applies one continuity to the whole loop, so it is set on every edge alike.
const PATCH_OPTIONS = `
        if (args.topology !== undefined) factory.topology = args.topology;
        if (args.smoothness !== undefined) factory.internalSmoothness = args.smoothness;
        if (args.fill !== undefined) factory.fillPreference = args.fill;
        if (args.continuity !== undefined) {
          factory.continuity = args.continuity;
          if (typeof factory.setContinuityForEdge === 'function') {
            for (const edge of factory.edges ?? []) factory.setContinuityForEdge(edge, args.continuity);
          }
        }
        if (args.guideIds?.length) factory.guides = args.guideIds.map((id) => typed(id, 'Wire'));`;

/** Explains the patch failures met in docs/surfacing-spike.md. */
const patchHints = <T>(operation: Promise<T>): Promise<T> =>
  withHint(
    withHint(
      operation,
      "grid_not_on_boundary",
      "Guide curves must end exactly at vertices of the opening's boundary (corners), not inside an edge.",
    ),
    /FillHole failed with error `22093`/,
    "A tangent (G1 / G2) patch with topology single or smoothness smooth needs a smooth boundary without corners; use topology multiple or minimal.",
  );

// Native operation codes, read from the running 26.1.3 app.
export const BOOLEAN_CODES: Record<BooleanOperation, number> = {
  intersection: 15901,
  difference: 15902,
  union: 15903,
};

// Runs with `this` = editor. Faces and edges of one Solid / Sheet, or the segments, vertices
// and control points of one curve, in millimetres.
export const READ_TOPOLOGY = `function (args) {
  ${FIND_VIEW}
  const round = (n) => Math.round(n * 1e9) / 1e9 + 0;
  const mm = (v) => [v.x, v.y, v.z].map((n) => Math.round(n * 1e9) / 1e6 + 0);
  const dir = (v) => [v.x, v.y, v.z].map(round);
  const len = (n) => Math.round(n * 1e9) / 1e6;
  const item = findItem(args.id);
  const view = item.view;
  const type = view?.constructor?.name ?? 'Unknown';
  const micron = (v) => [v.x, v.y, v.z].map((n) => Math.round(n * 1e6) / 1e3 + 0);
  const points = (collection) => {
    const out = [];
    const ids = collection?.versionIds ?? collection?.ids ?? [];
    for (let i = 0; i < ids.length; i += 1) {
      const point = collection.get(i);
      // View positions are single precision; a micron is as fine as they are reliable.
      if (point?.position) out.push({ id: String(ids[i]), positionMm: micron(point.position) });
    }
    return out;
  };
  if (type === 'Wire') {
    // A curve: segments between vertices, plus the control points of its splines.
    const byEntity = new Map();
    const modelEdges = item.model.GetEdges();
    for (let i = 0; i < modelEdges.Size(); i += 1) byEntity.set(modelEdges.Get(i).Id(), modelEdges.Get(i));
    const segments = [];
    const segmentIds = view.segments?.versionIds ?? [];
    for (let i = 0; i < segmentIds.length; i += 1) {
      const edge = byEntity.get(view.segments.get(i)?.entityId);
      if (!edge) continue;
      segments.push({
        id: String(segmentIds[i]),
        kind: edge.IsLine() ? 'line' : edge.IsCircle() ? 'circle' : 'curve',
        lengthMm: len(edge.FindLength().length),
        startMm: mm(edge.GetPointAndTangent(0).position),
        midMm: mm(edge.GetPointAndTangent(0.5).position),
        endMm: mm(edge.GetPointAndTangent(1).position),
      });
    }
    return {
      id: args.id,
      type,
      faceCount: 0,
      edgeCount: 0,
      closed: Boolean(item.model.IsClosed()),
      segments,
      vertices: points(view.vertices),
      controlPoints: points(view.cvs),
    };
  }
  if (type !== 'Solid' && type !== 'Sheet') {
    throw new Error('Body ' + args.id + ' is a ' + type + ' and has no topology to read');
  }
  const idsByEntity = (views) => {
    const map = new Map();
    const versionIds = views?.versionIds ?? [];
    for (let i = 0; i < versionIds.length; i += 1) {
      const v = views.get(i);
      if (v) map.set(v.entityId, String(versionIds[i]));
    }
    return map;
  };
  const faceIds = idsByEntity(view.high.faces);
  const edgeIds = idsByEntity(view.high.edges);
  const adjacent = (collection, ids) => {
    const out = [];
    for (let i = 0; i < (collection?.Size?.() ?? 0); i += 1) {
      const id = ids.get(collection.Get(i).Id());
      if (id) out.push(id);
    }
    return out;
  };
  const result = { id: args.id, type, faceCount: faceIds.size, edgeCount: edgeIds.size };
  // Spline surfaces carry control points (none on planes, cylinders and the like).
  const surfacePoints = points(view.high.cvs);
  if (surfacePoints.length > 0) result.controlPoints = surfacePoints;

  if (args.include !== 'edges') {
    const faces = [];
    const modelFaces = item.model.GetFaces();
    for (let i = 0; i < modelFaces.Size(); i += 1) {
      const face = modelFaces.Get(i);
      const id = faceIds.get(face.Id());
      if (!id) continue;
      const midpoint = face.FindMidpoint();
      const radius = face.GetRadius();
      faces.push({
        id,
        surface: face.GetSurface()?.surface?.constructor?.name ?? 'Unknown',
        planar: Boolean(face.IsPlanar()),
        centerMm: mm(midpoint.position),
        normal: dir(midpoint.normal),
        ...(Number.isFinite(radius) && radius > 0 ? { radiusMm: len(radius) } : {}),
        edgeIds: adjacent(face.GetEdges(), edgeIds),
      });
    }
    result.faces = faces;
  }

  if (args.include !== 'faces') {
    const unit = (v) => { const n = Math.hypot(v.x, v.y, v.z) || 1; return [v.x / n, v.y / n, v.z / n]; };
    // The sign of (n1 x n2) . tangent, in three places; which normal is which was settled in
    // docs/edges-and-replies-spike.md. Tangent faces are told by the tolerance of
    // measure_continuity (0.1 degree).
    const convexityOf = (edge) => {
      if (edge.IsLaminar()) return 'open';
      const found = new Set();
      for (const t of [0.15, 0.5, 0.85]) {
        const { faceNormal1: a, faceNormal2: b } = edge.EvalFaceNormal(t);
        if (!a || !b) continue;
        const p = unit(a), q = unit(b), d = unit(edge.GetPointAndTangent(t).tangent);
        const cross = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
        const angle = Math.atan2(Math.hypot(...cross), p[0] * q[0] + p[1] * q[1] + p[2] * q[2]);
        if (angle <= Math.PI / 1800) found.add('smooth');
        else found.add(cross[0] * d[0] + cross[1] * d[1] + cross[2] * d[2] > 0 ? 'convex' : 'concave');
      }
      return found.size === 1 ? [...found][0] : 'mixed';
    };
    // Distance from a point to an edge: samples, then every local minimum refined.
    const distanceTo = (edge, point) => {
      const at = (t) => {
        const p = edge.GetPointAndTangent(t).position;
        return Math.hypot(p.x - point[0], p.y - point[1], p.z - point[2]);
      };
      const steps = 32;
      const samples = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
      let best = Math.min(...samples);
      samples.forEach((value, i) => {
        if (value > (samples[i - 1] ?? Infinity) || value > (samples[i + 1] ?? Infinity)) return;
        let low = Math.max(0, i - 1) / steps, high = Math.min(steps, i + 1) / steps;
        for (let k = 0; k < 40; k += 1) {
          const m1 = low + (high - low) / 3, m2 = high - (high - low) / 3;
          if (at(m1) < at(m2)) high = m2; else low = m1;
        }
        best = Math.min(best, at((low + high) / 2));
      });
      return best;
    };
    const edges = [];
    const modelEdges = item.model.GetEdges();
    for (let i = 0; i < modelEdges.Size(); i += 1) {
      const edge = modelEdges.Get(i);
      const id = edgeIds.get(edge.Id());
      if (!id) continue;
      const circle = Boolean(edge.IsCircle());
      let radiusMm;
      if (circle) {
        try {
          const curve = edge.GetCurve();
          const radius = (curve?.curve ?? curve)?.GetInfo?.()?.radius;
          if (Number.isFinite(radius) && radius > 0) radiusMm = len(radius);
        } catch {}
      }
      edges.push({
        id,
        kind: edge.IsLine() ? 'line' : circle ? 'circle' : 'curve',
        lengthMm: len(edge.FindLength().length),
        startMm: mm(edge.GetPointAndTangent(0).position),
        midMm: mm(edge.GetPointAndTangent(0.5).position),
        endMm: mm(edge.GetPointAndTangent(1).position),
        ...(radiusMm === undefined ? {} : { radiusMm }),
        convexity: convexityOf(edge),
        faceIds: adjacent(edge.GetFaces(), faceIds),
        startDir: unit(edge.GetPointAndTangent(0).tangent),
        endDir: unit(edge.GetPointAndTangent(1).tangent),
        ...(args.near ? { distanceMm: distanceTo(edge, args.near) * 1000 } : {}),
      });
    }
    result.edges = edges;
  }
  return result;
}`;

export const CONVEXITY_CODES: Record<FilletConvexity, number> = {
  any: 8600,
  convex: 8602,
  concave: 8603,
};

// Setup line shared by the face tools: `args.id` is the body, `args.faceIds` its faces.
export const PICK_FACES = `const view = typed(args.id, 'Solid', 'Sheet');
        factory.faces = pick(view.high.faces, args.faceIds, 'face');`;

/** Only the edges of a Solid / Sheet have these; a curve has segments. */
const EDGE_ONLY = ["convexity", "minLengthMm", "nearMm", "run"] as const;

/** Keep only what passes the filter; `matched` counts what is left of each list. */
export function filterTopology(topology: BodyTopology, filter: EdgeChoice): BodyTopology {
  const probes = topology.edges as EdgeProbe[] | undefined;
  const { boxMm, kinds } = filter;
  if (Object.values(filter).every((v) => v === undefined)) {
    return probes ? { ...topology, edges: probes.map(listed) } : topology;
  }
  if (topology.type === "Wire" && EDGE_ONLY.some((key) => filter[key] !== undefined)) {
    throw new Error("convexity, minLength, near and run choose edges of a Solid / Sheet; a curve takes box and kinds");
  }
  const inside = (p: Vec3) => !boxMm || insideBox(p, boxMm);
  const stretch = (e: Pick<EdgeInfo, "kind" | "startMm" | "midMm" | "endMm">) =>
    (!kinds || kinds.includes(e.kind)) && inside(e.startMm) && inside(e.midMm) && inside(e.endMm);
  const result: BodyTopology = { ...topology, matched: {} };
  if (topology.faces) result.faces = topology.faces.filter((f) => inside(f.centerMm));
  if (probes) result.edges = chooseEdges(probes, filter).edges.map(listed);
  if (topology.segments) result.segments = topology.segments.filter(stretch);
  if (topology.vertices) result.vertices = topology.vertices.filter((v) => inside(v.positionMm));
  if (topology.controlPoints) {
    result.controlPoints = topology.controlPoints.filter((c) => inside(c.positionMm));
  }
  for (const key of ["faces", "edges", "segments", "vertices", "controlPoints"] as const) {
    const list = result[key];
    if (list) result.matched![key] = list.length;
  }
  return result;
}

export class SolidTools extends CurveEditTools {
  /**
   * Faces and edges of a Solid / Sheet. Their ids are valid only until the body changes:
   * re-read after every operation on it. `filter` limits the listing to a box and to edge
   * kinds — on a detailed body the full listing is too long to be useful.
   */
  topology(
    id: number,
    include: "faces" | "edges" | "all" = "all",
    filter: EdgeChoice = {},
  ): Promise<BodyTopology> {
    return this.enqueue(async () =>
      filterTopology(
        await this.call<BodyTopology>(READ_TOPOLOGY, [], [{ id, include, near: filter.nearMm && toMeters(filter.nearMm) }]),
        filter,
      ),
    );
  }

  /** The kernel's check of the Solids and Sheets an operation made or changed, as warnings. */
  private async checkChanged(result: MutationResult): Promise<Warning[]> {
    const ids = [...result.created, ...result.changed]
      .filter((b) => b.type === "Solid" || b.type === "Sheet")
      .map((b) => b.id);
    if (ids.length === 0) return [];
    try {
      return checkWarnings(await this.call<BodyCheck[]>(CHECK_BODIES, [], [{ ids }]));
    } catch (err) {
      // The geometry has changed already, so this is no failure of the operation.
      return [{ code: "not_checked", bodyIds: ids, message: `The result was not checked: ${(err as Error).message}` }];
    }
  }

  /** The native error with the next step under it; the error alone when no search is of use. */
  private async withNextStep(error: Error, search: () => Promise<string>): Promise<Error> {
    if (!isKernelRefusal(error.message)) return error;
    try {
      return new Error(`${error.message.trim()}\n${await search()}`);
    } catch {
      return error;
    }
  }

  /** Boolean of `toolIds` against `targetIds`. Tools are consumed unless `keepTools`. */
  boolean(
    operation: BooleanOperation,
    targetIds: number[],
    toolIds: number[],
    keepTools = false,
  ): Promise<MutationResult> {
    if (targetIds.some((id) => toolIds.includes(id))) {
      return Promise.reject(new Error("A body cannot be both a target and a tool"));
    }
    const setup = `
        factory.targets = args.targetIds.map(find);
        factory.tools = args.toolIds.map(find);
        factory.operationType = args.code;
        factory.keepTools = args.keepTools;`;
    const args = { targetIds, toolIds, code: BOOLEAN_CODES[operation], keepTools };
    // The factory can shift its tools itself, so the bodies of the document stay where they are.
    // Its vector has to be changed in place: a new one is ignored.
    const attempt = async (shiftMm: Vec3) => {
      const trial = await this.call<Trial>(
        trialFunction(`${setup}
        factory.move.set(...args.shift);`),
        ["BooleanFactory"],
        [{ ...args, shift: toMeters(shiftMm) }],
      );
      return goodBoolean(trial, operation, targetIds.length);
    };
    return this.mutate(commandFunction("BooleanCommand", [], setup, false, true), ["BooleanFactory"], [args], COMMAND_TIMEOUT_MS, {
      finish: async (_before, result) => {
        const warnings = [
          ...(await this.checkChanged(result)),
          ...booleanWarnings(operation, targetIds, toolIds, keepTools, result),
        ];
        if (warnings.length > 0) result.warnings = warnings;
      },
      refused: async (error) =>
        error.message.includes("Operation has no effect")
          ? new Error(`${error.message.trim()}\nNext: nothing was changed; the tools (${toolIds.join(", ")}) do not reach the targets - check their bounds.`)
          : this.withNextStep(error, () => nextBooleanStep(attempt)),
    });
  }

  /** Round edges of one body, given by their ids or by a choice, with `radiusMm`. */
  filletEdges(
    id: number,
    edges: string[] | EdgeChoice,
    radiusMm: number,
    options: { shape?: "round" | "conic" | "g2"; rho?: number } = {},
  ): Promise<MutationResult> {
    if (options.rho !== undefined && options.shape !== "conic") {
      return Promise.reject(new Error("rho applies to shape conic only"));
    }
    if (options.rho !== undefined && !(options.rho > 0 && options.rho < 1)) {
      return Promise.reject(new Error("rho must be between 0 and 1"));
    }
    // Round is the native conic with rho 0.5 (a circular section); conic sets another rho.
    const shape = options.shape === "g2" ? BLEND_SHAPE_CODES.g2 : options.shape ? BLEND_SHAPE_CODES.conic : undefined;
    const rho = options.shape === "conic" ? options.rho ?? 0.5 : options.shape === "round" ? 0.5 : undefined;
    return this.blendEdges(id, edges, "radius", radiusMm, { shape, rho });
  }

  /** Bevel edges of one body, given by their ids or by a choice, by `distanceMm`. */
  chamferEdges(
    id: number,
    edges: string[] | EdgeChoice,
    distanceMm: number,
    distance2Mm?: number,
  ): Promise<MutationResult> {
    return this.blendEdges(id, edges, "distance", distanceMm, { distance2Mm });
  }

  /** Every edge of a body with what a choice needs. A curve is refused. */
  private async edgeProbes(id: number, nearMm?: Vec3): Promise<EdgeProbe[]> {
    const topology = await this.call<BodyTopology>(READ_TOPOLOGY, [], [
      { id, include: "edges", near: nearMm && toMeters(nearMm) },
    ]);
    if (!topology.edges) {
      throw new Error(`Body ${id} is a curve: its corners are chosen with vertexIds, not with edges or edgeIds`);
    }
    return topology.edges as EdgeProbe[];
  }

  private async blendEdges(
    id: number,
    edges: string[] | EdgeChoice,
    what: "radius" | "distance",
    sizeMm: number,
    options: { shape?: number; rho?: number; distance2Mm?: number } = {},
  ): Promise<MutationResult> {
    const byId = Array.isArray(edges);
    const all = await this.enqueue(() => this.edgeProbes(id, byId ? undefined : edges.nearMm));
    let edgeIds: string[];
    let leftOut = 0;
    if (byId) {
      edgeIds = edges;
    } else {
      const choice = chooseEdges(all, edges);
      // Smooth and open edges have no corner to round or bevel.
      const sharp = choice.edges.filter((e) => e.convexity !== "smooth" && e.convexity !== "open");
      leftOut = choice.edges.length - sharp.length;
      if (sharp.length === 0) {
        const why = leftOut > 0 ? `; ${leftOut} smooth or open, which cannot be treated` : "";
        throw new Error(`The choice leaves no edge to treat on body ${id}. ${describeSteps(all.length, choice.steps)}${why}.`);
      }
      edgeIds = sharp.map((e) => e.id);
    }
    // Plasticity itself goes on along tangent edges, so those count as treated too.
    const treated = withTangentRuns(all, all.filter((e) => edgeIds.includes(e.id)));
    const allConvex = treated.length > 0 && treated.every((e) => e.convexity === "convex");
    const distinct = new Set(edgeIds).size;

    // Same native factory for both: a negative distance makes a chamfer. Two distances need
    // lockDistances off; which face gets which follows the direction of each edge.
    const sign = what === "radius" ? 1 : -1;
    const argsFor = (size: number, ids: string[]) => ({
      id,
      edgeIds: ids,
      distance: sign * size * MM,
      shape: options.shape,
      rho: options.rho,
      distance2: options.distance2Mm === undefined ? undefined : (sign * options.distance2Mm * MM * size) / sizeMm,
    });
    const setup = `
        const view = find(args.id);
        factory.shell = view;
        factory.edges = pick(view.high?.edges, args.edgeIds, 'edge');
        factory.distance = args.distance;
        if (args.shape !== undefined) factory.shape = args.shape;
        if (args.rho !== undefined) factory.rho = args.rho;
        if (args.distance2 !== undefined) {
          factory.lockDistances = false;
          factory.distance1 = args.distance;
          factory.distance2 = args.distance2;
        }`;
    const result = await this.mutate(
      commandFunction("FilletShellCommand", [], setup, false, true),
      ["FilletShellFactory"],
      [argsFor(sizeMm, edgeIds)],
      COMMAND_TIMEOUT_MS,
      {
        finish: async (before, done) => {
          const warnings = [
            ...(await this.checkChanged(done)),
            ...blendWarnings(id, distinct, allConvex, before, done),
          ];
          if (warnings.length > 0) done.warnings = warnings;
        },
        refused: (error, before) =>
          this.withNextStep(error, async () => {
            const body = before.bodies.find((b) => b.id === id)!;
            const step = await nextBlendStep(what, sizeMm, [...new Set(edgeIds)], async (size, ids) =>
              goodBlend(
                await this.call<Trial>(trialFunction(setup), ["FilletShellFactory"], [argsFor(size, ids)]),
                body,
                ids.length,
              ),
            );
            return options.distance2Mm === undefined ? step : `${step} distance2 was tried in the same proportion to distance.`;
          }),
      },
    );
    if (!byId) {
      result.treatedEdgeIds = edgeIds;
      if (leftOut > 0) result.leftOutEdges = leftOut;
    }
    return result;
  }

  /**
   * Extrude faces of one body along their normals. On a Solid this is a push / pull: positive
   * `distanceMm` adds material outward, negative cuts into the body, and the body keeps its id.
   * On a Sheet the extrusion becomes a new Solid and the Sheet is left as it is.
   */
  extrudeFaces(id: number, faceIds: string[], distanceMm: number): Promise<MutationResult> {
    // `targets` turns the extrusion into a boolean against the body; without it the result is
    // a separate Solid. A Sheet cannot be a boolean target here (PK_ERROR_boolean_failure).
    const setup = `
        const view = find(args.id);
        factory.faces = pick(view.high?.faces, args.faceIds, 'face');
        if (view.constructor.name === 'Solid') factory.targets = [view];
        factory.distance1 = args.distance;`;
    return this.mutate(
      commandFunction("ExtrudeCommand", [], setup),
      ["ExtrudeFactory"],
      [{ id, faceIds, distance: distanceMm * MM }],
    );
  }

  /**
   * Cut Solids / Sheets into pieces. A curve cuts with the surface it sweeps along `direction`
   * (by default the normal of the curve's plane); `extend` lengthens a curve that stops short
   * of the body. Faces of another body cut with their whole surface. One piece keeps the id of
   * its target, the others are new; the cutters stay. Curves as targets are cut where the
   * cutter curves cross them.
   */
  async cut(targetIds: number[], cutter: Cutter, extend = false, direction?: Vec3): Promise<MutationResult> {
    const types = await this.typesOf(targetIds);
    if (types.every((type) => type === "Wire")) {
      if (!("curveIds" in cutter)) throw new Error("Curves are cut with curves: pass curveIds");
      return this.cutCurves(targetIds, cutter.curveIds);
    }
    if (types.some((type) => type === "Wire")) {
      throw new Error(`Cut takes either curves or Solids / Sheets as targets, got: ${describeTypes(targetIds, types)}`);
    }
    const cutterBody = "id" in cutter ? cutter.id : undefined;
    if (cutterBody !== undefined && targetIds.includes(cutterBody)) {
      throw new Error("A body cannot be cut with its own faces");
    }
    const setup = `
        factory.shells = args.targetIds.map((id) => typed(id, 'Solid', 'Sheet'));
        if (args.curveIds) {
          factory.curves = args.curveIds.map((id) => typed(id, 'Wire'));
          factory.shouldExtend = args.extend;
          if (args.direction) factory.direction = new Vector3(...args.direction).normalize();
        } else {
          factory.faces = pick(typed(args.id, 'Solid', 'Sheet').high.faces, args.faceIds, 'face');
        }`;
    // A cutter that does not divide the body fails with Plasticity's own message or, from run
    // to run, with one of several kernel errors about attributes.
    return withHint(
      this.mutate(
        commandFunction("CutCommand", ["Vector3"], setup),
        ["MultiCutFactory", "Vector3"],
        [{ targetIds, ...cutter, extend, direction }],
      ),
      /Failed to cut body into sections|PK_ATTRIB_/,
      "The cutter does not divide the body: a curve has to cross it completely (extend: true lengthens it).",
    );
  }

  /**
   * Turn a Solid into a shell with walls of `thicknessMm`. With `faceIds` those faces are
   * removed and become the opening; without them the cavity is closed. The wall grows inward
   * from the existing faces, or outward with `outward`.
   */
  hollow(id: number, thicknessMm: number, faceIds?: string[], outward = false): Promise<MutationResult> {
    // The native sign convention: negative is inward.
    const thickness = (outward ? thicknessMm : -thicknessMm) * MM;
    if (faceIds) {
      const setup = `
        const view = typed(args.id, 'Solid');
        factory.faces = pick(view.high.faces, args.faceIds, 'face');
        factory.thickness = args.thickness;`;
      return this.mutate(
        commandFunction("HollowFacesCommand", [], setup),
        ["HollowFacesFactory"],
        [{ id, faceIds, thickness }],
      );
    }
    const setup = `
        factory.solids = [typed(args.id, 'Solid')];
        factory.thickness = args.thickness;`;
    return this.mutate(
      commandFunction("HollowSolidsCommand", [], setup),
      ["HollowSolidsFactory"],
      [{ id, thickness }],
    );
  }

  /**
   * Give thickness. A Sheet becomes a Solid and keeps its id. With `faceIds`, those faces of a
   * Solid or Sheet are thickened into a new Solid and the body stays as it is. `frontMm` goes
   * along the face normals, `backMm` against them.
   */
  thicken(id: number, frontMm: number, backMm: number, faceIds?: string[]): Promise<MutationResult> {
    const values = [{ id, faceIds, front: frontMm * MM, back: backMm * MM }];
    if (faceIds) {
      const setup = `
        ${PICK_FACES}
        factory.front = args.front;
        factory.back = args.back;`;
      return this.mutate(commandFunction("ThickenFaceCommand", [], setup), ["ThickenFaceFactory"], values);
    }
    const setup = `
        factory.sheets = [typed(args.id, 'Sheet')];
        factory.front = args.front;
        factory.back = args.back;`;
    return this.mutate(commandFunction("ThickenSheetCommand", [], setup), ["ThickenSheetFactory"], values);
  }

  /**
   * Tilt faces of one body by `angleDeg` (draft angle). The faces pivot where they meet the
   * plane of `referenceFaceId`, a planar face of the same body that itself stays in place.
   */
  draftFaces(
    id: number,
    faceIds: string[],
    referenceFaceId: string,
    angleDeg: number,
  ): Promise<MutationResult> {
    if (faceIds.includes(referenceFaceId)) {
      return Promise.reject(new Error("The reference face cannot be one of the drafted faces"));
    }
    const setup = `
        ${PICK_FACES}
        factory.reference = pick(view.high.faces, [args.referenceFaceId], 'face')[0];
        factory.degrees = args.degrees;`;
    return this.mutate(
      commandFunction("DraftFaceCommand", [], setup),
      ["DraftFaceFactory"],
      [{ id, faceIds, referenceFaceId, degrees: angleDeg }],
    );
  }

  /**
   * Remove faces of one body. With `heal` the neighbouring faces are extended to close the gap
   * (Plasticity's Dissolve) and a Solid stays a Solid; without it the faces are just taken out
   * (Delete Face) and a Solid becomes an open Sheet.
   */
  deleteFaces(id: number, faceIds: string[], heal = true): Promise<MutationResult> {
    if (!heal) {
      return this.mutate(
        commandFunction("DeleteFaceCommand", [], PICK_FACES, true),
        ["DeleteFaceFactory", "DeleteFaceCommand"],
        [{ id, faceIds }],
      );
    }
    return withHint(
      this.mutate(
        commandFunction("DissolveFaceCommand", [], PICK_FACES, true),
        ["DissolveFaceFactory", "DissolveFaceCommand"],
        [{ id, faceIds }],
      ),
      "PK_ERROR",
      "The neighbouring faces cannot close this gap; heal: false removes the faces and leaves a hole.",
    );
  }

  /**
   * Close with a surface. Closed curves and regions give new Sheets, one per loop. For a body,
   * `edgeIds` (a closed loop of edges) picks one hole; without them every hole of a Sheet is
   * capped. A Sheet that becomes watertight turns into a Solid.
   */
  patch(source: PatchSource, options: PatchOptions = {}): Promise<MutationResult> {
    const fill = {
      continuity: options.continuity && CONTINUITY_CODES[options.continuity],
      topology: options.topology && FILL_TOPOLOGY_CODES[options.topology],
      smoothness: options.smoothness && FILL_SMOOTHNESS_CODES[options.smoothness],
      fill: options.fill && FILL_PREFERENCE_CODES[options.fill],
      guideIds: options.guideIds ?? [],
    };
    const hasOptions = Object.values(options).some((v) => v !== undefined && !(Array.isArray(v) && v.length === 0));
    const refuse = (message: string) => Promise.reject(new Error(message));
    if (fill.guideIds.length > 0 && !("id" in source && source.edgeIds)) {
      return refuse("guideIds work only for the edges of one opening in a Sheet (id + edgeIds)");
    }
    if ("curveIds" in source) {
      const setup = `
        factory.curves = args.curveIds.map((id) => {
          const item = findItem(id);
          typed(id, 'Wire');
          if (!item.model?.IsClosed?.()) throw new Error('Curve ' + id + ' is not closed');
          return item.view;
        });
        ${PATCH_OPTIONS}`;
      return patchHints(this.mutate(
        commandFunction("PatchHoleInCurveCommand", [], setup, true),
        ["PatchHoleInWireFactory", "PatchHoleInCurveCommand"],
        [{ ...source, ...fill }],
      ));
    }
    if ("regionIds" in source) {
      return patchHints(this.mutate(
        commandFunction("PatchRegionCommand", [], `factory.regions = pickRegions(args.regionIds); ${PATCH_OPTIONS}`, true),
        ["PatchRegionFactory", "PatchRegionCommand"],
        [{ ...source, ...fill }],
      ));
    }
    if (!source.edgeIds) {
      if (hasOptions) {
        return refuse(
          "Capping every hole of a Sheet takes no options: pass the edgeIds of one opening to set " +
            "continuity, topology, smoothness, fill or guides.",
        );
      }
      return withHint(
        this.mutate(
          commandFunction("PatchHolesInSheetCommand", [], `factory.sheets = [typed(args.id, 'Sheet')];`, true),
          ["CapHolesInSheetFactory", "PatchHolesInSheetCommand"],
          [source],
        ),
        "LocalCheck",
        "The Sheet has no holes that can be capped.",
      );
    }
    // The edges of a hole in a Sheet are filled in place; edges of a Solid give a separate Sheet.
    return this.enqueue(() => this.call<string>(`function (args) {
        ${FIND_VIEW}
        return find(args.id).constructor.name;
      }`, [], [source])).then((type) => {
      if (type !== "Solid" && type !== "Sheet") {
        throw new Error(`Body ${source.id} is a ${type === "Wire" ? "curve" : type}, not a Solid or Sheet`);
      }
      const onSheet = type === "Sheet";
      if (!onSheet && fill.guideIds.length > 0) {
        throw new Error("guideIds work only for an opening in a Sheet, not for edges of a Solid");
      }
      if (onSheet && fill.fill !== undefined) {
        throw new Error("fill applies to curves, regions and edges of a Solid, not to an opening in a Sheet");
      }
      const setup = onSheet
        ? `const view = typed(args.id, 'Sheet');
        factory.sheet = view;
        factory.edges = pick(view.high.edges, args.edgeIds, 'edge');
        ${PATCH_OPTIONS}`
        : `const view = typed(args.id, 'Solid');
        factory.edges = pick(view.high.edges, args.edgeIds, 'edge');
        ${PATCH_OPTIONS}`;
      return withHint(
        patchHints(this.mutate(
          commandFunction(onSheet ? "PatchHoleInSheetCommand" : "PatchHoleInSolidCommand", [], setup, true),
          onSheet
            ? ["PatchHoleInSheetFactory", "PatchHoleInSheetCommand"]
            : ["PatchHoleInSolidFactory", "PatchHoleInSolidCommand"],
          [{ ...source, ...fill }],
        )),
        /fill_hole(?!.*grid_not_on_boundary)/,
        "The edges must form one closed loop around an opening.",
      );
    });
  }

  /**
   * Round tubes along curves. `diameterMm` is the diameter of a solid rod; with
   * `wallThicknessMm` the rod becomes a tube: the bore keeps `diameterMm` and the wall is
   * added around it.
   */
  pipe(
    ids: number[],
    diameterMm: number,
    wallThicknessMm = 0,
    options: { sides?: number; twistDeg?: number } = {},
  ): Promise<MutationResult> {
    if (options.sides !== undefined && !(Number.isInteger(options.sides) && options.sides >= 3)) {
      return Promise.reject(new Error("sides must be a whole number of at least 3"));
    }
    const setup = `
        factory.spines = args.ids.map((id) => typed(id, 'Wire'));
        factory.diameter = args.diameter;
        factory.thickness = args.thickness;
        if (args.sides !== undefined) factory.vertexCount = args.sides;
        if (args.twist !== undefined) factory.twistDegrees = args.twist;`;
    return this.mutate(
      commandFunction("PipeCommand", [], setup),
      ["PipeFactory"],
      [{ ids, diameter: diameterMm * MM, thickness: wallThicknessMm * MM, sides: options.sides, twist: options.twistDeg }],
    );
  }

  /** Remove the fillets of Solids / Sheets, optionally only those up to `maxRadiusMm` or of one convexity. */
  removeFillets(
    ids: number[],
    maxRadiusMm?: number,
    convexity: FilletConvexity = "any",
  ): Promise<MutationResult> {
    // A radius of 0 means no limit.
    const setup = `
        factory.shells = args.ids.map((id) => typed(id, 'Solid', 'Sheet'));
        factory.radius = args.radius;
        factory.convexity = args.convexity;`;
    return withHint(
      this.mutate(
        commandFunction("RemoveFilletsFromShellCommand", [], setup),
        ["RemoveFilletsFromShellFactory"],
        [{ ids, radius: (maxRadiusMm ?? 0) * MM, convexity: CONVEXITY_CODES[convexity] }],
      ),
      "PK_FACE_delete_facesets",
      "No fillets matched (check maxRadius and convexity), or they cannot be removed.",
    );
  }

  /**
   * Join curves that touch end to end into one curve, or Sheets that share edges into one
   * Sheet — a Solid when they close a volume. The result keeps the first id.
   */
  async join(ids: number[]): Promise<MutationResult> {
    const types = await this.typesOf(ids);
    if (types.every((type) => type === "Wire")) return this.joinCurves(ids);
    if (types.every((type) => type === "Sheet")) return this.joinSheets(ids);
    throw new Error(`Join takes either curves or Sheets, got: ${describeTypes(ids, types)}`);
  }

  private joinSheets(ids: number[]): Promise<MutationResult> {
    return withHint(
      this.mutate(
        commandFunction("JoinSheetsCommand", [], `factory.sheets = args.ids.map((id) => typed(id, 'Sheet'));`),
        ["JoinSheetsFactory"],
        [{ ids }],
      ),
      "Operation has no effect",
      "Nothing was joined: the Sheets must share edges.",
    );
  }

  /**
   * Take apart: a curve into its segments, a Solid / Sheet into one Sheet per face. One piece
   * keeps the id, the others are new.
   */
  async unjoin(ids: number[]): Promise<MutationResult> {
    const types = await this.typesOf(ids);
    if (types.every((type) => type === "Wire")) {
      return this.mutate(
        commandFunction("UnjoinCurvesCommand", [], `factory.curves = args.ids.map((id) => typed(id, 'Wire'));`),
        ["UnjoinCurvesFactory"],
        [{ ids }],
      );
    }
    if (types.every((type) => type === "Solid" || type === "Sheet")) {
      return this.mutate(
        commandFunction(
          "UnjoinShellsCommand",
          [],
          `factory.shells = args.ids.map((id) => typed(id, 'Solid', 'Sheet'));`,
        ),
        ["UnjoinShellsFactory"],
        [{ ids }],
      );
    }
    throw new Error(`Unjoin takes either curves or Solids / Sheets, got: ${describeTypes(ids, types)}`);
  }

  /** Detach faces of one body: each becomes a Sheet of its own and the body is left open. */
  unjoinFaces(id: number, faceIds: string[]): Promise<MutationResult> {
    return this.mutate(
      commandFunction("UnjoinFacesCommand", [], PICK_FACES),
      ["UnjoinFacesFactory"],
      [{ id, faceIds }],
    );
  }

  protected async typesOf(ids: number[]): Promise<string[]> {
    if (new Set(ids).size !== ids.length) throw new Error("Body ids must be distinct");
    const state = await this.state();
    return ids.map((id) => {
      const body = state.bodies.find((b) => b.id === id);
      if (!body) throw new Error(`Unknown body id: ${id}`);
      return body.type;
    });
  }
}

export const describeTypes = (ids: number[], types: string[]): string =>
  ids.map((id, i) => `${id} (${types[i] === "Wire" ? "curve" : types[i]})`).join(", ");
