# Proposal

## Why

The server has nearly every modelling command of Plasticity, but a model still spends most of its tokens and mistakes around them: it reads long topology listings to find the edges to round, it has to remember to check a body that a fillet silently spoiled, and a refusal gives it a kernel code and no way on. SecondSurface solved the same problems for its own kernel in November and December 2026 (selectors, notes in replies, refusals that name a size or a shift that passes, a snapshot of a place); this change brings those four ideas here.

## What Changes

- **Edges are chosen by what they are.** `get_body_topology` says for every edge whether it is convex, concave or smooth, and takes filters for convexity, for a least length, for the edge at a point and for the whole tangent run that edge belongs to. `fillet` and `chamfer` take the same choice directly (`edges`), so the usual case needs no listing at all. `edgeIds` and `vertexIds` work as before.
- **A result says when something is wrong with it.** `boolean`, `fillet` and `chamfer` check the bodies they changed and add `warnings` to the reply: an invalid body, a boolean that changed nothing or split its target, a fillet that swallowed faces or grew the body. Without anything to say the reply is as it was.
- **A refusal names the next step.** When `fillet` or `chamfer` is refused, the server looks, for a limited time, for a size that passes or for the edges that stop the call; when `boolean` is refused, for a shift of the tools of some thousandths of a millimetre with which it passes. It names what it found and changes nothing itself: no geometry, no undo step.
- **The camera frames a place.** `set_view` takes a point and half the size of the frame in millimetres, so a junction fills the picture instead of a few dozen pixels.
- The skill, `modelling_guide`, the README and `docs/coverage.md` say all this.

The change begins with a short trial in the running Plasticity 26.1.3: the sign of convexity, a trial run of a factory without an undo step or a red toast, the time a check takes on a heavy body, and framing a place. The search for a size and for a shift is built only if the trial run leaves no trace; if it does leave one, the finding is put to the designer first.

Not in this change: distance between two bodies, threads by a standard, generating the skill and the guide from one source, warnings for other operations than the three named, automatic retries with the value found.

## Capabilities

### New Capabilities

- `edge-selection`: choosing the edges of a body by convexity, length, place and tangent run, in the topology listing and in the operations that take edges.
- `operation-feedback`: what the reply of a modelling operation says beyond the bodies it changed: warnings about a doubtful result, and the next step after a refusal.

### Modified Capabilities

- `viewport-display`: a requirement is added for framing a place given by a point and a size.
- `modelling-guidance`: a requirement is added that the rules teach choosing edges by meaning, reading warnings and refusals, and looking at a place close.

## Impact

- `mcp-server/src/native/solids.ts` (reading topology, fillet, chamfer, boolean), `measure.ts` (the check), `view.ts`, `core.ts` / `snippets.ts` (a trial run beside the command wrapper), `types.ts`.
- `mcp-server/src/tools/solids.ts`, `view.ts`, `guide.ts`: schemas, descriptions, rules. All new parameters are optional and all new reply fields are additions; nothing is removed.
- `mcp-server/src/native-smoke.ts` and the tests that run without Plasticity.
- `skills/plasticity-mcp/SKILL.md`, `README.md`, `mcp-server/README.md`, `docs/coverage.md`.
- No new dependency. The server stays pinned to Plasticity 26.1.3.
