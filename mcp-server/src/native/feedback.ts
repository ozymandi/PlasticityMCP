/** What a reply says beyond the bodies it changed. Works on the states read; needs no Plasticity. */

import type { BodyCheck, BodyInfo, BooleanOperation, MutationResult, NativeState, Vec3, Warning } from "./types.js";

// Growth below this is noise of the bounding box, not a changed shape.
const GROWTH_MM = 1e-3;

const list = (ids: number[]) => ids.join(", ");

/** Warnings from the kernel's own check of the changed bodies. */
export function checkWarnings(checks: BodyCheck[]): Warning[] {
  return checks
    .filter((c) => !c.valid)
    .map((c) => ({
      code: "invalid" as const,
      bodyIds: [c.id],
      message: `Body ${c.id} is not valid any more (fault codes ${c.faultCodes.join(", ")}): undo and try another size or order.`,
    }));
}

/** Warnings about a boolean that passed. */
export function booleanWarnings(
  operation: BooleanOperation,
  targetIds: number[],
  toolIds: number[],
  keepTools: boolean,
  result: MutationResult,
): Warning[] {
  const warnings: Warning[] = [];
  const removed = new Set(result.removedIds);
  const changed = new Set(result.changed.map((b) => b.id));
  const left = keepTools ? [] : toolIds.filter((id) => !removed.has(id));
  const untouched = targetIds.every((id) => !changed.has(id) && !removed.has(id));

  if (untouched && result.created.length === 0) {
    const tools = left.length > 0 ? left : toolIds;
    warnings.push({
      code: "no_effect",
      bodyIds: targetIds,
      message: `The ${operation} changed no target: do the tools (${list(tools)}) reach the targets?`,
    });
  } else if (left.length > 0) {
    warnings.push({
      code: "tool_left",
      bodyIds: left,
      message: `Tools still in the document, so they took no part in the ${operation}: ${list(left)}.`,
    });
  }

  const pieces = result.created.filter((b) => b.type === "Solid" || b.type === "Sheet").map((b) => b.id);
  if (pieces.length > 0) {
    const kept = targetIds.filter((id) => !removed.has(id));
    const all = [...kept, ...pieces];
    warnings.push({
      code: "split",
      bodyIds: all,
      message: `The ${operation} left separate pieces: ${targetIds.length} target(s) are now ${all.length} bodies (${list(all)}).`,
    });
  }
  return warnings;
}

const facesLost = (before: number, edgeCount: number, after: number) => after < before + edgeCount;

const grew = (before: Pick<BodyInfo, "boundsMm" | "boundsApproximate">, after: Pick<BodyInfo, "boundsMm" | "boundsApproximate">): boolean => {
  const a = before.boundsMm;
  const b = after.boundsMm;
  if (!a || !b || after.boundsApproximate || before.boundsApproximate) return false;
  return a.min.some((v, i) => b.min[i]! < v - GROWTH_MM) || a.max.some((v, i) => b.max[i]! > v + GROWTH_MM);
};

/**
 * Warnings about a fillet or chamfer of edges that passed. Every edge treated gives at least one
 * new face, so fewer than that means neighbours were swallowed: an oversized radius passes in
 * Plasticity and gives another shape. Taking material off convex edges
 * cannot make a body larger, so growth is a sign of a wrong shape - said only when every edge
 * treated is known to be convex.
 */
export function blendWarnings(
  id: number,
  edgeCount: number,
  allConvex: boolean,
  before: NativeState,
  result: MutationResult,
): Warning[] {
  const old = before.bodies.find((b) => b.id === id);
  const now = result.changed.find((b) => b.id === id);
  if (!old || !now) return [];
  const warnings: Warning[] = [];
  if (facesLost(old.faceCount, edgeCount, now.faceCount)) {
    warnings.push({
      code: "faces_lost",
      bodyIds: [id],
      message: `Body ${id} lost faces: ${old.faceCount} before, ${now.faceCount} after ${edgeCount} treated edge(s), at least ${old.faceCount + edgeCount} expected. The size swallowed neighbouring faces - look at the shape.`,
    });
  }
  if (allConvex && grew(old, now)) {
    warnings.push({
      code: "bounds_grown",
      bodyIds: [id],
      message: `Body ${id} grew although only convex edges were treated: the size is probably too large for them.`,
    });
  }
  return warnings;
}

// ---------------- the next step after a refusal ----------------

/** What a trial run of a factory gave (trialFunction in snippets.ts). */
export interface Trial {
  passed: boolean;
  error?: string;
  bodies: Array<{ faultCodes: number[]; faceCount: number; boundsMm: { min: Vec3; max: Vec3 } }>;
}

export const SEARCH_LIMIT_MS = 10_000;

/** A refusal of the kernel, and not of an argument or a stale id: only then is a search of use. */
export const isKernelRefusal = (message: string): boolean => /failed (at|with error)|PK_[A-Z]/.test(message);

/** A blend that passed, is valid and kept its neighbours. */
export const goodBlend = (trial: Trial, before: BodyInfo, edgeCount: number): boolean =>
  trial.passed &&
  trial.bodies.length === 1 &&
  trial.bodies.every((b) => b.faultCodes.length === 0 && !facesLost(before.faceCount, edgeCount, b.faceCount));

/** A boolean that passed, is valid and, for a union, left no more bodies than there were targets. */
export const goodBoolean = (trial: Trial, operation: BooleanOperation, targetCount: number): boolean =>
  trial.passed &&
  trial.bodies.every((b) => b.faultCodes.length === 0) &&
  (operation !== "union" || trial.bodies.length <= targetCount);

/** Down to three digits: the size named is then exactly the one that was tried. */
const threeDigits = (size: number): number => {
  const step = 10 ** (Math.floor(Math.log10(size)) - 2);
  return Number((Math.floor(size / step + 1e-9) * step).toPrecision(3));
};

const HALVINGS = 8;
const NARROWINGS = 4;

/**
 * After a refused blend: the largest size found below the asked one that passes for all the
 * edges; without one, the edges that refuse the asked size by themselves. `attempt` changes
 * nothing. Looks at the clock between attempts.
 */
export async function nextBlendStep(
  what: "radius" | "distance",
  asked: number,
  edgeIds: string[],
  attempt: (size: number, edgeIds: string[]) => Promise<boolean>,
  limitMs = SEARCH_LIMIT_MS,
  now: () => number = Date.now,
): Promise<string> {
  const end = now() + limitMs;
  const over = () => now() >= end;
  const cut = " The search was cut short by its time limit.";
  let fits = 0;
  let refused = asked;
  for (let i = 0; i < HALVINGS && fits === 0; i += 1) {
    if (over()) return `Next: no smaller ${what} was found down to ${refused} mm.${cut}`;
    const size = threeDigits(refused / 2);
    if (await attempt(size, edgeIds)) fits = size;
    else refused = size;
  }
  if (fits > 0) {
    for (let i = 0; i < NARROWINGS && !over(); i += 1) {
      const size = threeDigits((fits + refused) / 2);
      if (size <= fits || size >= refused) break;
      if (await attempt(size, edgeIds)) fits = size;
      else refused = size;
    }
    return `Next: ${what} ${fits} mm passes for these edges (tried, nothing was changed).`;
  }
  if (edgeIds.length === 1) return `Next: this edge takes no ${what} down to ${refused} mm; change the shape around it.`;
  const stopping: string[] = [];
  let tried = 0;
  for (const edgeId of edgeIds) {
    if (over()) break;
    if (!(await attempt(asked, [edgeId]))) stopping.push(edgeId);
    tried += 1;
  }
  const rest = tried < edgeIds.length ? ` Only ${tried} of ${edgeIds.length} edges were tried.${cut}` : "";
  if (stopping.length === 0) {
    return `Next: no smaller ${what} passes for all the edges together, but each one tried takes ${asked} mm by itself: treat them in groups.${rest}`;
  }
  return `Next: no smaller ${what} passes for all the edges; refused by themselves at ${asked} mm: ${stopping.join(", ")}.${rest}`;
}

const SHIFTS_MM = [0.002, 0.005, 0.01];
const AXES: Vec3[] = [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];

/** After a refused boolean: the smallest shift of the tools tried with which it passes. */
export async function nextBooleanStep(
  attempt: (shiftMm: Vec3) => Promise<boolean>,
  limitMs = SEARCH_LIMIT_MS,
  now: () => number = Date.now,
): Promise<string> {
  const end = now() + limitMs;
  for (const size of SHIFTS_MM) {
    for (const axis of AXES) {
      if (now() >= end) return "Next: no small shift of the tools was found. The search was cut short by its time limit.";
      const shift = axis.map((v) => v * size + 0) as Vec3;
      if (await attempt(shift)) {
        return `Next: it passes with the tools shifted by [${shift.join(", ")}] mm (tried, nothing was moved): move_bodies, then the same call.`;
      }
    }
  }
  return "Next: no small shift of the tools helps (tried up to 0.01 mm along each axis); let the surfaces cross at a clear angle or change a size.";
}
