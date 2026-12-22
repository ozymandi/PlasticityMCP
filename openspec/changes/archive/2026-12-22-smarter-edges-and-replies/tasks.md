# Tasks

Every live check runs in an Untitled document that is empty or holds only the default cube, as `smoke:native` demands, and gives the document back as it was. The live groups run one after another, since there is one Plasticity window; the tests without Plasticity can run side by side.

## 1. Trial in the running Plasticity 26.1.3

- [x] 1.1 The sign of convexity: read `EvalFaceNormal` and `GetPointAndTangent` on the edges of a box, a pocket, a through hole, a boss, an open Sheet and a body read back from STEP; verified by a table of expected against computed signs in `docs/edges-and-replies-spike.md`, with every disagreement named
- [x] 1.2 A trial run without a commit: `FilletShellFactory` (fillet and chamfer) and `BooleanFactory` calculated and cancelled, once for a size that passes and once for one that is refused; verified by the spike page saying what each returns, whether the result can be checked, and by equal bodies, versions, undo depth, redo depth, selection and backup before and after, with no toast on a screenshot
- [x] 1.3 A shift of the tools inside a trial run, without moving the body in the document; verified by the spike page naming the way that works, or that none does
- [x] 1.4 The cost of `Check()` on bodies of about 10, 100 and 300 faces, five runs each; verified by the times in the spike page
- [x] 1.5 Framing a place by target and zoom, from the front and isometrically, on the near side of a large body; verified by two screenshots looked at, and the measured size of the frame written in the spike page
- [x] 1.6 The verdicts put to the designer. If 1.2 or 1.3 leaves a trace, or the check takes more than two seconds on 300 faces, the designer's word is waited for before group 3 or 5; verified by the answer written into `task.md`

## 2. Choosing edges

- [x] 2.1 `convexity` for every edge in `READ_TOPOLOGY`, and in `EdgeInfo`; verified by a new `edges` smoke group: box with a pocket, filleted box, open Sheet (scenarios of "Convexity of an edge")
- [x] 2.2 One function that applies a choice (`convexity`, `minLength`, `kinds`, `box`, `near`, `run`) to a topology and counts what each condition left; verified by a new `src/edges.test.ts`, without Plasticity, on recorded topologies: a rounded plate, a plain box, a closed circle; a place where two edges continue is built by hand. The test is added to `npm test`
- [x] 2.3 The filters in `get_body_topology`: schema, description, refusals; verified by the `edges` smoke group and by a check that a call with the old arguments lists the same faces and edges
- [x] 2.4 `edges` in `fillet` and `chamfer`: excluded with `edgeIds` and `vertexIds`, refused for curves, smooth edges left out and counted, edges taken named, an empty choice refused; verified by the `edges` smoke group, with the undo depth unchanged after each refusal
- [x] 2.5 `mcp-server/README.md` and `docs/coverage.md` (the line that there is no filter by convexity goes); verified by reading both against the schemas

## 3. Warnings

- [x] 3.1 Warnings worked out from the state before and after - nothing changed, tool left over, target in pieces, faces lost, bounds grown - as a function without Plasticity; verified by `src/feedback.test.ts` with a case for each warning and a clean case for each that stays silent. The test is added to `npm test`
- [x] 3.2 The kernel's check of changed Solids and Sheets after `boolean`, `fillet` and `chamfer`, in the same queue entry, and its own failure as a warning; verified by a new `feedback` smoke group: an ordinary fillet without `warnings`, a floating tool, a bar cut in two, and a result that `check_bodies` calls invalid. (The plan asked for an over-wide fillet at a narrow end. 465 blends tried gave no invalid body, so the test uses a difference of two nearly equal rounded blocks; the check is the same code for all three operations. See `docs/edges-and-replies-spike.md`, 5)
- [x] 3.3 `warnings` in the three tools' descriptions and in `mcp-server/README.md`; verified by `npm test` and by reading

## 4. Framing a place

- [x] 4.1 `at` and `half` in `set_view`: schema, refusals, camera; verified by a `place` smoke group that compares the camera's target and visible size with what was asked, for front, top and a free direction, and by two screenshots looked at
- [x] 4.2 The description of `set_view`, `mcp-server/README.md` and `docs/coverage.md`; verified by reading

## 5. The next step after a refusal

Begun only after 1.6 allows it.

- [x] 5.1 The search as a function that is given a way to try a candidate: sizes by halving and narrowing, edges one by one, shifts along six directions, the time limit; verified by cases in `src/feedback.test.ts` with a stand-in for the kernel, among them a search that runs out of time
- [x] 5.2 The trial run by the way found in 1.2, and the search joined to a refused `fillet` and `chamfer`, with the `Next:` line after Plasticity's own words and no search for wrong arguments or stale ids; verified by the `feedback` smoke group: a radius too large on a thin plate, the named radius then passing, and equal bodies, versions, undo and redo depth and selection before and after the refusal
- [x] 5.3 The same for a refused `boolean` by the way found in 1.3; verified by the same group on a pair of bodies refused by a hair. If no such pair can be made on Parasolid, that is written into the spike page and put to the designer before the code is kept
- [x] 5.4 The three tools' descriptions, `mcp-server/README.md` and `docs/coverage.md` (toasts, limits of the search); verified by reading

## 6. Rules

- [x] 6.1 `skills/plasticity-mcp/SKILL.md`: edges by meaning, warnings and `Next:`, looking at a place close; lines that these make untrue are corrected; the version goes up. Verified by reading the skill against the specs of this change
- [x] 6.2 The same in `guide.ts` (`edges`, `merge`, `pitfalls`, the short rules); verified by `npm test`: the short rules under 3000 characters, only real tool names

## 7. Integration

- [x] 7.1 `npm run typecheck`, `npm run build`, every test of `npm test`, the full `npm run smoke:native` and `openspec validate smarter-edges-and-replies --strict` all pass. (The full run skipped the `document` group, which needs the startup document; run by itself it passed after a Windows dialog was closed by hand. See `task.md`)
- [x] 7.2 One part built through MCP with the new ways only - a bracket with a pocket, a boss united to it, every outer edge treated - and the size of its replies compared with the same part built by listings; verified by both numbers and a close picture of the junction in `docs/edges-and-replies-spike.md`
- [x] 7.3 `task.md`: what was done, the next step, open questions; verified by reading

## Workflow follow-up

- Archive the change with `/opsx:archive` after the designer accepts it.
- Commit through a PR, as the other changes; the built server and the installed skill are brought up to date after the merge.
