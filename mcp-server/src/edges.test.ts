// Checks of choosing edges by what they are. No live Plasticity needed.
// Run with: npx tsx src/edges.test.ts
import { readFileSync } from "node:fs";
import { chooseEdges, describeSteps, withTangentRuns, type EdgeProbe } from "./native/edges.js";
import type { Convexity, Vec3 } from "./native/types.js";

let failures = 0;

function check(label: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ok  ${label}`);
  } else {
    failures++;
    console.error(`  FAIL  ${label}${detail ? `: ${detail}` : ""}`);
  }
}

const line = (id: string, a: Vec3, b: Vec3, convexity: Convexity = "convex"): EdgeProbe => {
  const d = b.map((v, i) => v - a[i]!) as Vec3;
  const lengthMm = Math.hypot(...d);
  const dir = d.map((v) => v / lengthMm) as Vec3;
  const midMm = a.map((v, i) => (v + b[i]!) / 2) as Vec3;
  return { id, kind: "line", lengthMm, startMm: a, midMm, endMm: b, faceIds: [], convexity, startDir: dir, endDir: dir };
};

/** A quarter circle in a plane of constant z, counter-clockwise from `from` degrees. */
const quarter = (id: string, c: Vec3, r: number, from: number): EdgeProbe => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const at = (deg: number): Vec3 => [c[0] + r * Math.cos(rad(deg)), c[1] + r * Math.sin(rad(deg)), c[2]];
  const dir = (deg: number): Vec3 => [-Math.sin(rad(deg)), Math.cos(rad(deg)), 0];
  return {
    id, kind: "circle", lengthMm: (Math.PI * r) / 2, radiusMm: r, faceIds: [], convexity: "convex",
    startMm: at(from), midMm: at(from + 45), endMm: at(from + 90), startDir: dir(from), endDir: dir(from + 90),
  };
};

const ids = (edges: EdgeProbe[]) => edges.map((e) => e.id).join(",");

/** The twelve edges of a box from the origin. */
const box = (x: number, y: number, z: number): EdgeProbe[] => {
  const out: EdgeProbe[] = [];
  for (const [n, h] of [["b", 0], ["t", z]] as const) {
    const p: Vec3[] = [[0, 0, h], [x, 0, h], [x, y, h], [0, y, h]];
    p.forEach((a, i) => out.push(line(`${n}${i}`, a, p[(i + 1) % 4]!)));
  }
  [[0, 0], [x, 0], [x, y], [0, y]].forEach(([a, b], i) => out.push(line(`v${i}`, [a!, b!, 0], [a!, b!, z])));
  return out;
};

/** A plate 40 x 30 x 10 with upright corners rounded by 5: top loop, bottom loop, upright seams. */
const plate = (): EdgeProbe[] => {
  const out: EdgeProbe[] = [];
  for (const [n, z] of [["b", 0], ["t", 10]] as const) {
    out.push(
      line(`${n}-front`, [5, 0, z], [35, 0, z]),
      quarter(`${n}-c1`, [35, 5, z], 5, 270),
      // Drawn against the loop's direction, as edges of a real body often are.
      line(`${n}-right`, [40, 25, z], [40, 5, z]),
      quarter(`${n}-c2`, [35, 25, z], 5, 0),
      line(`${n}-back`, [35, 30, z], [5, 30, z]),
      quarter(`${n}-c3`, [5, 25, z], 5, 90),
      line(`${n}-left`, [0, 25, z], [0, 5, z]),
      quarter(`${n}-c4`, [5, 5, z], 5, 180),
    );
  }
  const seams: Array<[number, number]> = [[5, 0], [35, 0], [40, 5], [40, 25], [35, 30], [5, 30], [0, 25], [0, 5]];
  seams.forEach(([x, y], i) => out.push(line(`s${i}`, [x, y, 0], [x, y, 10], "smooth")));
  return out;
};

/** What the reader adds for `near`: exact for the straight edges used here. */
const measured = (edges: EdgeProbe[], p: Vec3): EdgeProbe[] =>
  edges.map((e) => {
    if (e.kind !== "line") return { ...e, distanceMm: Math.min(...[e.startMm, e.midMm, e.endMm].map((q) => Math.hypot(...q.map((v, i) => v - p[i]!)))) };
    const t = Math.max(0, Math.min(e.lengthMm, e.startDir.reduce((s, d, i) => s + d * (p[i]! - e.startMm[i]!), 0)));
    return { ...e, distanceMm: Math.hypot(...e.startMm.map((v, i) => v + e.startDir[i]! * t - p[i]!)) };
  });

{
  console.log("[conditions]");
  const edges = [...box(40, 40, 40), line("floor", [10, 10, 30], [30, 10, 30], "concave"), line("short", [1, 1, 40], [3, 1, 40])];
  check("convexity", chooseEdges(edges, { convexity: ["convex"] }).edges.length === 13);
  check("several values", chooseEdges(edges, { convexity: ["convex", "concave"] }).edges.length === 14);
  check("convex and long", chooseEdges(edges, { convexity: ["convex"], minLengthMm: 5 }).edges.length === 12);
  check("a length met exactly", chooseEdges(edges, { minLengthMm: 40 }).edges.length === 12);
  const top = chooseEdges(edges, { boxMm: { min: [-1, -1, 39.9], max: [41, 41, 40.1] }, minLengthMm: 5 });
  check("box", ids(top.edges) === "t0,t1,t2,t3", ids(top.edges));
  check("kinds", chooseEdges(plate(), { kinds: ["circle"] }).edges.length === 8);
  check("no condition keeps all", chooseEdges(edges, {}).edges.length === edges.length);
}

{
  console.log("[an empty choice says why]");
  const edges = box(40, 40, 40);
  const none = chooseEdges(edges, { convexity: ["convex"], minLengthMm: 100, run: true });
  check("nothing left", none.edges.length === 0);
  const why = describeSteps(edges.length, none.steps);
  check("each condition counted", why === "12 edges: 12 convex, 0 at least 100 mm long", why);
}

{
  console.log("[near]");
  const on = chooseEdges(measured(plate(), [20, 0, 10]), { nearMm: [20, 0, 10] });
  check("the edge under the point", ids(on.edges) === "t-front", ids(on.edges));
  const beside = chooseEdges(measured(plate(), [20, -1, 10]), { nearMm: [20, -1, 10] });
  check("never the nearest instead", beside.edges.length === 0);
  check("not measured is not near", chooseEdges(plate(), { nearMm: [20, 0, 10] }).edges.length === 0);
}

{
  console.log("[run]");
  const loop = chooseEdges(measured(plate(), [20, 0, 10]), { nearMm: [20, 0, 10], run: true });
  check("the whole top loop, lines and arcs", loop.edges.length === 8 && loop.edges.every((e) => e.id.startsWith("t-")), ids(loop.edges));
  const corner = chooseEdges(measured(box(40, 40, 40), [20, 0, 40]), { nearMm: [20, 0, 40], run: true });
  check("stops at a corner", ids(corner.edges) === "t0", ids(corner.edges));

  const fork = [
    line("a", [0, 0, 0], [10, 0, 0]),
    line("b", [10, 0, 0], [20, 0, 0]),
    { ...line("c", [10, 0, 0], [20, 5, 0]), startDir: [1, 0, 0] as Vec3 },
  ];
  const stopped = chooseEdges(measured(fork, [5, 0, 0]), { nearMm: [5, 0, 0], run: true });
  check("stops where two edges continue", ids(stopped.edges) === "a", ids(stopped.edges));

  const back = [line("a", [0, 0, 0], [10, 0, 0]), { ...line("b", [10, 0, 0], [0, 5, 0]), startDir: [-1, 0, 0] as Vec3 }];
  const cusp = withTangentRuns(back, [back[0]!]);
  check("an edge that turns back does not continue", ids(cusp) === "a", ids(cusp));

  const circle: EdgeProbe = {
    id: "rim", kind: "circle", lengthMm: 31.4, radiusMm: 5, faceIds: [], convexity: "convex",
    startMm: [5, 0, 0], midMm: [-5, 0, 0], endMm: [5, 0, 0], startDir: [0, 1, 0], endDir: [0, 1, 0],
  };
  const touching = line("t", [5, 0, 0], [5, 10, 0]);
  const closed = chooseEdges([circle, touching], { kinds: ["circle"], run: true });
  check("a closed edge is its own run", ids(closed.edges) === "rim", ids(closed.edges));
}

{
  // Edges as the reader gives them, recorded from Plasticity 26.1.3: a 40 mm box (measured from
  // [20, 0, 40]), a plate with rounded uprights (from [120, 0, 10]) and a plate with a hole
  // (from [228, 20, 10], a point on its upper rim).
  console.log("[recorded from Plasticity]");
  const recorded = JSON.parse(readFileSync(new URL("./edges.test.json", import.meta.url), "utf8")) as Record<string, EdgeProbe[]>;
  const at = (name: string, near: Vec3, run = false) => chooseEdges(recorded[name]!, { nearMm: near, run }).edges;
  check("box: all convex", chooseEdges(recorded.box!, { convexity: ["convex"] }).edges.length === 12);
  check("box: a run ends at the corners", at("box", [20, 0, 40], true).length === 1);
  const loop = at("plate", [120, 0, 10], true);
  check("plate: the whole top loop from one point", loop.length === 8 && loop.every((e) => e.startMm[2] === 10), ids(loop));
  check("plate: eight smooth seams", chooseEdges(recorded.plate!, { convexity: ["smooth"] }).edges.length === 8);
  const rim = at("hole", [228, 20, 10], true);
  check("hole: the closed rim is its own run", rim.length === 1 && rim[0]!.kind === "circle", ids(rim));
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll edge checks passed.");
