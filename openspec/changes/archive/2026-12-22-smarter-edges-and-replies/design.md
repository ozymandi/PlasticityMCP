# Design

## Context

See proposal.md - Why. What shapes the approach:

- `READ_TOPOLOGY` (`native/solids.ts`) reads every face and edge of a body inside the renderer; `filterTopology` then drops what the filter does not want, in Node. The only filters are a box and the curve kind.
- `measureContinuity` (`native/measure.ts`) already reads both face normals at one parameter of an edge (`EvalFaceNormal(t)` gives `faceNormal1` and `faceNormal2`), and an edge gives its point and tangent at a parameter (`GetPointAndTangent(t)`).
- The same method runs a native factory with `calculate()` and no command, so nothing gets into the history. Whether `FilletShellFactory` and `BooleanFactory` can be run that way on 26.1.3 is **not tried**. The 2023 source describes `update()` as a preview before `commit()`.
- Every operation goes through `mutate`, which reads the state before and after and reports the difference. `checkBodies` calls the kernel's own `Check()`.
- A command that fails shows a red toast in the window, and renderer memory grows with every operation (`docs/coverage.md`). A search made of ordinary commands would therefore be seen by the person and would cost a long session.
- The kernel binding gives no volume, so a boolean cannot be judged by it.
- The base rules of `modelling_guide` are held under 3000 characters by a test.

## Goals / Non-Goals

**Goals:**
- One description of a choice of edges, used by the listing and by the operations alike.
- Old calls give the same geometry and the same fields as before.
- A search after a refusal is bounded in time and leaves the document, the history and the window as they were.

**Non-Goals:**
- Selectors that are remembered and resolved again later. Plasticity has no journal to rebuild; a choice is resolved once, at the call.
- Choosing faces by meaning.
- Repairing anything by itself: the value found is named, the model decides.

## Decisions

**1. A trial first, with a written verdict.** Five questions are answered on the running 26.1.3 before the code of the groups that lean on them: which face `faceNormal1` belongs to relative to the edge's direction; whether the fillet, chamfer and boolean factories can be calculated without a commit, what they return and whether the returned body can be checked; whether that leaves the undo and redo stacks, the backup, the selection and the toasts untouched; what `Check()` costs on a body of several hundred faces; whether a place can be framed without the near plane cutting it. The verdicts go into `docs/edges-and-replies-spike.md`.
   - *Alternative:* build and find out. Refused: requirement "A refusal leaves no trace" stands or falls with one of the answers.

**2. Convexity comes from the two normals and the tangent.** At three places along the edge the sign of `(n1 × n2) · tangent` tells convex from concave, once the trial has fixed which face is which. Below the kernel's own tangency tolerance the edge is `smooth`. Where the places disagree the edge is `mixed`; an edge with one face is `open`. It is worked out in the renderer, in the same pass that reads the edge.
   - *Alternative:* a point a little inside the angle tested against the body. It needs a point-in-body call that is not known to exist here.
   - *Alternative:* the native convexity codes of Remove Fillets. They choose fillet faces, not sharp edges.

**3. One shape of a choice.** `{ convexity, minLength, kinds, box, near, run }`, all optional, at least one given; conditions are joined by "and", then `run` widens the result. In `fillet` and `chamfer` it is the parameter `edges`, which excludes `edgeIds` and `vertexIds`. In `get_body_topology` the new fields stand beside `box` and `kinds`, where they are today. Both go through one function in Node, tested without Plasticity on recorded topologies.
   - *Alternative:* a separate tool `find_edges`. Refused: one more call and one more tool for what the listing already does.

**4. A choice never falls back.** Nothing found is a refusal that says how many edges each condition left. `near` takes the edge the point lies on within 0.01 mm and never the nearest one. An operation leaves smooth edges out of a choice, since they cannot be rounded, and says how many. The reply names the edges taken.
   - *Why:* a wrong edge rounded silently costs more than a second call.

**5. The run follows tangents.** From each chosen edge the walk goes over the end to an edge of the same body that starts there in the same direction, within the tangency tolerance. It ends at a corner, or where more than one edge continues. Closed edges are their own run.

**6. Warnings are made in Node from the state before and after.** `mutate` already holds both. The kernel's check is one more call, for the changed Solids and Sheets only, and is part of the same queue entry so nothing can come between. Curves are not checked. A warning has a `code`, the body and a sentence. The field is absent when there is none. If the check itself fails, that is a warning too, not a failed operation, since the geometry is already changed.
   - A fillet of convex edges cannot make a body larger, so grown bounds are a sign of the "oversized fillet" pitfall. It is not said for bodies with approximate bounds, which grow without a fault.
   - *Alternative:* undo an invalid result automatically. Refused: it would hide the shape from the person and touch the history unasked.

**7. The search after a refusal runs the factory without committing.** Only for errors of the kernel, never for wrong arguments or stale ids. A candidate counts only if it is calculated and passes the check.
   - *Fillet and chamfer:* sizes below the asked one by halving, then the interval narrowed; if none passes, the edges one by one at the asked size, to name the ones that stop the call.
   - *Boolean:* shifts of the tools by 0.002, 0.005 and 0.01 mm along the six axis directions, on a copy of the geometry and not on the body in the document. If the trial finds no way to shift without touching the document, this part goes to the designer with the finding.
   - A limit of 10 s in all, looked at between candidates; when it ends the reply says that the search was cut short.
   - The reply keeps the native error first and adds one line beginning `Next:`.
   - *Alternative:* commit and undo. It would leave a redo entry and wipe the one that was there, and each failure would show a toast. Not taken without the designer's word.

**8. A place is framed by the shorter side.** `at` and `half` go together: the point is at the middle of the picture and the shorter side of the viewport shows twice `half`. They exclude `ids`, and `fit` has no meaning with them. The same code sets the target and the zoom; only the radius and the margin differ.

**9. The rules change in one go with the tools.** The skill and `guide.ts` get the same facts; the short rules stay under their limit by replacing the lines on checking by hand, not by adding to them.

**10. What the trial settled** (`docs/edges-and-replies-spike.md`).
   - A trial run is `update()` and `cancel()`, never `calculate()` alone, which changes the body of the document outside the history.
   - The tools of a boolean are shifted by the factory's own `move`, changed in place.
   - A boolean whose tools all miss the target is refused by Plasticity itself, so its tools are named after `Next:` and not in a warning.
   - An oversized fillet can leave as many faces as there were. The warning therefore expects one new face for each edge treated, and a size counts as found only when it would give no such warning.
   - A refused command clears the selection by itself. For the three operations it is given back.
   - The check costs 10 ms at 306 faces, so there is no option to leave it out.

## Risks / Trade-offs

- [The factories cannot be calculated without a trace] → Group 5 is not begun; the designer chooses between leaving it out and commit-and-undo. Groups 2 to 4 do not depend on it.
- [The sign of convexity is unreliable on imported or reversed bodies] → tested on a box, a pocket, a hole, a boss, an imported STEP body and an open Sheet; where the places disagree the answer is `mixed`, never a guess.
- [The check slows every boolean on heavy bodies] → measured in the trial; above two seconds on a body of 300 faces the finding is put to the designer before group 3 is built.
- [A factory left calculated but not committed leaves preview geometry in the window] → each trial run is cancelled and the scene is compared before and after in the smoke test.
- [Warnings that are often wrong teach a model to ignore them] → few codes, each tied to a fact in the reply; the smoke test has a clean case for each that must stay silent.
- [A size named by the search is right for the kernel and wrong for the design] → the line says "passes", not "use".

## Migration Plan

All parameters are optional and all fields are additions, so clients need no change. The server Claude runs is built in `C:\Projects\PlasticityMCP`; the new tools appear after a build there and a restart of the client. Going back is the previous build.
