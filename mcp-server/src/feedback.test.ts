// Checks of the warnings in replies. No live Plasticity needed.
// Run with: npx tsx src/feedback.test.ts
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
} from "./native/feedback.js";
import type { BodyInfo, MutationResult, NativeState, Vec3, Warning } from "./native/types.js";

let failures = 0;

function check(label: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ok  ${label}`);
  } else {
    failures++;
    console.error(`  FAIL  ${label}${detail ? `: ${detail}` : ""}`);
  }
}

const body = (id: number, over: Partial<BodyInfo> = {}): BodyInfo => ({
  id, type: "Solid", name: null, boundsMm: { min: [0, 0, 0], max: [40, 40, 40] }, faceCount: 6, edgeCount: 12,
  visible: true, locked: false, selected: false, materialId: null, ...over,
});

const result = (over: Partial<MutationResult> = {}): MutationResult => ({
  created: [], changed: [], removedIds: [], bodyCount: 1, undoDepth: 1, redoDepth: 0, ...over,
});

const state = (...bodies: BodyInfo[]): NativeState => ({
  busy: false, windowHidden: false, xray: false, undoDepth: 0, redoDepth: 0, bodies, versions: {},
});

const codes = (warnings: Warning[]) => warnings.map((w) => w.code).join(",");

{
  console.log("[boolean]");
  const united = booleanWarnings("union", [1], [2], false, result({ changed: [body(1)], removedIds: [2] }));
  check("an ordinary union is silent", united.length === 0, codes(united));

  const floating = booleanWarnings("union", [1], [2], false, result());
  check("nothing united", codes(floating) === "no_effect", codes(floating));
  check("the tool is named", floating[0]!.message.includes("(2)"), floating[0]!.message);

  const eaten = booleanWarnings("difference", [1], [2], false, result({ removedIds: [2] }));
  check("a tool taken away without an effect", codes(eaten) === "no_effect", codes(eaten));

  const one = booleanWarnings("union", [1], [2, 3], false, result({ changed: [body(1)], removedIds: [2] }));
  check("one of two tools left over", codes(one) === "tool_left" && one[0]!.bodyIds.join() === "3", codes(one));

  const kept = booleanWarnings("difference", [1], [2], true, result({ changed: [body(1)] }));
  check("keepTools: tools left are asked for", kept.length === 0, codes(kept));

  const split = booleanWarnings("difference", [1], [2], false, result({ changed: [body(1)], created: [body(5)], removedIds: [2] }));
  check("a target in pieces", codes(split) === "split" && split[0]!.bodyIds.join() === "1,5", JSON.stringify(split));

  const merged = booleanWarnings("union", [1, 4], [2], false, result({ changed: [body(1)], removedIds: [2, 4] }));
  check("two targets that became one are no fault", merged.length === 0, codes(merged));
}

{
  console.log("[fillet and chamfer]");
  const before = state(body(1));
  const clean = blendWarnings(1, 1, true, before, result({ changed: [body(1, { faceCount: 7 })] }));
  check("an ordinary fillet is silent", clean.length === 0, codes(clean));

  const lost = blendWarnings(1, 1, true, before, result({ changed: [body(1, { faceCount: 5 })] }));
  check("faces lost, with both counts", codes(lost) === "faces_lost" && lost[0]!.message.includes("6 before, 5 after"), JSON.stringify(lost));

  const same = blendWarnings(1, 4, true, before, result({ changed: [body(1, { faceCount: 6 })] }));
  check("as many faces as before, but four edges treated: the neighbours are gone", codes(same) === "faces_lost", codes(same));

  const larger = { min: [0, 0, 0], max: [40, 40, 41] } as BodyInfo["boundsMm"];
  const grown = blendWarnings(1, 1, true, before, result({ changed: [body(1, { faceCount: 7, boundsMm: larger })] }));
  check("a body that grew", codes(grown) === "bounds_grown", codes(grown));

  const concave = blendWarnings(1, 1, false, before, result({ changed: [body(1, { faceCount: 7, boundsMm: larger })] }));
  check("growth is not said when an edge is not convex", concave.length === 0, codes(concave));

  const spline = blendWarnings(1, 1, true, before, result({ changed: [body(1, { faceCount: 7, boundsMm: larger, boundsApproximate: true })] }));
  check("nor of approximate bounds", spline.length === 0, codes(spline));

  const noise = { min: [0, 0, 0], max: [40, 40, 40.0001] } as BodyInfo["boundsMm"];
  const still = blendWarnings(1, 1, true, before, result({ changed: [body(1, { faceCount: 7, boundsMm: noise })] }));
  check("noise of the bounds is no growth", still.length === 0, codes(still));
}

{
  console.log("[the kernel's check]");
  const checks = checkWarnings([
    { id: 1, type: "Solid", valid: true, faultCodes: [] },
    { id: 2, type: "Solid", valid: false, faultCodes: [13808] },
  ]);
  check("only the invalid body, with its code", codes(checks) === "invalid" && checks[0]!.message.includes("13808"));
}

{
  console.log("[when to search]");
  check("a kernel refusal", isKernelRefusal("Plasticity command failed: Error: Operation Blend failed at PK_BODY_fix_blends with error `16065`."));
  check("not a stale id", !isKernelRefusal("Plasticity command failed: Error: Stale or unknown edge id: 5e3 (re-read get_body_topology)"));
  check("not an unknown body", !isKernelRefusal("Plasticity command failed: Error: Unknown body id: 7"));

  const trial = (faceCount: number, faultCodes: number[] = [], passed = true): Trial => ({
    passed, bodies: [{ faceCount, faultCodes, boundsMm: { min: [0, 0, 0], max: [1, 1, 1] } }],
  });
  check("a good blend", goodBlend(trial(10), body(1), 4));
  check("not one that swallowed faces", !goodBlend(trial(6), body(1), 4));
  check("not an invalid one", !goodBlend(trial(10, [13816]), body(1), 4));
  check("a union in one piece", goodBoolean(trial(10), "union", 1));
  const two: Trial = { passed: true, bodies: [...trial(6).bodies, ...trial(6).bodies] };
  check("not a union that stays in two", !goodBoolean(two, "union", 1));
  check("a difference may leave two", goodBoolean(two, "difference", 1));
}

{
  console.log("[search: size]");
  const asked: Array<[number, number]> = [];
  const upTo = (limit: number) => async (size: number, ids: string[]) => { asked.push([size, ids.length]); return size <= limit; };
  const found = await nextBlendStep("radius", 25, ["a", "b"], upTo(3.7));
  const size = Number(/radius ([\d.]+) mm/.exec(found)?.[1]);
  check("close below the limit", size <= 3.7 && size > 3.3, found);
  check("the size named was tried", asked.some(([s]) => s === size));
  check("the line begins with Next", found.startsWith("Next: "));

  const one = await nextBlendStep("distance", 2, ["a", "b", "c"], async (_s, ids) => ids.length === 1 && ids[0] !== "b");
  check("names the edge in the way", one.includes("by themselves at 2 mm: b."), one);
  const groups = await nextBlendStep("radius", 2, ["a", "b"], async (_s, ids) => ids.length === 1);
  check("each by itself: treat in groups", groups.includes("in groups"), groups);
  const single = await nextBlendStep("radius", 2, ["a"], async () => false);
  check("one edge that takes nothing", single.includes("takes no radius"), single);

  let clock = 0;
  const slow = await nextBlendStep("radius", 25, ["a"], async () => { clock += 4000; return false; }, 10_000, () => clock);
  check("out of time: says so, after the attempt that ran", slow.includes("cut short") && clock === 12_000, `${slow} (${clock})`);
  clock = 0;
  const partly = await nextBlendStep("radius", 25, ["a", "b"], async (s) => { clock += 4000; return s < 13; }, 10_000, () => clock);
  check("out of time after a find: the find is named", partly.includes("passes"), partly);
}

{
  console.log("[search: shift]");
  const tried: Vec3[] = [];
  const down = await nextBooleanStep(async (v) => { tried.push(v); return v[2] === -0.005; });
  check("the shift found", down.includes("[0, 0, -0.005]") && down.includes("nothing was moved"), down);
  check("smaller shifts first", tried.slice(0, 6).every((v) => Math.hypot(...v) === 0.002));
  const none = await nextBooleanStep(async () => false);
  check("none helps", none.includes("no small shift"), none);
  let clock = 0;
  const slow = await nextBooleanStep(async () => { clock += 6000; return false; }, 10_000, () => clock);
  check("out of time", slow.includes("cut short") && clock === 12_000, slow);
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll feedback checks passed.");
