# PlasticityMCP — Task

## Goal

Build an MCP server that lets an LLM **generate and modify 3D geometry** inside Plasticity (v2026.1 / 26.1.x) on the local machine.

## Context

- Plasticity is open-source (https://github.com/nkallen/plasticity), TypeScript + Electron, C3D geometric kernel.
- **Plasticity already runs a built-in WebSocket server** used by the official Blender bridge (https://github.com/nkallen/plasticity-blender-addon). This is a major shortcut — we do NOT need to fork to read the scene or push meshes.
- Architecture inside Plasticity: `CommandExecutor` runs `Command` objects against a `GeometryDatabase`. 50+ built-in commands.
- Internal use only for now (no public release, license review deferred).
- Target version: **2026.1.x** (currently installed: 26.1.2 → 26.1.3 available).

## Existing Plasticity WebSocket protocol (from Blender addon)

**Client → Plasticity:**
- `HANDSHAKE_1`
- `LIST_ALL_1`, `LIST_VISIBLE_1`
- `SUBSCRIBE_ALL_1`, `UNSUBSCRIBE_ALL_1`, `SUBSCRIBE_SOME_1`
- `REFACET_SOME_1` (request retessellation at given quality)
- `PUT_SOME_1` ← **uploads mesh data into Plasticity**

**Plasticity → Client (events / responses):**
- `TRANSACTION_1`, `ADD_1`, `UPDATE_1`, `DELETE_1`, `MOVE_1`, `ATTRIBUTE_1`
- `NEW_VERSION_1`, `NEW_FILE_1`
- `LIST_ALL_1`, `LIST_SOME_1`, `LIST_VISIBLE_1`, `REFACET_SOME_1`, `PUT_SOME_1`, `HANDSHAKE_1`

**What this gives us out of the box:**
- ✅ Read full scene graph
- ✅ Subscribe to live changes
- ✅ Push mesh objects into Plasticity (facet data)

**What it does NOT give us:**
- ❌ Invoke CAD commands (Extrude, Fillet, Boolean Union, etc.) — these go through `CommandExecutor`, not exposed to WS

## Architecture (revised)

```
LLM (Claude) ──stdio──> MCP server (Node/TS) ──WS──> Plasticity
                                                ├─ Phase A: existing protocol (no fork)
                                                └─ Phase B: forked + extended opcodes (CAD ops)
```

## Phases (revised after Phase 2 recon — see docs/architecture.md)

| # | Phase | Status | Deliverable / Notes |
|---|-------|--------|---------------------|
| 0 | **Recon WS protocol** | ✅ Done (~2 h) | Full opcode spec from blender-addon source → `docs/ws-protocol.md` |
| 1 | **MCP MVP — read/subscribe/refacet/(push-mesh)** | ✅ Done (~3 h) | Verified live against Plasticity 26.1.2. `push_mesh` wired but server-rejected: 26.1.2 does not advertise `PUT_SOME_1`. |
| 2 | **Recon CommandExecutor** | ✅ Done (~1 h) | **Critical finding:** OSS repo frozen at v1.4-era (2023); current 26.x binary is closed-source. Tags v26.x point at 2023 commit. **Phase 3 fork is dead** — see `docs/architecture.md`. Captured Command/Factory pattern as reference for future paths. |
| 3 | ~~**Bridge patch (fork)**~~ | ❌ **Dead** | OSS source too stale to fork against. |
| **Replan** | See architecture.md | — | Six paths analysed (A-F); recommend Path A check first, then Path D spike. |

## Active path (post-recon, post-Path-D verification)

### Verification matrix (all done 2026-04-28)

| Probe | Result |
|-------|--------|
| Update to 26.1.3 + smoke test for `PUT_SOME_1` | ❌ Same 13 opcodes; 26.1.3 source-zip is byte-identical to 2023 OSS snapshot |
| `--remote-debugging-port=9222` flag | ❌ Process accepts the flag but Electron strips CDP; port 9222 not listening |
| `resources/app/` packed as `.asar`? | ❌ Unpacked — but only loader stub. Real code in `index.compiled/index.jsc` (12 MB **bytenode V8 bytecode**) |
| `window.editor` / `window.cmd` / `window.THREE` | ❌ All `undefined` — debug exports stripped from commercial build |
| `globalThis` non-enumerable properties | ❌ Only `IDBDatabase`, `openDatabase`, `__THREE__` (THREE.js dev hook = version string) |
| F12 → DevTools | ✅ Opens, but with no handles to app internals |

**Conclusion:** Plasticity 26.x is **deliberately, multi-layer locked**. Every modification path we tried was closed by design. The dev has invested significantly in this — it's policy, not oversight.

### Surviving paths

| Path | Verdict |
|------|---------|
| **B. Feature request → official `EXEC_COMMAND_1` opcode** | Submit at plasticity.canny.io. Draft in `docs/feature-request.md`. Long timescale, but the only **clean** path to real CAD generation. |
| **F. UI automation via Windows-MCP** | Works today, very fragile. Separate project — not really "MCP for Plasticity" but "automate any Windows app". Pursue only if Path B stalls and writes are critical. |
| **Phase 1 read-only MVP** | Already shipped and useful: live scene read, subscribe, refacet. Real value for "AI as observer/commenter". |

### Recommended posture

**Ship Phase 1 as the MVP today.** File the feature request. Re-evaluate when (a) Plasticity dev responds, (b) PUT_SOME_1 appears in a future build, or (c) we decide we want UI-automation badly enough.

**Phases 4–7 are parked** until a write path opens.

## Re-check 2026-10-04 — write path is OPEN (unofficially)

**Status:** recon + spike passed; native stage 1 implemented and verified live (see "Native stage 1" below).

### Official side — nothing changed

| Probe | Result |
|-------|--------|
| Newest release | **26.1.4** (2026-08-14), empty release notes. Installed here: 26.1.3. |
| Official scripting / API / MCP / `EXEC_COMMAND` opcode | ❌ None. Docs "What's new" still ends at 2026.1. |
| OSS repo `nkallen/plasticity` | ❌ Still the frozen 2023 snapshot, tags only. |
| Blender addon | No commits since 2026-04-10. |

### Third-party side — Path D (CDP) was solved by others in September 2026

| Repo | Target | Notes |
|------|--------|-------|
| `te9no/plasticity-mcp` (2026-09-09) | Windows, Plasticity **25.3.0** | **Fork of this repo** (carries our task.md / docs). 37 native CAD tools. On 25.3.0 the plain `--remote-debugging-port` flag still works. |
| `Mesteriis/plasticity-mcp` v0.2.1 (2026-09-28, MIT) | macOS arm64, Plasticity **26.1.3** | 116 tools (box/sphere/cylinder, boolean, fillet, extrude, move/rotate/scale, STEP import/export, screenshots, undo/redo). |
| `Sparrow51/PlasiticityMCP_Mac2Win_Port` (2026-09-28) | **Windows, 26.1.3** | Port of Mesteriis. 0 stars, 2 commits — unverified by us. |

### The two things our April recon missed

1. **CDP port:** 26.x strips `--remote-debugging-port`, but does NOT block the Node main-process inspector. Launch with `--inspect-brk=127.0.0.1:9229`, attach, and before app code runs evaluate: neutralise `app.commandLine.removeSwitch` for `remote-debugging-port` + `appendSwitch('remote-debugging-port', '9223')`, then resume. Renderer CDP comes up on loopback. No files patched, nothing re-signed.
2. **Editor handle:** `window.editor` is indeed stripped, but the editor and Factory classes are reachable through **closure scopes**: evaluate the `command-log.handleCommandStarted` callback, walk `[[Scopes]]` via `Runtime.getProperties`, then `Runtime.callFunctionOn`. Commands run via `editor.exec` + `factory.commit()` → native B-Rep, native Undo/Redo.

Version notes: on 26.1.3 geometry lives in `editor.geo.geometryModel` (not `editor.db.items` as on 25.3); `FaceExtrudeFactory` is gone, use `ExtrudeFactory`. Internal units are metres.

### Caveats

- Unofficial, against internal APIs — pinned per version; any update can break it or close the inspector hole. **Do not update to 26.1.4 until verified.**
- Plasticity must be started through the launcher (a running instance has to be closed and relaunched).
- Dev clearly strips debug access on purpose → ToS / goodwill risk if published; fine for internal use.

### Spike result — ✅ PASSED on this machine (2026-10-04, Windows, 26.1.3, Electron 26.6.9)

Read-only probe, no scene mutation, no files patched.

| Step | Result |
|------|--------|
| Launch `app-26.1.3\Plasticity.exe --inspect-brk=127.0.0.1:9229` | ✅ Main inspector up, paused at `electron/js2c/browser_init` |
| Startup hook (neutralise `removeSwitch`, append `remote-debugging-port=9223`) | ✅ Accepted |
| Renderer CDP on `127.0.0.1:9223` | ✅ Target `…/renderer/app_window/index.html` |
| `document.querySelector('command-log').handleCommandStarted` → `[[Scopes]]` | ✅ Scope 0 holds `editor` (class `Editor`) |
| `editor` surface | ✅ `exec`, `undo`, `geo.geometryModel`, `db`, `history`, `selection`, `executor`; **176 commands** in `editor.commands` |
| App-module closure (scope 1) | ✅ 5123 bindings, **182 `*Factory` classes** by name (Boolean, Extrude, Fillet*, Curve, ExportCad, ExchangeImport, …) |

Gotchas found:
- Function source is hidden (bytecode) — `description` is zero-width chars, so classes must be found by **binding name**, not by source text.
- Scope 1 `Runtime.getProperties` response is large: Node's built-in `WebSocket` drops the connection (1006); the `ws` package handles it.
- Never enumerate the `Global` scope.

### Decision (Designer, 2026-10-04)

**Path (b):** port the technique into our own `mcp-server` and grow the tool set block by block. Server is **pinned to 26.1.3** — any other version is refused.

## Native stage 1 — ✅ Done (2026-10-04, ~3 h)

New in `mcp-server/src/`: `cdp.ts` (CDP client on `ws`), `launcher.ts` (`--inspect-brk` launch, never closes a running instance), `native.ts` (editor/Factory discovery, serialized command execution), `native-smoke.ts` (`npm run smoke:native`).

New MCP tools (the 9 WS tools are untouched): `native_launch`, `native_connect`, `native_status`, `create_box`, `create_sphere`, `create_cylinder`, `undo`, `redo`. Input units are mm; mutating tools return created bodies (stable id, type, name, bounds) and removed ids.

Verified live on 26.1.3 in an Untitled document:
- `smoke:native` passes: box / sphere / cylinder (+Z and +X axis) bounds exact, Undo/Redo, document returned to baseline.
- Built stdio server exercised end to end (tool list, not-connected error, zod validation errors, create → undo → redo → undo).

Findings:
- A new document is **not empty** — it holds a default 1000 mm cube (stable id 1).
- Command pattern: `new editor.commands.XCommand(editor)`, override `execute`, `new Factory(editor).resource(command)`, `factory.commit()`, run via `editor.exec`. Errors inside `execute` are swallowed by the executor and must be captured manually.
- Factories used: `ThreePointBoxFactory` (p1–p4), `PossiblyBooleanSphereFactory` (center, radius), `PossiblyBooleanCylinderFactory` (`center` = **base** cap centre, orientation quaternion, radius, height).
- Bodies: `editor.geo.geometryModel` → `db.lookupStableId(versionId)`, bounds via `item.model.FindBox()` (metres).

**Not verified:** the cold-start path of `launcher.ts` (Plasticity closed → `native_launch`). The same logic passed in the spike script, but the TypeScript version has only run against an already-launched instance. *(closed 2026-10-04 — see "Verification debt closed")*

Committed as `f9642f0` on branch `native-stage-1`.

## Native block 1 — scene — ✅ Done (2026-10-04, ~1.5 h)

New tools: `list_bodies`, `get_selection`, `select_bodies`, `delete_bodies`, `rename_body` (22 tools total). Body records now also carry `faceCount`, `edgeCount`, `visible`, `locked`, `selected`.

Verified live on 26.1.3 (Untitled): `smoke:native` extended and passing (topology counts, rename + Undo, select / get_selection, unknown id rejected without touching the selection, clear selection, delete + Undo); built stdio server exercised end to end incl. validation errors.

Findings:
- `editor.selection.selected.add(view)` works for Solid and Wire alike; `selected.has(view)` and `selected.items` read it back. Selection changes are not undo steps.
- Delete = select + native `DeleteCommand`. Rename = `db.nodes.setName` wrapped in a carrier command (`GroupSelectedCommand` with replaced `execute`) so it lands in history.
- Sketch curves produce extra Wire fragments without a stable id — they are filtered out of all listings.
- Renderer errors carry a stack trace; only the first line is returned to the client.

**Not verified:** delete / rename on a Wire or Sheet (only selection of a Wire was probed); cold start of `launcher.ts` (still pending from stage 1). *(closed 2026-10-04 — see "Verification debt closed")*

`smoke:native` guard relaxed: runs in an "Untitled" document that is either pristine or has no bodies.

Committed as `7d66476` on branch `native-stage-1`.

## Native block 2 — transforms — ✅ Done (2026-10-04, ~1 h)

New tools: `move_bodies`, `rotate_bodies`, `scale_bodies` (25 tools total). Mutation results gained a `changed` list (bodies that kept their id but differ), since transforms preserve stable ids.

Designer's decision: default `pivot` for rotate / scale = **centre of the bodies' combined bounding box** (computed from the state read just before the command).

Verified live on 26.1.3 (Untitled): `smoke:native` extended and passing — move, rotate 90° about Z with default and explicit pivot, uniform ×2 and non-uniform [2, 1, 0.5] scale, Undo after each, two bodies at once, unknown id rejected. Built stdio server exercised end to end incl. validation errors (zero axis, negative factor, empty ids).

Findings:
- Factories / commands: `MoveItemAndEmptyFactory` + `MoveItemCommand` (`items`, `move`), `RotateItemAndEmptyFactory` + `RotateItemCommand` (`items`, `pivot`, `rotation` quaternion — set it directly, not via `axis`), `ProjectingScaleItemAndEmptyFactory` + `ScaleItemCommand` (`items`, `pivot`, `scale`).
- Stable ids survive all three transforms and their Undo.

**Not verified:** transforms on Wire / Sheet bodies; cold start of `launcher.ts` (still pending from stage 1). *(closed 2026-10-04 — see "Verification debt closed")*

Committed as `34e1f15` on branch `native-stage-1`.

## Native block 3 — topology, boolean, fillet, chamfer, extrude — ✅ Done (2026-10-04, ~2.5 h)

New tools: `get_body_topology`, `boolean`, `fillet_edges`, `chamfer_edges` (added on Designer's request), `extrude_faces` (30 tools total).

Verified live on 26.1.3 (Untitled): `smoke:native` extended and passing — box / cylinder topology, difference / union / intersection (incl. `keepTools`), fillet (4 cylinder faces r = 2), chamfer (4 planar faces), extrude +5 / −4, stale ids rejected, Undo after each. Built stdio server exercised end to end as a chain (drill hole → fillet → extrude top) incl. validation errors.

Findings:
- Face / edge ids look like `39f1775` / `39e1771` (prefix = body version). **Every change to a body renames all of them**; Undo brings the old ids back. Stale ids are rejected with an explicit message.
- Topology: `item.model.GetFaces()` / `GetEdges()` joined to `view.high.faces|edges` by `entityId`.
- Boolean codes confirmed live: 15901 intersection, 15902 difference, 15903 union (`BooleanFactory`: `targets`, `tools`, `operationType`, `keepTools`). Target keeps its id.
- Fillet and chamfer share `FilletShellFactory` (`shell`, `edges`, `distance`): positive = fillet, negative = chamfer.
- `ExtrudeFactory` with only `faces` creates a **separate new Solid**. Setting `factory.targets = [view]` makes it a true push / pull: positive distance unions outward, negative cuts in; the body keeps its id.
- **An oversized fillet does not fail** — radius 30 on a 40 × 30 plate silently produced a different, smaller shape. The tool cannot detect this; the caller has to check the returned bounds.

Scope decisions: extrude covers faces of a body only; extruding a profile from a curve moves to block 4.

**Not verified:** these operations on Sheet bodies; multi-target booleans; cold start of `launcher.ts` (still pending from stage 1). *(closed 2026-10-04 — see "Verification debt closed")*

## Verification debt closed (2026-10-04, ~1.5 h)

All "Not verified" items from stage 1 and blocks 1–3 were checked live on 26.1.3.

| Item | Result |
|------|--------|
| Cold start (`launcher.ts`, Plasticity closed → launch → full `smoke:native`) | ✅ Passes — after one fix (below) |
| Wire: select, rename, move, rotate, scale, delete (+ Undo) | ✅ All work; `get_body_topology` rejects a Wire with a clear message |
| Sheet: topology, rename, move, rotate, scale, fillet, chamfer, delete | ✅ All work |
| Sheet: `extrude_faces` | ❌ → ✅ Failed with `PK_ERROR_boolean_failure`; fixed (below) |
| Boolean with Sheets | Solid target / Sheet tool `difference` **splits** the solid (one body changed + one created). Sheet target / Solid tool: `difference` and `intersection` work, `union` fails with a native error (propagated as is) |
| Boolean with two targets and two tools | ✅ Works; now in `smoke:native` |

Fixes made:
- **Connect during load.** After a cold start the CDP target appears before the app has loaded (title still `index.html`). `native_connect` now waits (up to 40 s) for the command log, `editor.windowLoaded`, and a real document title.
- **`extrude_faces` on a Sheet.** A Sheet cannot be the boolean target of an extrusion. For a Sheet the tool now extrudes without a target: the result is a **new Solid** (in `created`), the Sheet stays.
- **Stale crash-recovery backup.** Plasticity rewrites `%TEMP%\plasticityackup.production.plasticity` after each history change but **skips the write while the previous one is still running**. Rapid back-to-back operations (as an MCP client issues them) left a stale backup, and Plasticity restores that backup into "Untitled" on the next start — the cold-start run came up with three bodies from an earlier smoke run. Every mutation now waits for `editor.backup.isBusy` to clear first. Verified: backup file matches the final state after `smoke:native` and after the stdio chain.
- **`smoke:native` guard.** An Untitled document can hold restored unsaved work, so "untitled with no history" was not a safe test for disposability. The smoke now runs only if the document is empty or holds just the default 1 m cube.

Wire / Sheet checks were one-off probes (the public tools cannot create curves or sheets yet); permanent `smoke:native` coverage for them comes with block 4.

**Still not verified:** the refusal path of `native_launch` when Plasticity is running *without* native access (needs a normally started instance).

Block 3 and the debt-closure fixes are committed on branch `native-stage-1`. The MCP client must be restarted to see the new tools.

## Native block 4 — curves and profile extrusion — ✅ Done (2026-10-04, ~2 h)

New tools: `create_polyline`, `create_spline`, `create_circle`, `extrude_profile` (34 tools total).

Verified live on 26.1.3 (Untitled): `smoke:native` extended and passing — open / closed polyline, spline, circle (default and +X normal), rectangle profile → 6-face Solid, circle → cylinder, open polyline → 2-face Sheet, nested profile refused, non-planar closed curve refused, Solid refused as a profile, Undo throughout. Built stdio server exercised end to end (triangle → prism, circle → rod → fillet) incl. validation errors.

The one-off Wire / Sheet probes from the debt closure are now permanent `smoke:native` checks: move and delete a curve, topology rejects a curve, fillet on a Sheet, `extrude_faces` on a Sheet, delete a Sheet.

Findings:
- Curves: `CurveFactory` + `CurveCommand` (`points`, `type` = `CurveType.Polyline | NURBS`, `closed`); circle: `CenterCircleFactory` + `CenterCircleCommand` (`center`, `orientation` quaternion, `point` on the circle). A spline interpolates its points.
- Plasticity builds `SketchIsland` items with `Region`s automatically from the closed curves of a plane; nested / overlapping curves share one island. A Region does not say which curve it came from, and its bounding box comes from the display mesh (≈0.01 mm off for a circle).
- `extrude_profile` matches by bounding box: exactly one Region of the curve's plane may lie inside the curve's box and it must fill it (tolerance 1 % of the box diagonal). So a curve with another closed curve nested in it is refused, while the inner curve still extrudes.
- Closed planar curve → `factory.regions`; open curve → `factory.curves` (gives a Sheet). A closed non-planar curve fails `editor.curves.lookup` and is refused.
- Direction: positive distance follows the plane normal — +Z for XY-plane curves regardless of winding, +X for a circle created with normal +X. Not checked for curves in arbitrary planes built from points only; the tool description tells the caller to check the returned bounds.
- The profile curve is kept after extrusion.

**Not verified:** closed spline as a profile; direction for curves in arbitrary point-defined planes; the refusal path of `native_launch` when Plasticity runs without native access.

Block 4 is committed on branch `native-stage-1`. The MCP client must be restarted to see the new tools.

## Native block 5 — STEP, save, camera, screenshot — ✅ Done (2026-10-04, ~2.5 h)

New tools: `export_step`, `import_step`, `save_document`, `set_view` (added on Designer's request), `screenshot` (39 tools total). New module `files.ts` holds the file-safety rules.

Designer's decisions: `save_document` saves a **copy** (the open document keeps its file association); `set_view` included.

Verified live on 26.1.3 (Untitled): `smoke:native` extended and passing — STEP export (valid header, overwrite refused / allowed, relative path and wrong extension refused), STEP import round trip (same face count and bounds), save copy (valid file, document and title untouched), all seven views by camera direction, screenshot (PNG within the size cap, file matches). Built stdio server exercised end to end; screenshot arrives as MCP image content. Screenshots were inspected visually.

Findings:
- File tools: absolute paths only, extension check, no overwrite without `overwrite: true`; Plasticity writes to a staging folder in `%TEMP%`, the result is validated and only then copied to the target.
- Export: `ExportCadFactory` (`items`, `filePath`), no history entry. Import: `ExchangeImportFactory` inside `ImportCommand` (a closure binding, not in `editor.commands`), one undo step, 5 min timeout. **Imported bounds are slightly inflated** by import tolerance (box +0.00005 mm, cylinder ≈ +0.19 mm).
- Save: `editor.saver.save(path)` writes the file and leaves `document.filename` / window title alone.
- Views: `viewport.navigateToOrientation(n)` with right 0, back 1, top 2, left 3, front 4, bottom 5 (Z up, front looks along +Y). **Navigation is animated and its promise resolves early** — the tool waits until the camera pose stops changing. The six axis views put the viewport in an "aligned" state (view label, X-ray, construction plane); isometric via `orbitControls.setQuaternion` does not end it, so the tool calls `viewport.transitionFromAlignedView()`.
- Screenshot: `Page.captureScreenshot` clipped to the `plasticity-viewport` element (includes the viewport's overlay panels), scaled so the longest side is ≤ 1568 px (below the 2000 px limit that breaks many-image sessions). No focus stealing; a hidden / minimized window is reported as an error.
- **Errors thrown inside a native command show up as a red toast in the Plasticity window** (e.g. "Extrude — Body 74 is a Solid, not a curve"). Harmless, but the user sees every refused operation.
- `set_view` / `screenshot` act on the **first viewport** only; the camera is left where the last `set_view` put it (not part of the undo history).

**Not verified:** split (multi-viewport) layouts; importing STEP files from other CAD systems (only Plasticity's own export was round-tripped); the refusal path of `native_launch` when Plasticity runs without native access.

Block 5 is committed; branch `native-stage-1` is merged into `main` (fast-forward) and the root `README.md` is rewritten for the current state. The MCP client must be restarted to see the new tools.

### Agreed roadmap (blocks 1–5) is complete

## Native block 6 — revolve, sweep, loft — ✅ Done (2026-10-04, ~3.5 h)

Work is on branch `native-block-6` (`main` is published). Designer chose the **extended** parameter set.

New tools: `revolve_profile` (`axisOrigin`, `axis`, `angle`), `sweep_profile` (`twist`, `scale`), `loft_profiles` (`guideIds`, `closed`) — 42 tools total. `extrude_profile`'s region lookup moved into a shared `profileOf` snippet used by all four profile tools; `commandFunction` can now take the command class as a binding.

Verified live on 26.1.3 (Untitled), `smoke:native` extended and passing:
- Revolve: rectangle in the XZ plane 360° → 4-face ring, 90° → right-hand-rule sector, open line → Sheet, axis through the profile refused with a hint. This also closes the block 4 gap "profiles in point-defined vertical planes".
- Sweep: circle along a line → cylinder, around a mitred corner, `scale` 2 doubles the far end, `twist` 45° on a square, closed circular path → torus, path = profile and Solid-as-path refused.
- Loft: square → circle Solid, guide curve bulges the result, open lines → Sheet, closed loft of three open lines wraps around, mixed closed/open and single profile refused.

Findings:
- `RevolveFactory` and `SweepFactory` share the extrude-style profile inputs (`regions` for closed curves → Solid, `curves` for open → Sheet). Revolve: `origin`, `axis`, `degrees`. Sweep: `spine`, `twistDegrees`, `scale` (alignment Normal and Mitre corners left at their defaults).
- Solid loft: `RegionLoftFactory` + `LoftCommand` (`regions`, `guides`, `closed`). Sheet loft: `CurveLoftFactory` + `LoftEdgeCommand` (closure binding; `profiles`, `guides`, `closed`, `join = false`; reads the selection, so it is cleared first).
- A sweep profile drawn away from the path keeps its offset. A path lying in the profile's own plane and crossing it splits the profile's Region, so the profile is reported as ambiguous (message reworded: "other curves in the same plane cross it or lie inside it").
- **Kernel limits of Solid lofts:** a closed loop of closed profiles always failed (`PK_BODY_make_lofted_body` 22001), and profiles turning through more than about half a circle failed too (21555) while a 90° arc of four circles worked. Probably profile orientation: Plasticity normalises the plane normal of each Region. The tool appends a hint pointing to `sweep_profile` / `revolve_profile` for ring shapes (the torus sweep is verified).
- Bounds of lofted bodies come out a few microns large (0.003 mm on a 40 mm part).

### Covered window: slow operations, no camera, no screenshot (found during block 6)

When the Plasticity window is **completely covered by another window** (not only when minimized), Chromium marks the page hidden (`document.hidden`): it stops drawing frames and throttles timers.

Measured on this machine:
- Every mutating tool takes **≈ 2 s instead of ≈ 50 ms** (the full `smoke:native`: several minutes instead of ≈ 11 s). Results are still correct.
- `set_view` returned a wrong, half-way camera pose (the animation never advances) and `screenshot` hung until its timeout.

Done now: `set_view` and `screenshot` fail fast with "The Plasticity window is covered or minimized…"; `native_status` reports `windowVisible`; `smoke:native` skips the camera / screenshot section in that state and **always undoes its changes**, even when a check throws (an aborted run had left 24 bodies behind — cleaned up).

**Fix (Designer approved, 2026-10-04) — keep-alive switches in the launcher.** The startup hook of `native_launch` now also appends `disable-features=CalculateNativeWinOcclusion` (merged into whatever `disable-features` holds, including later appends by the app), `disable-backgrounding-occluded-windows`, `disable-renderer-backgrounding` and `disable-background-timer-throttling`, and protects them from `removeSwitch`.

Verified after a cold start, with the Plasticity window fully covered by another maximised window on the same monitor (checked at OS level: not minimized, covering window above it in z-order):
- child processes carry the switches; `document.hidden` is false, 61 animation frames per second;
- mutating tools take 64–81 ms (was ≈ 2 s); the full `smoke:native` takes **13 s (was 303 s)** and runs all seven views and the screenshot;
- a screenshot of the covered window shows the real viewport content.

Limits: a **minimized** window still does not draw (camera and screenshot keep failing fast with the "covered or minimized" message); the switches only apply to an instance started through `native_launch`. A covered Plasticity now keeps rendering, so it uses some GPU while hidden.

**Not verified:** `twist` / `scale` on curved paths; guides on Sheet lofts; lofts of profiles in non-parallel planes beyond the 90° arc; a minimized window after the switches (expected: still refused).

Block 6 and the keep-alive switches are committed and merged into `main` (fast-forward) and pushed. The MCP client must be restarted to see the new tools.

## Native block 7 — arcs, ellipse, join, regions — ✅ Done (2026-10-04, ~3 h)

Work is on branch `native-block-7`. Designer asked for `join_curves` to be included.

New tools: `create_arc` (three points), `create_arc_center` (centre, start, signed angle, normal), `create_ellipse`, `join_curves`, `list_regions` — 47 tools total. `extrude_profile`, `revolve_profile`, `sweep_profile` and `loft_profiles` accept `regionIds` as an alternative to curve ids (exactly one of the two).

Verified live on 26.1.3 (Untitled), `smoke:native` extended and passing (126 checks, 17 s):
- Arcs: +90°, −90°, 270°, about the X axis, three-point arc through its middle point; collinear points and an off-plane start refused. Ellipse with the major axis along X and along Y.
- Regions: a slot drawn as two lines and two arcs is one region (4 edges, exact boundary length); extruding it gives a 6-face Solid. Rectangle + nested circle give a ring (`holes: 1`) and a disc; the ring extrudes to a plate with a hole (7 faces), ring + disc to a full plate, a region revolves and lofts; stale region ids refused.
- Join: four slot curves → one closed curve that extrudes by its own id; line + arc → one path that a circle sweeps along; non-touching curves refused with a hint.
- Built stdio server exercised end to end (bracket with two holes from one region, joined sweep path) incl. validation errors.

Findings:
- Arcs: `KnifeCenterPointArcFactory` + `CenterPointArcCommand` (`isKnife = false`, `center`, `orientation`, `p2` = start, `p3` = end, `lastSense = true`) draws counter-clockwise about the orientation normal; a clockwise arc is the same call with the normal flipped. The three-point arc is reduced to this in Node (circumcentre + normal).
- Ellipse: `KnifeEllipseFactory` + `EllipseCommand` (`center`, `orientation`, `point1` = end of the major axis, `point2` = end of the minor axis). A "minor" radius larger than the "major" one is accepted.
- Join: `JoinCurvesFactory` + `JoinCurvesCommand` (`curves`). **The joined curve keeps the id of the first curve** (it comes back in `changed`); the others are removed. Curves that do not touch give "Operation has no effect".
- Regions: each `SketchIsland` item is backed by a `RegionBody` model whose faces match the Region views by `entityId`. From the face: plane normal, boundary edges and their exact lengths, inner loops (holes). **No area is available**; bounds still come from the display mesh (≈ 0.01–0.03 mm off on curved boundaries).
- Region ids look like `426r36946` (island version prefix) and change whenever curves in that plane change — including a join.
- Several region ids in one call are extruded as one profile (ring + disc → a full plate).

**Not verified:** arcs and ellipses in tilted (non-axis) planes; `sweep_profile` with `regionIds` on curved paths; `loft_profiles` with `regionIds` plus guides; joining curves that meet at a T or form several chains.

Block 7 is committed, merged into `main` (fast-forward) and pushed. The MCP client must be restarted to see the new tools.

## Native block 8 — copy, mirror, arrays — ✅ Done (2026-10-04, ~3 h)

Work is on branch `native-block-8`. Designer asked for both arrays to be included.

New tools: `copy_bodies`, `mirror_bodies`, `array_rectangular`, `array_radial` — 51 tools total.

Verified live on 26.1.3 (Untitled), `smoke:native` extended and passing (141 checks, 20 s):
- Copy: a Solid and a curve together with a shift (one undo step), copy in place, the copy keeps the shape.
- Mirror: reflected copies of a Solid and a curve; a **true reflection** (checked on an L-shaped body through the position of its top face); mirror without the original; Undo / Redo across it.
- Arrays: row of three, 3 × 2 grid, array of one and parallel directions refused; radial array of six over 360° and of three over 90°.
- Built stdio server exercised end to end incl. validation errors.

Findings:
- Copy of Solids / Sheets goes through instances: `CreateInstanceFactory` (`items`) → optional `MoveItemAndEmptyFactory` (`empties`, `move`) → `RealizeInstanceFactory` (`empties`). Curves: `CurveDuplicateFactory` (`curves`), then `MoveItemAndEmptyFactory` (`items`). All inside one carrier command → one undo step. Copies are named `<name>.001`.
- `MirrorFactory` + `MirrorCommand`: `shells`, `curves`, `origin`, `normal`. **`shouldCut` is true by default** (the body is cut at the mirror plane — symmetry modelling), so a plain mirror sets `shouldCut = false`, `shouldUnion = false`. **`move` is an offset distance, not a "move instead of copy" flag** (setting it to `true` shifted the copy by 1 m), so the factory always produces copies.
- Arrays: `RectangularArrayFactory` (`items`, `dir1`, `dir2`, `mode = 'spacing'`, `num1`, `num2`, `distance1`, `distance2`) and `RadialArrayFactory` (`items`, `center`, `dir1`, `dir2` = axis, `mode = 'total'`, `num1 = 1`, `num2`, `angle`). Counts include the original. Radial over 360° spaces items 360 / count apart; over a smaller angle the last item sits at the end of the angle. Curves can be arrayed too.

### Incident: removing geometry behind Plasticity's history freezes the editor

First attempt at "mirror without the original" removed the originals with `editor.geo.removeItem(view)` inside the mirror command. The command and its Undo worked, but **Redo threw** ("object … missing from stable model") and left the editor broken: `editor.undoBusy` stayed `true`, and after clearing it `editor.exec` still silently ran nothing. Only restarting Plasticity fixed it (Designer restarted it; the document was an empty Untitled).

Consequences in the code:
- `mirror_bodies` with `keepOriginal: false` now mirrors and then deletes the originals with the native `DeleteCommand` — **two undo steps**, Undo / Redo verified. Rule: never change geometry outside a native factory or command.
- Every command wrapper now checks that its body actually ran; a silent no-op is reported as "Plasticity did not run the command: its editor is stuck. Restart Plasticity through native_launch." (verified on the stuck instance).

**Not verified:** copies, mirrors and arrays of Sheets; mirror across a tilted plane; arrays with tilted directions; radial arrays with negative angles; very large arrays.

Block 8 is committed, merged into `main` (fast-forward) and pushed. The MCP client must be restarted to see the new tools.

## Native block 9 — more export formats — ✅ Done (2026-10-04, ~3.5 h)

Work is on branch `native-block-9`. Designer asked for `export_drawing` to be included.

New tools: `export_mesh` (STL / OBJ / 3MF by extension), `export_parasolid` (`.x_t` / `.x_b`), `export_drawing` (SVG) — 54 tools total. New module `drawing.ts` builds the SVG.

**IGES and SAT are not available:** `ExportCadFactory` refuses `.igs` / `.iges` (empty error) and fails on `.sat` / `.sab` (`PK_ERROR_wrong_entity`) on this installation, although `ExportIgesCommand` / `ExportSatCommand` exist in the code. No tools were added for them.

Verified live on 26.1.3 (Untitled), `smoke:native` extended and passing (156 checks, 19 s):
- STL of a box: 12 triangles, exact binary size, coordinates in millimetres; a finer tolerance gives more triangles on a sphere; OBJ with 8 vertices in millimetres; 3MF archive; a curve, an existing file and an unknown extension are refused.
- Parasolid `.x_t` and `.x_b` with the Parasolid preamble.
- Drawing of the L-shaped body: front 40 × 25, top 40 × 20, right 20 × 25 mm; hidden lines can be left out; a curve is refused.
- Built stdio server exercised end to end incl. validation errors. The SVG was also rendered (headless Edge) and inspected visually: correct orientation of all views, arcs and ellipses drawn as curves, hidden edges dashed.

Findings:
- Mesh exporters `STLExportFactory` / `OBJExportFactory` / `ThreeMfExportFactory` share one interface (`shells`, `filePath`, `unit`, `upAxis`, `curveChordTolerance`, `surfacePlaneTolerance`, `curveChordAngleDegrees`, `surfacePlaneAngleDegrees`). **Their default unit is metres** — the tool sets `unit = 'millimeter'`. Plasticity keeps a minimum mesh density of its own: a 15 mm sphere never drops below ≈ 5600 triangles.
- `ExportCadFactory` picks the format from the file extension (STEP, `.x_t`, `.x_b`). The binary Parasolid file starts with the same text preamble as the text one.
- Drawing: the native `ExportHiddenLineFactory.commit()` needs the export dialog (throws without it), so only its `generator.generate(camera, resolution, bodyIds, factory, transforms)` is used, with our own `OrthographicCamera` per view (the viewport is untouched). **One factory per view** — reusing a factory gave wrong outlines for every view after the first.
- The generator returns three encodings (pixels, y down): `3006` polyline (`count` points), `3005` ellipse (cx, cy, rx, ry, rotation), `3004` elliptical arc (cx, cy, rx, ry, rotation, start, end, sweep flag, large-arc flag — the last two exactly as in an SVG `A` command). Categories containing "Hidden" are hidden lines.

**Not verified:** mesh and Parasolid export of Sheets; drawings of free-form (spline) edges beyond a loft seen in isometric; very large drawings (limit: 2 million coordinates per view); how other CAD systems and slicers read the files (only the file structure was checked).

Block 9 is committed, merged into `main` (fast-forward) and pushed. The MCP client must be restarted to see the new tools.

### IGES — closed: not available in this edition (2026-10-04)

Designer confirmed that the installed Plasticity has an **Indie** licence, which does not support IGES — only the Studio edition does. The Save dialog of the UI offers exactly: OBJ, STL, PNG, STEP, Parasolid (`.x_b`, `.x_t`), 3MF, SVG. So the tools cover every exchange format this edition has; no IGES or SAT tool will be added.

For the record, the programmatic attempts (export through `ExportCadFactory` and through `ExportIgesCommand` / `ExportSatCommand` with the file dialog bypassed, import of a sample `.igs` through `ExchangeImportFactory`) all failed with kernel attribute errors (`PK_ATTRIB_create_empty` → `PK_ERROR_wrong_entity`, `PK_ATTRIB_ask_doubles` → `PK_ERROR_not_an_entity`, or an empty error with condition `:'(`) — that is what the edition limit looks like from the inside. The sample `cilinder.igs` did not come from this installation's export.

Two things learned on the way:
- `ExportStepCommand` run with its `getPath` replaced did not return within 60 s (it waits for a dialog). Do not drive the UI's export commands; `export_step` uses the factory directly and works.
- `editor.importer` (`import`, `importNative`, `importSVG`, `import3mf`) is the UI's import entry point — relevant for block 10.

## Native block 10 — more import formats — ✅ Done (2026-10-04, ~2.5 h)

Work is on branch `native-block-10`. Designer chose the variant with meshes.

New tools: `import_parasolid`, `import_svg`, `import_mesh`, `list_reference_meshes`, `delete_reference_meshes` — 59 tools total. `importStep` and the new importers share one helper that runs an import factory inside `ImportCommand`.

Verified live on 26.1.3 (Untitled), `smoke:native` extended and passing (171 checks, 21 s):
- Parasolid: export → import brings the plate back with the same faces and exact bounds.
- SVG: a hand-written file (rect + circle) becomes two curves with the right sizes; a curve from it extrudes into a Solid; `unit: centimeter` scales by 10.
- Meshes: STL / OBJ / 3MF import as reference meshes with the right bounds and triangle count; a reference mesh is not a body; delete, Undo of the delete, Undo of the import; `unit: meter` scales by 1000; unknown reference id, missing file and wrong extension refused.
- Built stdio server exercised end to end (SVG logo → regions → plate with a hole) incl. validation errors.

Findings:
- `ParasolidImportFactory`, `VectorImportFactory` (`unit`, default centimetre) and `MeshImportFactory` (`unit`, default metre) all take `filePath` and run inside `ImportCommand`. 3MF goes through `editor.importer.import3mf(path)`.
- **SVG import:** shapes land in the XY plane at the SVG origin, **y flipped** (SVG y grows downward: a rect at y 10…40 arrives at y −40…−10). `rect`, `circle`, `path` and `polyline` are understood; group transforms are applied. Closed shapes immediately form regions.
- **Meshes are not bodies.** They become `Empties_ObjectEmpty` objects in `editor.db.empties` (tag `Object`), found with `db.lookupEmptyById(id)` (throws "Empty not found" for an unknown id). Ids start at 0 and live in a number space of their own. Selection uses `selected.addEmpty`, deletion the native `DeleteCommand`.
- **Bug found and fixed in `export_mesh` (shipped in block 9):** Plasticity's 3MF exporter always writes `unit="meter"`, whatever unit the coordinates are in. The tool had set millimetres for all three formats, so a 40 mm part was exported to 3MF as 40 m. 3MF is now written in metres (unit declared, correct size everywhere); STL and OBJ stay in millimetres. The 3MF round trip is in the smoke test.

**Not verified:** SVG features beyond the four basic elements (curved paths, text, nested transforms, units in `width`/`height`); meshes with several objects in one file; moving or hiding reference meshes (no tools for that); STEP / Parasolid / mesh files written by other programs.

Block 10 is committed, merged into `main` (fast-forward) and pushed. The MCP client must be restarted to see the new tools.

## Full command coverage — plan agreed 2026-10-04

Designer wants **the whole command set of Plasticity** available through the server, using the manual (https://doc.plasticity.xyz/) as the reference for what each command does. About 100 meaningful commands are still missing; estimate 38–42 h in total.

Decisions (Designer):
1. **Tool surface grouped the way Plasticity groups its commands.** The manual's "unified commands" (Fillet, Offset, Project, Join, Unjoin, Extend, Rebuild, …) become one tool each, which picks the variant from what it is given. Expected total: 110–120 tools.
2. `native.ts` is split into modules per family (block 0).
3. Order of blocks as proposed, by value for modelling.

Excluded: Studio-only commands (Align, PolySplines, xNURBS, Square, Rebuild Face with explicit control; IGES / SAT), **Publish to Plasticity Share** (uploads the document to the web), display-only toggles (curvature, points), and the interactive "freestyle" variants of move / rotate / scale.

| # | Block | Commands | Est. h | Status |
|---|-------|----------|--------|--------|
| 0 | Split `native.ts` into modules; curve topology (segments, vertices, control points) | — | 3.5 | ✅ done |
| 0b | Split `index.ts` into `src/tools/` per family | — | 1 | ✅ done |
| 11 | Solids: Cut, Hollow, Thicken, Thicken Face, Offset Face, Draft Face, Delete Face, Patch, Pipe, Join / Unjoin, Remove Fillets | 13 | 5 | ✅ done |
| 12 | Faces and edges: Move / Rotate / Scale Face, Offset Edge, Offset Face Loop, Match Face, Extend Sheet, Untrim, Reverse, Unwrap, Isoparam, Complete Edge, Imprint; added on the Designer's word: Dissolve edges / Delete Redundant Topology, Join Faces, Move Edge, Refillet, Duplicate Faces | 19 | 7 | ✅ done |
| 13 | Curves: Offset, Fillet Curve / Vertex, Trim, Cut, Split, Extend, Bridge, Rebuild, Raise Degree, Slot, Text, Spiral, Polygon, rectangles, tangent arcs and circles, control points | ~30 | 10 | ✅ done (Split Segment and Insert Knot deferred) |
| 14 | Projection: Project (three kinds), Project Outline, Create Outline, Duplicate and Project | 7 | 3 | ✅ done |
| 15 | Surfaces: Bridge Surface, Constrained Surface, Raise Surface Degree, Slide CV, Deform, Rebuild Face, Remove Nominal Surface (Loft Guide is part of Loft) | 7 | 3 | ✅ done |
| 16 | Copies and placement: Curve Array, Place, Copy / Paste with Placement, instances | 6 | 2.5 | ✅ done (Place and Copy / Paste with Placement deferred) |
| 17 | Scene: groups, hide / show / isolate, lock, materials, extended selection | 15 | 4.5 | ✅ done |
| 18 | Measuring: distance, radius, continuity, Dimension, Section Analysis, Check | 7 | 3 | ✅ done (Dimension deferred) |
| 19 | Environment: construction planes, new / open / save document, units and grid | 5 | 2.5 | ✅ done (setting units and grid, and saving under the document's own name, are not possible) |

Each block: its own proposal, live verification, `smoke:native` checks, commit on Designer's word. Work is on branch `native-full-spectrum`.

### Block 0 — ✅ Done (2026-10-04, ~1.5 h)

- `mcp-server/src/native.ts` (2231 lines) is now a thin facade; the code lives in `mcp-server/src/native/`: `types.ts`, `math.ts`, `snippets.ts`, `core.ts` (connection, command execution, history) and one class per family — `scene.ts`, `primitives.ts`, `curves.ts`, `profiles.ts`, `solids.ts`, `transforms.ts`, `exchange.ts`, `view.ts` — chained by inheritance so `NativeSession` still has every method. The split was done by script as a pure move (checked line by line: nothing lost or added except class wrappers); core members went from `private` to `protected`. `index.ts` and the smoke test are untouched by the split.
- `get_body_topology` now also describes **curves**: `closed`, segments (id, kind, length, start / mid / end), vertices (id, position) and control points (id, position). Earlier it refused curves. Segment ids look like `1278s106702`, vertex ids like `106699`, control point ids like `1`.
- Finding: a Wire view has `segments`, `vertices`, `cvs` collections (`versionIds` on segments, `ids` on the other two); vertex and control point positions come from the view in single precision, so they are rounded to a micron. Selection has matching `addSegment`, `addVertex`, `addCurveCV`, and `addShellCV` for surface control points (`view.high.cvs`, left for block 15).

Verified: `smoke:native` passes before and after (173 checks, 20 s), build and protocol tests pass, and the block 7 end-to-end script over stdio passes against the rebuilt server (document restored to empty).

Committed, merged into `main` and published (`27c85b5`).

### Block 0b — split of `index.ts` — ✅ Done (2026-10-04, ~1 h)

Approved by the Designer on 2026-10-04. `mcp-server/src/index.ts` (1924 lines) now only wires the server (66 lines); each tool family lives in `mcp-server/src/tools/<family>.ts` with its argument schemas, tool definitions and handlers: `bridge`, `session`, `primitives`, `scene`, `transforms`, `solids`, `curves`, `profiles`, `exchange`, `view`; `shared.ts` holds the native session, the result helpers and the schema pieces used by more than one family. A family exports `{ tools, handlers }`; `index.ts` concatenates them and dispatches by name.

Done by script as a pure move. Verified: the 59 tool definitions are byte-identical before and after (compared through `tools/list` of the built server), the reply to an unknown tool is identical, the scenario of block 7 gives the same output, and the end-to-end scripts of blocks 3, 7, 8, 10 and the scene script pass. The only visible difference is the **order** of tools in the list: `undo` / `redo` now follow the session tools and the copy tools follow the transforms.

### Block 11 — solids — ✅ Done (2026-10-04, ~3.5 h)

Eleven tools, 69 in total (`join_curves` is replaced by `join`):

| Tool | Native factory | Notes |
|------|----------------|-------|
| `cut` | `MultiCutFactory` | Cutters: curves (`curveIds`, with `extend` and sweep `direction`) or faces of another body (`cutterId` + `faceIds`). One piece keeps the target id. |
| `hollow` | `HollowFacesFactory` / `HollowSolidsFactory` | With `faceIds` an open shell, without them a closed cavity. Inward by default (native thickness is negative inward), `outward` optional. |
| `thicken` | `ThickenSheetFactory` / `ThickenFaceFactory` | A Sheet becomes a Solid and keeps its id; faces become a new Solid and the body stays. `front` is along the normal. |
| `offset_faces` | `OffsetFaceFactory` | |
| `draft_faces` | `DraftFaceFactory` | Reference is a planar face of the same body. |
| `delete_faces` | `DissolveFaceFactory` / `DeleteFaceFactory` | `heal: true` (default) is Plasticity's Dissolve: neighbours close the gap. `heal: false` is Delete Face: a Solid becomes an open Sheet. |
| `remove_fillets` | `RemoveFilletsFromShellFactory` | `maxRadius` (native 0 = no limit), `convexity` any / convex / concave (8600 / 8602 / 8603). |
| `patch` | `PatchHoleInWireFactory`, `PatchRegionFactory`, `CapHolesInSheetFactory`, `PatchHoleInSheetFactory`, `PatchHoleInSolidFactory` | Chosen by what is passed: closed curves, regions, a Sheet (all holes), or a body with the edges of one opening. |
| `pipe` | `PipeFactory` | With `wallThickness` the bore keeps `diameter` and the wall is added outside. |
| `join` | `JoinCurvesFactory` / `JoinSheetsFactory` | Curves or Sheets, not a mix. |
| `unjoin` | `UnjoinCurvesFactory` / `UnjoinShellsFactory` / `UnjoinFacesFactory` | |

Differences from the proposal, found while probing:
- **Cut has no plane cutter.** Plasticity's Cut takes curves and faces only (the manual says the same). A plane cut is a straight line plus `direction`, with `extend: true`; that is what the tool exposes instead of "plane (point + normal)".
- **Delete Face does not heal** in Plasticity — neither `DeleteFaceCommand` nor plain Delete with a face selected. Healing is a separate command, Dissolve. Both are in `delete_faces`, switched by `heal`.
- **Patch of a region fills every loop separately**: a plate region with a hole gives a full plate Sheet and a disc Sheet, not a plate with a hole. This is native behaviour; the tool description says so.
- A face used as a cutter cuts with its whole surface, however small the face is (no `extend` needed).

Code: the native methods are in `src/native/solids.ts`, the tools in `src/tools/solids.ts`. A new snippet `typed(id, ...types)` gives one error wording for a body of the wrong kind. Command classes that are not in `editor.commands` (`DissolveFaceCommand`, `DeleteFaceCommand`, `PatchRegionCommand`, `PatchHoleInCurveCommand`, `PatchHoleInSheetCommand`, `PatchHoleInSolidCommand`, `PatchHolesInSheetCommand`) are taken from the module closure.

Verified live in Untitled: `smoke:native` passes with **206 checks** (33 new: every tool, both variants where there are two, and the refusals); the end-to-end script over stdio passes (69 tools, argument validation, stale ids, document restored); build and protocol tests pass.

**Not verified / not exposed:** the options of Patch (continuity G0–G2, fill preference single / minimal / quality, guide curves, tolerance) — defaults are used; Thicken's method (Offset / Punch) and "lock distances"; Hollow of several Solids in one call; Pipe options other than diameter and wall (twist, vertex count for a polygonal section, extension shape); `draft_faces` with a reference on another body or a free direction; Cut with several cutters of different kinds at once; behaviour on imported geometry with tolerant edges. Left out of block 11 on purpose: Join Faces / Join Vertices (`JoinFacesFactory`, `JoinVerticesCommand` exist; the manual's Join lists curves and Sheets only).

Blocks 0b and 11 are committed (two commits: `14579b6`, `2851ffb`), merged into `main` and published.

### Block 12 — faces and edges — ✅ Done (2026-10-04, ~4 h)

Designer's decisions on the proposal (2026-10-04): **one unified `offset`**, as in Plasticity (so `offset_faces` from block 11 is renamed), and the five commands found while probing **go into this block**.

Sixteen new tools, **84 in total**:

| Tool | Native factory / command | Notes |
|------|--------------------------|-------|
| `move_faces` | `MultiMoveFaceFactory` | A flat face moved within its own plane changes nothing. |
| `rotate_faces` | `MultiRotateFaceFactory` | Rotation is set as a quaternion, like `rotate_bodies`. |
| `scale_faces` | `MultiPlanarizingBasicScaleFaceFactory` | Meaningful on round faces (radius); a flat face scaled in its plane is unchanged. |
| `move_edges` | `MoveEdgeFactory` | |
| `offset` | `OffsetFaceFactory`, `OffsetFaceLoopFactory`, `OffsetEdgeFactory` | `faceIds` (move), `faceIds` + `loops` (outline on the surface; positive inward), `edgeIds` (the sign picks which adjacent face gets the new edge). `bothSides` = native `lockDistances`; `gapFill` round / linear / natural (21220–21222). |
| `match_faces` | `MatchFaceFactory` | `replacement` is the target face. |
| `refillet` | `RefilletFaceFactory` | Native `mode` is `delta` by default; any other value makes `distance` the radius — `radius` uses that. |
| `duplicate_faces` | `CreateSheetFromFacesFactory` / `CreateSolidFromFacesFactory` | |
| `imprint` | `ImprintCurveBodyFactory` / `ImprintBodyBodyFactory` | Curves: without `direction` the Normal projection (26520), with it Vector (26521). `complete`: none / edge / boundary (curves 25340 / 25341 / 25343, bodies 22780 / 22781). |
| `complete_edges` | native `CompleteEdgeCommand` | No reachable factory: the edges are selected and the command runs as in the UI. |
| `dissolve_edges` | `DeleteEdgeFactory`; native `DeleteRedundantTopologyCommand` | With `edgeIds` those edges; without, the whole body, through the selection like above. |
| `isoparam` | `IsoparamFactory` | `u` ↔ native `uOrV = true`. |
| `untrim` | `UntrimFactory` | The face is detached: it keeps the body's id as a Sheet, the rest of the body becomes separate Sheets. |
| `unwrap_faces` | `UnwrapFactory` | Result at the world origin. |
| `extend_sheet` | `ExtendSheetFactory` | `shape`: linear / soft / reflective / natural (22750–22753). |
| `reverse` | `ReverseCurveFactory` / `ReverseSheetFactory` | |

`join` gained a variant for faces of one body (`id` + `faceIds`, `JoinFacesFactory`).

Also changed, because these tools needed it:
- **`changed` is now reported by geometry version**, not only by bounds and counts. Until now a body whose bounds, face and edge counts stayed the same was not reported at all — a reversed Sheet, a moved edge, a changed fillet radius. `READ_STATE` returns the internal version of every body (`NativeState.versions`) and `mutate` compares it too. The existing checks pass unchanged.
- Default pivot for `rotate_faces` / `scale_faces`: the centre of the box around the faces' edges — the middle of a flat face, a point on the axis for a cylindrical one (a model face has no bounding box of its own).
- The two commands run through the selection have a guard: if the command waits for more input for 20 s it is cancelled (`executor.cancelActiveCommand`), so the editor is not left busy. Not triggered in any test.
- `cut`: a cutter that does not divide the body fails with one of two kernel messages (`Failed to cut body into sections`, or — seen once in the smoke test — `PK_ATTRIB_create_empty … wrong_entity`); the hint is now attached to both.

Code: `src/native/faces.ts` (class `FaceTools`, between `SolidTools` and `TransformTools`), `src/tools/faces.ts`.

Verified live in Untitled: `smoke:native` passes with **239 checks** (33 new); the end-to-end script over stdio passes (84 tools, argument validation, stale ids, document restored); build and protocol tests pass.

**Not verified / not exposed:** Match Face options (Grow, Side); Extend Sheet towards a target body (`type` Target / Bbox, `limit`), `modify`; Isoparam `subdivide`; Offset Face Loop `isIndividual`; the Grow mode of the face factories (Moving / Fixed / None) — native default is used; `imprint` options `bidirectional` and `occlude` (native defaults: both on); face tools on several bodies in one call (one body per call); behaviour on spline surfaces and imported geometry. Freestyle variants of the face transforms are excluded by the plan.

Committed (`e876d6c`), merged into `main` and published.

### Block 13 — curves — ✅ Done (2026-10-04, ~6 h)

Approved by the Designer as proposed, including three renames to match Plasticity's unified commands. **105 tools in total** (21 new).

**13a — creation** (`src/native/curves.ts`, `src/tools/curves.ts`):

| Tool | Native factory | Notes |
|------|----------------|-------|
| `create_rectangle` | `ThreePointRectangleFactory` | Corner or centre with sizes in a plane, or three points; every variant is reduced to three points. |
| `create_polygon` | `KnifePolygonFactory` | `radiusTo` vertex ↔ native `inscribed`, side ↔ `circumscribed`. One vertex lies along `xDirection` in both modes. |
| `create_spiral` | `SpiralFactory` | `p1` / `p2` axis ends, `p3` the radius point, `handedness` true = right. |
| `create_text` | `TextFactory` + rotate + move | Text is written at the origin of XY and then turned and moved in the same command: one undo step. Font is the built-in `inter`. |
| `create_slot` | `SlotFactory` | **Not for a single straight line**: the factory takes the plane from the curve (`No basis found`), and a line has none. |
| `create_tangent_arc` | `TangentArcFactory` | From an end of a segment (ids from `get_body_topology`). |
| `create_tangent_circle` | `TangentCircleFactory` | `point` picks one of the several solutions. |
| `create_circle` (extended) | `KnifeThreePointCircleFactory`, `KnifeTwoPointCircleFactory` | `points`: three on the circle, or two on a diameter. |
| `create_spline` (extended) | `CurveFactory.splineThrough = false` | `controlPoints: true`. |

**13b — editing** (`src/native/curve-edit.ts`, `src/tools/curve-edit.ts`):

| Tool | Native factory | Notes |
|------|----------------|-------|
| `trim_curves` | `TrimFactory` | Takes fragments from `editor.fragments.read.modelId2info` (pieces between corners and crossings) and removes the one nearest to `near`. |
| `bridge` | `BridgeVertexFactory` / `BridgeEdgeFactory` | Curve vertices, or body edges (nearest ends, `pickClosestVertices`). Continuity `ContinuityType` G0–G3. |
| `rebuild` | `RebuildCurveFactory` | `method` 0 tolerance, 1 point count, 2 degree + spans. |
| `raise_degree`, `subdivide_curves` | `RaiseDegreeCurveFactory`, `SubdivideCurveFactory` | |
| `convert_vertices` | `ConvertVertexFactory` | |
| `align_vertices` | `AlignVertexFactory` | `moving`, `target`, `continuity`. |
| `move_control_points`, `rotate_control_points`, `scale_control_points` | `MultiMove` / `MultiRotate` / `MultiScaleControlPointFactory` | Take vertices and control points; default pivot is the centre of the points. |
| `slide` | `MultiSlideControlPointFactory` | forward / backward / normal ↔ `posU` / `negU` / `normal`. |
| `delete_control_points` | `DeleteControlPointFactory` | |
| `curves_from_edges` | `CreateCurveFromEdgesFactory` | |
| `deform` | `DeformCurveFactory` | Curves from a source face onto a target face. The Solid / Sheet variant belongs to block 15. |

Extended: `offset` (`curveIds` → `OffsetPlanarCurvesFactory`, `regionIds` → `OffsetRegionFactory`, `vertexIds` → `OffsetVertexFactory`), `cut` (curves as targets → `MultiCurveCutFactory`), `dissolve_edges` (a curve id → redundant vertices).

Renamed, as in Plasticity: `fillet_edges` → **`fillet`** and `chamfer_edges` → **`chamfer`** (edges of a body, or corner vertices of a curve — `FilletVertexFactory`; without ids every corner of a curve — `FilletCurveFactory`; on a curve a chamfer is the native fillet with a negative radius), `extend_sheet` → **`extend`** (Sheet edges, or the end vertices of a curve — `MultiExtendVertexFactory`).

**Deferred, on purpose (Designer agreed on 2026-10-04 to leave them out):** Split Segment and Insert Knot. Their factories take the position only from the mouse inside the UI command; the only way in is to swap a private field of the factory for a proxy. I promised not to work around such cases without asking. A curve is split at a point with `cut` (curves as targets), and control points are added with `subdivide_curves` / `raise_degree`. `split_curves` from the proposal became `subdivide_curves`.

Also changed: `pick` resolves segment, vertex and control point ids of a curve (collections that keep `ids` instead of `versionIds`); `withHint` accepts a pattern; the hint of `cut` is attached to every `PK_ATTRIB_…` kernel error — the failing cut gave three different ones over the runs of this session.

Verified live in Untitled: `smoke:native` passes with **285 checks** (46 new); the end-to-end script over stdio passes (105 tools, argument validation, stale ids, old names gone, document restored); build and protocol tests pass.

**Not verified / not exposed:** fonts other than the built-in one and text options (spacing, alignment); spiral taper (`angle`) and pitch; bridge tension, `trim` of the bridged curves and bridging at a point inside a curve (`BridgeCurveFactory` with a parameter); the Scale / Offset / Flip options of Deform; Rebuild `preserveParameterization`, `fairnessWeight`; proportional editing and mirror mode of the control point transforms; Offset Region with two distances and `isIndividual`; curves that are not planar for `offset` and `create_slot`; a vertex that is not an end is accepted by `extend` and left unchanged.

**Incident during the final check (2026-10-04, ~22:00):** on the last control run of the smoke test the renderer process of Plasticity disappeared (the CDP call timed out, no `--type=renderer` process left, no new crash dump). It happened after the last check had passed, on the undo that follows it. That Plasticity session had been running since 19:46 with some 25 smoke runs, the probes and the end-to-end scripts in it. Not reproduced: after the Designer closed the window and Plasticity was started again, the full smoke test passed twice in a row (285 checks, 40 s). Renderer memory grows by about 50 MB per smoke run (356 → 409 MB) and is not given back, so memory exhaustion of a long session is the likely cause — not proven. On restart Plasticity restored its crash backup into Untitled: 75 bodies of test debris (ids 2631–2801), which were deleted with `delete_bodies` (undoable) before the test would run. The Designer's document had been empty; nothing of theirs was in it.

What follows from it: restart Plasticity after a long automated session (a dozen smoke runs); after a renderer loss expect test debris in the restored Untitled document.

Committed (`6de07e2`), merged into `main` and published.

### Block 14 — projection — ✅ Done (2026-10-04, ~1.5 h)

Three tools for seven commands, **108 in total** (`src/native/projection.ts`, `src/tools/projection.ts`):

| Tool | Native factory | Notes |
|------|----------------|-------|
| `project` | `ProjectCurveBodyFactory`, `ProjectBodyBodyFactory`, `ProjectCurveCurveFactory` | Curves onto a body (Normal method 26520 without `direction`, Vector 26521 with it), crossing lines of bodies (first is the target, the rest are tools), or two planar curves into one curve in space. New curves; nothing else changes. |
| `create_outline` | `CreateOutlineFromShellsFactory` / `ProjectOutlineFromShellsFactory` | Outline in space on the bodies, or with `flat` projected onto the plane. |
| `duplicate_and_project` | `CurveDuplicateFactory` or `CreateCurveFromEdgesFactory`, then `PlanarizeCurveFactory` | Copy and flatten inside one command — one undo step. The plane is given explicitly (`planeOrigin`, `planeNormal`). |

*(Corrected in block 19: the factories do not read the plane themselves, the native command passes it — see there.)* **The risk named in the proposal is real:** the two outline factories have no direction or plane of their own; they read the **active construction plane of the viewport** (`editor.activeViewport.constructionPlane`, a `ConstructionPlaneSnap` with normal `n` and point `p`). I did not switch that plane behind the Designer's back: `create_outline` works along whatever plane is active in the window — the world XY plane by default, i.e. a top view — and has no direction parameter. Choosing another direction needs the construction plane to be set, which is block 19 (construction planes); once that tool exists the direction of `create_outline` follows it, the same way as in Plasticity.

Verified live in Untitled: `smoke:native` passes with **295 checks** (10 new); the end-to-end script over stdio passes (108 tools, argument validation, document restored); build and protocol tests pass.

**Not verified / not exposed:** `create_outline` with a construction plane other than world XY; the `complete`, `bidirectional` and `occlude` options of curve projection (native defaults: no completion, both directions, hidden surfaces skipped); projection onto several bodies at once; curve-curve projection of curves that are not planar (refused with a hint).

Designer's decision (2026-10-04): leave `create_outline` following the active construction plane; its direction will be controlled by the construction plane tool of block 19.

Committed (`ffaab89`), merged into `main` and published.

### Block 15 — surfaces — ✅ Done (2026-10-04, ~2 h)

Three new tools and five extended ones, **111 in total** (`src/native/surfaces.ts`, `src/tools/surfaces.ts`):

| Tool | Native factory | Notes |
|------|----------------|-------|
| `bridge_surface` | `BridgeSurfaceFactory` | `push(face, false, point)` once per Sheet. The two Sheets become one (three faces for a floor and a wall); the first keeps its id. **Works only when the surfaces meet at an angle when extended** — parallel and coplanar Sheets fail in the kernel (`PK_FACE_make_blend` 17453), refused with a hint. `shape` g2 22202 / chamfer 22203. |
| `constrained_surface` | `ConstrainedSurfaceFactory` | `points`, optional `normals` — works without them. The Sheet is an untrimmed patch that reaches beyond the points. `optimize` 24870 / 24871. |
| `remove_nominal_surface` | `RemoveNominalSurfaceFactory` | |
| `raise_degree` (extended) | `RaiseDegreeFaceFactory` | `id` + `faceIds`, `deltaUDegree` / `deltaVDegree`. |
| `rebuild` (extended) | `RebuildFaceFactory` | One face, method Refit (0) by tolerance. Explicit Control (1) is Studio-only. |
| `deform` (extended) | `DeformFaceFactory` | `ids`: all faces of the bodies are passed, with the source and the target face. |
| `slide`, `move_` / `rotate_` / `scale_control_points` (extended) | the control point factories of block 13 | Take the control points of a body's surfaces (`view.high.cvs`); `slide` gained `forward_v` / `backward_v` (`posV` / `negV`). |

`get_body_topology` lists `controlPoints` for a Solid / Sheet that has spline faces. Their ids are plain indices within the body (`"0"`, `"1"`, …), not tied to a face: the positions tell which face they belong to. A body of planes and cylinders has none; `raise_degree` on a face creates them (a flat rectangular face gets four, at its corners).

From the plan, **Loft Guide** needs nothing: it is not a command of its own — guides are part of Loft, and `loft_profiles` already takes `guideIds`.

Verified live in Untitled: `smoke:native` passes with **309 checks** (14 new); the end-to-end script over stdio passes (111 tools, argument validation, document restored); build and protocol tests pass.

**Not verified / not exposed:** the Bridge Surface options `trimWalls`, `trimBlend`, `propagate` and the senses (native defaults; the senses made no difference in the test); constrained surface `angularTolerance`; Deform options Scale / Offset / Flip / Reblend; `rotate_control_points` on a surface (same factory family as move and scale, which were run); surface control points of imported or lofted spline surfaces with many control points; `rebuild` of several faces in one call (one face per call). Found but not in the manual, left out: `SweepToolCommand`, `PushFaceCommand`.

Committed (`68e6b66`), merged into `main` and published.

### Block 16 — copies and placement — ✅ Done in part (2026-10-04, ~2 h)

Five new tools, **116 in total** (`src/native/instances.ts`, `src/tools/instances.ts`; `array_curve` in the transforms family):

| Tool | Native factory | Notes |
|------|----------------|-------|
| `array_curve` | `CurveArrayFactory` | `items`, `curve`, `num`, `alignment` (`SweepAlignmentType` normal 21560 / parallel 21561 / transport 21564), `twistDegrees`, `scale`, `distance` as a ratio 0..1. Each copy keeps the offset the original has from the start of the curve; twist and scale act about the curve, so an original far from the curve start lands far away. |
| `create_instances` | `CreateInstanceFactory` (+ `MoveItemAndEmptyFactory`) | Bodies and curves. Create and shift inside one command. |
| `realize_instances` | `RealizeInstanceFactory` | |
| `list_instances`, `delete_instances` | — / native Delete | |
| `array_rectangular`, `array_radial`, `array_curve` (option) | `shouldMakeInstances` | `instances: true` → the result carries `createdInstances` instead of bodies. |

How instances are stored: they are "empties" like reference meshes (`db.empties`, class `InstanceEmpty`, info tag `Instance`), with small integer ids (`0`, `1`, …) that are reused after undo. An instance has no geometry: `targetKey` points to the source body (`db.nodes.key2item`), and its place is its own `matrixWorld`. Bounds in `list_instances` are the source's box carried by that matrix.

**Deferred, as warned in the proposal — both need the pointer:**
- **Place.** `PlaceFactory` computes its placement only from `configureSteps(…)` with seven arguments that the UI builds from the clicked snap points; setting its matrices directly fails inside the factory. Without the source there is no telling what the seven arguments are. What Place does without a pointer is already covered: `copy_bodies` (or `create_instances`) followed by `move_bodies` / `rotate_bodies` / `scale_bodies`.
- **Copy with Placement / Paste with Placement.** Copy with Placement waits for a click on the reference point. Plain copy and paste do work without a click (`editor.clipboard.copy()` on the selection writes to the system clipboard; `PasteCommand` pastes at the same coordinates and then waits in a move gizmo until confirmed) — that would move objects between two Plasticity windows. Not built: it was not what was proposed, it overwrites the user's clipboard, and the paste has to be confirmed programmatically. Designer's decision (2026-10-04): leave it out until there is a real need to move objects between documents.

Verified live in Untitled: `smoke:native` passes with **322 checks** (13 new); the end-to-end script over stdio passes (116 tools, argument validation, document restored); build and protocol tests pass.

**Not verified / not exposed:** `array_curve` extent as a metric distance (only the ratio); moving, rotating or hiding existing instances (no tools — an instance is placed when it is made); instances of instances; what happens to instances when their source is deleted.

Committed (`b04906a`), merged into `main` and published.

### Block 17 — scene — ✅ Done (2026-10-04, ~2.5 h)

Fifteen new tools, **131 in total** (`src/native/organize.ts`, a class between `SceneTools` and `PrimitiveTools`; tools in `src/tools/scene.ts`):

| Tool | How it works | Notes |
|------|--------------|-------|
| `list_groups` | `db.groups.snapshot()` | Groups are a tree under group 0 ("Scene"). A group's children are node keys, resolved to groups, bodies, instances and reference meshes. |
| `group_bodies` | native `GroupSelectedCommand` on the selection | The native command leaves the new group selected; the name is set inside the same command. |
| `ungroup` | native `DissolveGroupCommand` | |
| `move_to_group` | native `MoveSelectionToGroupCommand(editor, group)` | `db.groups.lookupById` does not fail on a number that is not a group, so ids are checked against the snapshot first. |
| `set_visibility` | `nodes.setHidden` / `setVisible` inside a carrier command | Undoable, like `rename_body`. |
| `unhide_all`, `isolate`, `unisolate`, `unlock_all` | native commands | `unisolate` is refused when `nodes.isolationLevel` is 0. |
| `set_locked` | `nodes.setLocked` inside a carrier command | |
| `list_materials`, `create_material` | `db.materials.list()` / `default.clone()` + `add(name, material)` | Creating is undoable. |
| `set_material` | `nodes.setMaterial(key, id)` inside a carrier command | |
| `remove_material` | native `RemoveMaterialCommand` on the selection | `setMaterial(key, 0)` is refused by Plasticity ("invalid material id"). |
| `select_topology` | `selection.selected.addFace` / `addEdge` | Not an undo step. |

Changes to existing output:
- `list_bodies` (and every result that carries bodies) has a new field **`materialId`**.
- **`visible` now also reflects isolation**: a body left out while others are isolated reports `visible: false`.
- `get_selection` also returns `faces`, `edges` (each with the body id and the face / edge id of `get_body_topology`), `regionIds` and `groupIds`.

Verified live in Untitled (fresh Plasticity): `smoke:native` passes with **346 checks** (24 new); the end-to-end script over stdio passes (131 tools, argument validation, document restored); build and protocol tests pass.

**Not verified / not exposed:** materials on individual faces (the risk named in the proposal — not attempted; materials are per body); editing or renaming an existing material, Fork Material, deleting a material; groups of groups created through the tools (`group_bodies` takes bodies only), renaming or deleting a group, the active group; visibility and locking of groups, instances and reference meshes; selecting curves' vertices, control points or regions through a tool (they are reported by `get_selection` only as far as regions and groups).

Committed (`3a27d3b`), merged into `main` and published.

### Block 18 — checking and measuring — ✅ Done (2026-10-04, ~3 h)

Eight new tools, **139 in total** (`src/native/measure.ts`, `src/tools/measure.ts`):

| Tool | How it works | Notes |
|------|--------------|-------|
| `check_bodies` | kernel `body.Check()` | Empty list of fault codes = valid. Read-only. |
| `find_boundary_edges` | kernel edges with one face | With `select` they are selected in the window (what Find Boundary Edges does). |
| `add_measurement` | `PointToPointMeasurementFactory` / `RadialMeasurementFactory` + `measurements.update` inside the native command | A measurement is attached to a **snap point** of a body: vertex, edge end / quarter / middle, circle centre, face centre. The tool finds the snap in `snaps.cache` by body and position (within a micron). Undoable. |
| `list_measurements`, `delete_measurements` | `measurements.snapshot()`; native Delete | |
| `measure_continuity` | `MeasureContinuityFactory.calculate()` + `evalSurfaceContinuityMeasurements` | Per edge: `g0max` (gap), `g1max` (angle), `g2max` (relative curvature change), judged against the factory's own tolerances (0.01 mm, 0.1°, 0.05). Nothing is added to the document. |
| `set_section_view`, `clear_section_view` | `editor.shading.section`, with the `Section` object of `SectionAnalysisFactory` | A display state: not a command, not in the undo history. Checked with a screenshot: a hollow box cut open, the side the normal points to removed. |

How a measurement stores its points: `target { bodyId (kernel id), topologyId, landmark }`, with landmark 0 = vertex, 1 = edge end, 2 = quarter, 3 = middle, 4 = three quarters, 5 = circle centre, 6 = face centre, 7 = radius. `list_measurements` resolves them back to coordinates through the same snap cache; the value is computed from the two points (or along the stored axis for a measurement made by hand that way).

**Differences from the proposal:**
- **`set_dimension` is deferred** (Designer agreed on 2026-10-04 to leave it out). Dimension builds its "dimension collection" inside the UI command from the selection; the only known way to get it is to replace a property setter on the factory's prototype while a throw-away command runs. That is the kind of workaround I said I would not do without asking. What it would change is covered by `refillet`, `scale_faces`, `offset` and `move_faces`.
- **Distance measurements are straight only.** Plasticity's default is a distance along one world axis, but the axis is picked by the pointer; setting `direction` on the factory has no effect.
- **No volume or area** — as said in the proposal, the kernel binding gives only the centroid.

Verified live in Untitled: `smoke:native` passes with **361 checks** (15 new); the end-to-end script over stdio passes (139 tools, argument validation, document restored); the section view was checked by eye on a screenshot; build and protocol tests pass.

**Not verified / not exposed:** measurements attached to curves (their snaps are in the same cache and resolve the same way, but only bodies were run); measurements when the Plasticity window is minimized (the snap cache may not be filled); renaming or moving the label of a measurement; continuity tolerances as parameters; the section view's `distance`, flip and the "previous plane" options; what a section view does to `export_drawing` and `screenshot` of other views.

Committed (`7fecfb3`), merged into `main` and published.

### Block 19 — environment — ✅ Done (2026-10-04, ~2.5 h)

Four new tools, **143 in total** (`src/native/environment.ts`, `src/tools/environment.ts`):

| Tool | How it works | Notes |
|------|--------------|-------|
| `get_environment` | `editor.document`, `document.settings.Unit` / `Grid`, `viewport.constructionPlane` | Document title, path (`document._filename`), `hasUnsavedChanges`; display units; grid; plane. Read-only. |
| `set_construction_plane` | `new ConstructionPlaneSnap(normal, origin, x)` assigned to `viewport.constructionPlane`; `viewport.resetCplane()` for xy | A state of the window, outside the history. Preset, free plane, or the plane of a planar face. |
| `open_document` | `editor.open(path)` | No dialog when a path is given. Took about 12 s for a one-body file. The session keeps working on the opened document. |
| `new_document` | `editor.loadStartup()` | Returns the window to a fresh "Untitled" (the startup document, by default one 1 m cube) without a dialog. Not in the proposal — found while looking for a way back from an opened file. |

Both `open_document` and `new_document` refuse while `editor.hasUnsavedChanges` is true, unless `discardChanges: true`. A fresh Untitled document and a just-opened file report no unsaved changes; any edit, even an undone one, makes it true.

**`create_outline` corrected and extended.** The note of block 14 was wrong: the outline factories do not read the window's plane themselves — the native command hands it to them as `factory.constructionPlane`, and a factory created without it always looks along Z. So in block 14 the tool always gave a top view, whatever plane was active. Now it passes the active plane, as the native command does, and also takes an explicit `planeNormal` / `planeOrigin`, which does not touch the window.

**Not possible, as warned in the proposal:**
- **`set_units`, `set_grid`.** There is no command for either (the registry has only `viewport:grid:incr` / `decr`, and nothing for units); the values live in settings objects that the UI writes directly. Writing them from outside would bypass whatever Plasticity does to store and announce the change. They are reported by `get_environment`.
- **Saving under the document's own name.** `editor.save()` and `saveAs()` take no path and open the system file dialog. `save_document` stays a copy. The way to continue in a named file is `save_document` followed by `open_document` of that file — history and body ids start anew.

Verified live: `smoke:native` passes with **370 checks** (9 new); the end-to-end script over stdio passes (argument validation, document restored); new / open / new run in sequence on the live window, ending on a fresh Untitled document; build and protocol tests pass.

**Not verified / not exposed:** saved construction planes of the document (`db.planes`, `SaveConstructionPlaneCommand`) — only the active plane is set; several viewports (one was open); opening a file written by another version of Plasticity or a large one; `open_document` while the window is minimized.

Committed, merged into `main` and published. The MCP client must be restarted to see the new tools.

## Full command coverage — where it stands (2026-10-04)

All ten blocks of the plan are done: **143 tools** (59 before the plan). Left out, each for a stated reason:

| Command | Why |
|---------|-----|
| Split Segment, Insert Knot | Position comes only from the pointer; needs a proxy on a private field. Covered by `cut` on curves and `subdivide_curves`. |
| Place, Copy / Paste with Placement | Placement comes only from clicks on snap points. Covered by `copy_bodies` / `create_instances` + the transform tools. |
| Dimension | Its data is built inside the UI command. Covered by `refillet`, `scale_faces`, `offset`, `move_faces`. |
| Set units, set grid | No command; direct writes into settings. |
| Save under the document's own name | Native save opens the system dialog. |
| Align, PolySplines, xNURBS, Square, Rebuild Face (explicit); IGES, SAT | Studio edition only. |
| Publish to Plasticity Share | Uploads the document to the web. |
| Display toggles (curvature, points), freestyle transforms | Excluded by the plan. |
| Volume, area | Not a Plasticity command, and the kernel binding does not expose them. |

Other ideas (not agreed yet): transforming and hiding reference meshes; opening `.plasticity` files is in block 19.

**Documented for readers of the repository (2026-10-04, on the Designer's request):** `docs/coverage.md` — Plasticity command → tool with the limits of each, the commands that are not available and what to use instead, where a tool differs from the command, general limits. The root `README.md` has a short "Coverage and limits" section pointing to it; `mcp-server/README.md` got a current introduction and one table per tool family (the single long table was broken by blank lines in three places). No code changed.

## Tests on real parts

### Nikon F2 from a three-view drawing — stages 1–3 ✅ (2026-10-04, ~0.5 h)

Source: a 640 px blueprint with dimensions (top, front, bottom views), given by the Designer. Plan agreed: seven stages (1 body, 2 finder, 3 mirror box and mount, 4 top controls, 5 front details, 6 bottom, 7 fillets, checks, export); first stages 1–3, separate bodies in groups, files in `examples/nikon-f2/` (not committed).

Coordinates: X along the width, front of the camera towards −Y, Z up; origin on the lens axis, Y = 0 on the reference line of the top view.

Built through the MCP client only (about 45 tool calls): six Solids, all valid by `check_bodies`, in two groups.

| Body | How | From the drawing | Estimated |
|------|-----|------------------|-----------|
| Top cover, Body shell, Bottom cover | closed polyline → `fillet` of all corners → `extrude_profile` 71 → `cut` with two lines (one call, three pieces) → `fillet` 1.5 on the outer rims | width 86.1 + 61.5, height −33.2 … +37.8, depth −16.8 … +17.3 | corner chamfers 10 and R10; seams at z = +24 and −27 |
| Mirror box | polyline in the front plane → `fillet` of two vertices R8 → `extrude_profile` | width 59, bottom −30.5, flange face at 43.5 | front face at y = −40 |
| Mount ring | `create_cylinder` × 3, `boolean` difference twice (throat through ring and box, then a counterbore) | throat Ø44 | ring Ø56, counterbore Ø47.5 |
| Finder | `create_box` + `loft_profiles` between two rectangles (roof) + eyepiece box, `boolean` union; "Nikon" engraved 0.4: `create_text` → `scale_bodies` [1.64, 1, 1] → `move_bodies` → `list_regions` → `extrude_profile` of ten regions → `boolean` difference | base 52 wide, top 66.7, eyepiece 37 wide and 22.4 back, letters 5.5 high and 32 wide | front at y = −29, roof top 28 × 26, eyepiece height, font |

Findings:
- No tool failed. The one undo was my own mistake (an eyepiece box taller than the block it joins).
- `cut` with two cutter lines in one call gives all three pieces at once.
- `create_text`: the letter "k" of the built-in font comes as three overlapping outlines, which makes five regions; extruded together they become one Solid, so it works. The font is much narrower than the Nikon logo (19.5 mm at 5.5 mm height against 32 mm) — stretched with a per-axis `scale_bodies` on the curves.
- `extrude_profile` with regions of separate letters returns one Solid per connected group (six here), not one body.
- The Finder after the engraving has 102 faces and is valid.
- Reading the drawing: the figure that looks like "13.5" at the right of the top view is 43.5 (reference line to the mount flange) — it matches the pixels and the 46.5 mm flange distance.
- When the work began the document was empty with 37 undo steps that are not from this session (the default cube was gone). Nothing of it was undone.

Files: `examples/nikon-f2/nikon-f2-stage3.plasticity`, `.step`, `stage3-isometric.png`, `stage3-front.png`, `stage3-top.png`, `stage3-filleted-isometric.png`.

**Designer's rules for modelling, given after seeing stages 1–3 (2026-10-04)** — written into a new skill `~/.claude/skills/plasticity-mcp/SKILL.md`:
1. No bare edges: every visible edge gets a fillet or a chamfer, also at intermediate stages.
2. When information is missing — research on the internet; before building, a brief to the Designer (what, in which order, which dimensions are from his material / from research / estimated, edge treatment, what is left out), then wait for the go-ahead.

Edge pass on stages 1–3, done on that word: the engraving was undone, then Finder — roof and vertical edges R2, eyepiece R1; Mirror box — front rim R1; Mount ring — four rims chamfered 0.4; engraving redone. All six bodies valid.
- **Not treated:** the edge where the Finder's walls meet the roof slopes (z = 53.3). `fillet` R1 on it together with the eyepiece edges failed in the kernel (`PK_BODY_fix_blends` 16065); it crosses the R2 corner fillets made just before. The right order would have been that loop first, the corners after. Also left: the edges inside the engraved letters (0.4 mm deep) and the flush seams between the covers and the shell.
- **Missed and fixed after the Designer pointed at it:** on the Mirror box only the rim of the front face was rounded; the two top edges running back to the body (x = ±29.5, z = 37.8) stayed sharp. Filleted R1 afterwards — this time crossing the corner fillets worked. The skill now says to go through all outer edges of a body, not one face's rim.
- **Finding about the tools:** `get_body_topology` has no filter. Edges of a body with 73 edges cost about 20 thousand tokens, and after the engraving the Finder has 337 edges — picking edges on a detailed body is not practical. Hence the rule "treat edges before fine detail". A filter (by box, by face, by kind) would remove the problem — an idea for the server, not agreed.

Research (2026-10-04): the F2 with the DE-1 finder is 152.5 × 98 × 65 mm (Wikipedia, "Nikon F2"); the F mount has a 44 mm throat and a 46.5 mm flange distance (Wikipedia, "Nikon F-mount"). The model is 152.5 wide with the lugs to come, 99.9 high and 65.9 deep — the height follows the drawing (33.2 + 66.7).

Open: on the drawing a column about 19 mm across stands at the place of the shutter speed dial (x = −35.2), as tall as the prism (67.8), with "B 1 2 4" on its side and an ASA scale on top. A plain F2 has a low shutter speed dial there; what the column is was not identified — asked the Designer.

### Nikon F2 — stages 4–6 ✅ (2026-10-04, ~0.5 h)

Built on the Designer's "go" to the brief; the tall column at the shutter speed dial is made as drawn (he did not say otherwise). 22 Solids in five groups (Body, Finder, Top controls, Front, Bottom), all valid by `check_bodies`.

| Group | Bodies |
|-------|--------|
| Top controls | Advance lever (hub + arm), Shutter release (collar + button), Shutter speed dial (the column, Ø18 × 30), Rewind knob |
| Front | Self-timer (hub + lever), DOF preview (ring + button), Sync terminal, Lens release button, Strap lug left / right |
| Bottom | Tripod socket (ring boss; the 6.35 hole is cut into the Bottom cover), Battery cover with a coin slot, Back lock, Rewind button, Motor coupling, Rewind coupling |
| joined into existing bodies | the lens release boss → Mirror box; the hinge strip (left, 2.9 out) and the latch strip (right, 2 out) → Body shell — the overall width is now 152.5 as on the drawing |

How: every round part is one closed polyline (half section with the chamfers already in it) → `revolve_profile` about its axis, also about a diagonal axis for the strap lugs. 19 revolves, none failed, an edge of the profile lying on the axis is accepted. The two levers are polylines → `fillet` of the curve corners → `extrude_profile` → `fillet` of both rims → `boolean` union with their hubs.

Findings:
- This way a part costs three small calls and no topology read, against about 20 thousand tokens for reading the edges of one finished body. Chamfers put into the profile are the cheap way to keep the "no bare edges" rule on round parts.
- `extrude_profile` of a closed polyline went **down** (−Z) for the advance lever arm: the direction follows the winding of the points, as the tool description warns. Corrected with `move_bodies`.
- `boolean` union of two bodies that only touch by a face (lever on its hub) works.
- Profiles in one plane can be created in a batch and revolved one after another as long as they do not overlap.

Left out, as said in the brief: knurling, scales and numbers, screws, leatherette texture; also the fold-out crank on the rewind knob and the mirror lock-up tab at the DOF button. Estimated: heights and protrusions without a dimension on the drawing, the shape of the lever arms, the position of the strap lugs on the corner faces. Bare edges that remain: inside the coin slot and the engraved letters, the wall-to-roof edge of the Finder (see above), and the inner corners where joined parts meet.

Files: `examples/nikon-f2/nikon-f2-stage6.plasticity`, `.step`, `stage6-isometric.png`, `stage6-front.png`, `stage6-bottom.png`.

### Filter in `get_body_topology` — ✅ built (2026-10-04, ~0.5 h), found by the test

The Designer chose the filter over a helper script. `get_body_topology` takes two more optional arguments: `box` ({min, max}, mm) — only what lies inside: edges and curve segments with start, middle and end inside, faces by their centre, vertices and control points by position; `kinds` — only edges / segments of the kinds line / circle / curve. With a filter the result has `matched` counts; `faceCount` / `edgeCount` stay the totals. The filtering is done in Node after the read (`filterTopology` in `src/native/solids.ts`); the renderer side is untouched. 143 tools as before.

Verified over stdio on the open Nikon model, read-only (18 checks): the Finder's full edge list is 337 edges and 129 thousand characters; a thin box around the plane z = 53.3 returns exactly the 11 edges in that plane (4 thousand characters), the same ids as in the full list; `kinds` alone and together with `box`; faces by centre; an empty box; refusals (min above max, empty or unknown kinds, box without max); the document is untouched. Build and protocol tests pass.

**Not verified:** the filter on a curve (segments, vertices, control points — no curve in the document); no check was added to `smoke:native`, because it runs only in an empty document and the window holds the model — to add when the document is free. Not built: a filter by convexity (concave / convex) — the kernel binding gives no normal at a point of a face, so it cannot be computed reliably.

The MCP client must be restarted to see the new arguments. Not committed.

### Nikon F2 — merge pass, in progress (2026-10-04)

Designer's rule for it: merge what is one piece in reality, keep what is a separate part (a cover stays a cover). Done before the client restart, without the filter:
- Mirror box (with the lens release boss) → **Body shell** (id 246, 60 faces); Tripod socket → **Bottom cover** (id 247). Both valid.
- **Self-timer** rebuilt (id 335, in group Front): the lever now starts 0.5 inside the hub (y = −19.3) with both rims rounded R0.5, so its walls meet the hub face (y = −19.8) at a right angle — a junction that can be chamfered.
- Kept separate: Top cover 243, Bottom cover 247, Mount ring 250, Finder 253, strap lugs 313 / 314, Sync terminal 309, and the moving parts (290, 294, 295, 296, 308, 322, 324–328).
- Copy of this state: `examples/nikon-f2/nikon-f2-merge-wip.plasticity`.

To do after the restart, picking edges with `box` (thin boxes; ids must be re-read):
1. Body shell 246 — chamfer 0.6 on the concave junctions: mirror box sides with the front face (lines at x = ±29.5, y = −16.8, z −27…24; the right one is interrupted by the boss), the boss with the mirror box side (two lines on x = 29.5 at z ≈ ±4.96) and with the front face (arc on y = −16.8, r 6.5 about x = 33.7, z = 0), the hinge strip (x ≈ −86.1, y −4.9…0.9, z −26.5…23.5) and the latch strip (x ≈ 61.5, y ±2, z −26.5…23).
2. Bottom cover 247 — chamfer 0.4 on the circle r 5 at z = −33.2 about (−3, −2.5).
3. Advance lever 290 — chamfer 0.4 where the arm meets the hub (on the cylinder r 9 about (−70.5, 0), z 39.3…41.8).
4. Self-timer 335 — chamfer 0.4 on the edges in the plane y = −19.8.
5. Finder 253 — rebuild: box + roof loft + eyepiece → union → fillet the wall-to-roof loop R1 and chamfer the eyepiece junction first, then corners and roof R2, eyepiece rims R1, engraving last.
6. `check_bodies`, screenshots from several sides, save, STEP, report.

**Done after the restart (2026-10-05), with the filter through the MCP client** — 20 Solids, the changed ones valid:

| Junction | Result |
|----------|--------|
| Tripod boss ↔ Bottom cover (circle, closed) | chamfer 0.4 ✅ |
| Advance lever arm ↔ hub (closed loop of 10 edges on the hub cylinder) | chamfer 0.3 ✅ |
| Self-timer lever ↔ hub (open chain of 5 edges) | chamfer refused twice (`PK_BODY_fix_blends` 16065), **fillet 0.4 ✅** |
| Lens release boss ↔ mirror box side and body front (closed loop of 7) | chamfer 0.5 ✅ |
| Hinge strip ↔ body side (closed loop of 10), latch strip (closed loop of 10) | chamfer 0.4 ✅ |
| Eyepiece ↔ Finder back wall (closed loop of 8) | chamfer 0.4 ✅ |
| **Mirror box sides ↔ body front** (the main junction, lines at x = ±29.5) | **refused**, chamfer and fillet, also one straight edge alone (`PK_BODY_fix_blends` 16053) |

Why the main junction fails: the mirror box is taller than the Body shell it is united with (it runs on in front of the Top cover and the Bottom cover, which are separate bodies), so the concave edge ends at the seams with nothing to cap the blend. It needs a decision about the split into bodies — open with the Designer.

**Finder rebuilt** (id 337): box + roof loft → all 16 edges (four walls' corners, wall-to-roof loop, hips, roof top) filleted R1.5 **in one call** — the loop that was refused before; the same loop without the vertical edges was refused again, so the rule is "edges meeting in a vertex go into one call with one radius". The eyepiece is now lower than the roof base (z 39…51), runs 0.5 into the back wall, is rounded R1 before the union and chamfered 0.4 on the junction after it. Engraving last (154 faces, valid).

Findings about the filter in use: a thin box around a plane returns the junction loop directly (8–13 edges, 3–4 thousand tokens); a box that is only roughly right returns too much (29 edges for the lever hub). A filter "edges of this face" / "edges between these two faces" would be more exact than a box — an idea, not agreed.

Files: `examples/nikon-f2/nikon-f2-merged.plasticity`, `.step`, `merge-isometric.png`.

### Nikon F2 — fine detail ✅ in part (2026-10-05, ~1 h)

Designer's answers: fine detail — yes; the main junction — leave the mirror box a separate part; commit — yes (`735d565`, filter + docs + skill + task.md, in `main`).

- **Mirror box separated again** from the Body shell: `cut` with one line along the front plane (the cutting plane coincides with the shell's front face — it worked). Mirror box keeps id 246, the shell is the new 358. The junction is now a seam between two parts.
- **Knurling** on five bands — shutter speed dial (lower dial and top ring), advance hub rim, shutter release collar, rewind knob. One cutter per band: a closed zig-zag polyline of 2N points around the knob (0.25 outside, 0.35 inside the radius; N = 36 / 28 / 32) plus an outer circle → the ring region from `list_regions` → `extrude_profile` → `boolean` difference. The cutter for radius 9 was reused twice with `copy_bodies`. A knob goes from ~10 to 100–260 faces and stays valid.
- **Screws**: 4 on the mount ring, 4 on the bottom — one slotted head each way (revolve + box difference), the rest by `copy_bodies`. Group "Screws".
- **Threads**: tripod socket (helix r 3.175, pitch 1.27, 4 turns → `sweep_profile` of a triangle → trimmed with a box by `boolean` intersection → union into the Bottom cover) and a cable-release socket in the shutter button (hole Ø2.6, 3 turns of pitch 0.5, rim chamfered 0.2 — the edge picked with `box`).
- **"MADE IN JAPAN"** engraved 0.3 into the Bottom cover: 21 of 26 regions extruded, 11 letter solids subtracted.
- 29 Solids in seven groups; the changed ones valid.

**Not done:** the numbers on the side of the shutter speed dial through `unwrap_faces` + `deform` — not attempted (the experiment named in the brief).

Findings:
- `create_spiral` with a fractional number of turns (3.2) came out 1.667 high instead of 1.6; with whole turns the height is exact. The `boundsMm` of a small helix overshoot in x (±1.5 for radius 1.3) although the swept thread is round — the bounds of the Wire, not its shape.
- A swept thread profile tilts with the helix and reaches lower than drawn (−34.42 for −34.1).
- The built-in font draws "A" as an outline plus a separate bar: one "A" is four regions and a counter; "P" and "D" have a counter region each. Picking the letter regions out of 26 was done by eye from the bounds.
- `copy_bodies` shows as more than one undo step in `undoDepth` (the description says one).
- Outputs that grow with the model: `group_bodies` / `move_to_group` print the whole group tree, `create_text` and `list_regions` one entry per outline — on a detailed model these are the expensive calls now.

Files: `examples/nikon-f2/nikon-f2-detailed.plasticity`, `.step`, `detail-isometric.png`, `detail-bottom.png`.

### EL-Nikkor 50 mm f/2.8 from Nikon's own drawing ✅ (2026-10-05, ~1 h)

The Designer asked for a lens of my choice built from a detailed drawing found on the internet. No dimensioned drawing of an F-mount Nikkor 50 mm was found (only overall sizes); a detailed one exists for the enlarging lens EL-Nikkor 50 mm f/2.8 on Nikon's site ("NIKKOR — The Thousand and One Nights No.9", figure captioned EL-NIKKOR 50mm f/2.8). The Designer chose it. It stands beside the camera (axis at x = 110, front up), group "EL-Nikkor 50mm", four Solids, all valid.

From the drawing: length 39.5, front to flange face 27.7, tail 11.8, largest diameter 47.5, mount thread Ø39 × 26 tpi, tail Ø34, front opening Ø33.5, rear glass Ø23, filter bore Ø40.5, front ring 4.35 wide. Estimated: the other diameters and band positions by pixels (5 px per mm), lens curvatures, depths of the bores.

- **Blocking and refining in one step**: the barrel is one revolved profile of 24 points with the chamfers in it; the aperture ring a second revolve; the two glasses are `create_sphere` ∩ `create_cylinder`.
- **Fine detail**: the aperture scale "2.8 4 5.6 8 11 16" engraved on the cylinder **through unwrap and deform — the experiment worked**: `unwrap_faces` of the barrel wall → flat Sheet at the origin (width = circumference, height = wall height) → text and 0.6 mm letter solids straddling the Sheet → `deform` of the twelve solids from the Sheet's face onto the cylinder face → `move_bodies` along the axis → `boolean` difference (331 faces). Knurling on the aperture ring (zig-zag cutter of 120 points), twelve flats on the front ring (cutter from `create_polygon` + circle), the M39 thread (helix, sweep, trim, union), an index dot (small sphere subtracted).

Findings:
- `deform` maps the Sheet's +y to **−z** of the cylinder here (the text came out upside down and under the aperture ring; moved along the axis afterwards) and the Sheet's +x clockwise seen from the front. The mapping has to be checked from the returned bounds each time.
- `set_view` with `fit` frames all bodies, also those put away by `isolate` — an isolated part cannot be framed. There is no tool to zoom on chosen bodies.
- `isolate` / `unisolate` list every body that changes visibility: about 10 thousand tokens each on this scene.
- Bounds of swept and deformed bodies are loose: after a `boolean` intersection with a box the reported box was larger than before; the barrel reports z max 4.554 after a cut that only removes material.
- Two revolve profiles in one plane that share a boundary segment are both accepted by id.

Not done: the filter thread (pitch 0.5), inner optics.

Files: `examples/nikon-f2/nikon-f2-with-el-nikkor.plasticity`, `el-nikkor-50.step`, `el-nikkor-isometric.png`, `scene-with-lens.png`.

### Compact results — ✅ built (2026-10-05, ~0.7 h), found by the test

The Designer asked how to make the expensive calls cheaper and approved the change "after the lens". All in the tools layer (`src/tools/output.ts`, `shared.ts`, `scene.ts`, `profiles.ts`); the native layer and its data are untouched.

- **One line where it fits**: results are still plain JSON, but an object or a list that fits in 200 characters is printed on one line — one body, edge or region per line instead of fifteen to twenty.
- **Usual values left out** of bodies and groups: `name: null`, `visible: true`, `locked: false`, `selected: false`, `materialId: null`; zero `faceCount` / `edgeCount` of a curve; empty member lists of a group except `bodyIds`. The description of `list_bodies` says how to read that.
- **Group tools** return what they touched (`group_bodies`, `ungroup`: no tree; `move_to_group`: the target group in `group`). `list_groups` gives the tree.
- **`list_regions` takes `box`**: only regions whose bounds lie inside (0.02 mm slack, as the bounds come from the display mesh); `total` is the number in the document.

Measured on the open scene (33 bodies): `list_bodies` 5.3 thousand characters (the same data indented: 10.2; with the dropped fields it was about 17), the Finder's 376 edges 88.6 against 144.9 thousand, `list_groups` 0.7 against 1.4. Verified: 12 checks of the formatter on its own (dropped and kept fields, output parses back to the same data, line width), 12 read-only checks over stdio; build and protocol tests pass.

**Not verified:** the mutating group tools with the new return shape (not called — they would change the document); `smoke:native` not run (the window holds the model) — it uses the native layer, which did not change. The older filter check script now fails one assertion because the Finder was rebuilt and has no straight edges in the plane it looked at — the script's assumption, not the server.

The MCP client must be restarted to see the new format. Not committed.

### `set_view` frames chosen bodies — ✅ built (2026-10-05, ~0.3 h)

On the Designer's word. `set_view` takes `ids`: with `fit` the camera frames only those bodies (their combined box), so one part of a scene can be looked at closely; without `ids` it frames every body as before, hidden and isolated-away ones included. What to frame is worked out before the camera moves: an unknown id is refused and the camera stays where it was. `ids` with `fit: false` and an empty list are refused by the schema.

Verified over stdio on the open scene (12 checks): framing the four lens bodies puts the target at their centre (110, 0, −15.2), a screenshot shows the lens filling the view (`examples/nikon-f2/el-nikkor-close.png`), an unknown id is refused without moving the camera, back to the whole scene, document untouched. Build passes. Not committed.

Checked through the MCP client after its restart (2026-10-05): `native_connect` and `list_bodies` answer in the compact format (33 bodies, one per line); `set_view` front with the four lens `ids` frames the lens, and the side screenshot (`examples/nikon-f2/el-nikkor-side.png`) shows the M39 thread (three turns), the knurled ring, the flats of the front ring and the tail — the silhouette of Nikon's drawing.

**Scale turned the right way up (2026-10-05, on the Designer's word):** the barrel was rebuilt (new id 469, same profile) and the text was drawn on the unwrapped Sheet already rotated by 180° — `create_text` with `xDirection` [−1, 0, 0], origin at (14, −2.175) — so that after `deform` it lands upright and in place without a move: letters at z −6.55 … −4.2, reading "2.8 4 5.6 8 11 16" left to right for a viewer outside. The mapping of the first run (Sheet +y → −z, Sheet +x → clockwise seen from the front) held for the rebuilt body. Flats, thread and index dot redone; four bodies valid; `move_to_group` with the new return shape and `list_regions` with `box` worked through the client. Committed before that: `688fa2b` (compact results, `set_view` ids).

**Lens put on the camera (2026-10-05, on the Designer's word):** the four lens bodies were turned 90° about their own axis (scale to the top), 90° about X (front towards −Y) and moved so that the flange face sits on the floor of the mount ring's counterbore (y = −42), axis on the camera's lens axis. Three calls (`rotate_bodies` twice, `move_bodies`). The tail (Ø34) and the thread (Ø39) go into the Ø44 throat; nothing overlaps the mount screws. A real M39 enlarging lens does not fit an F mount — this is a placement, not a fit. Copy: `examples/nikon-f2/nikon-f2-lens-mounted.plasticity`, screenshot `camera-with-lens.png`.

**Back of the body — brief given, waiting (2026-10-05):** the drawing has no back view; photos found (jshop.jp items C1981 back view, C1136 open back, C2474 top view). Proposed: Back door as its own body (rear 4 mm of the shell), leatherette pad, memo holder frame, a proper eyepiece (round ocular in the frame), the round contact on the rear of the top cover; all sizes by proportion from the photo — estimates.

### Nikon F2 — back of the body from photos ✅ (2026-10-05, ~0.7 h)

Designer's word: build from the references (there are no drawings), and where expedient and quick correct the differences from the photos. All sizes here are estimates by proportion from the photos (jshop.jp C1981 back view, C1136 open back, C2474 top view). 41 Solids in eight groups; the new and changed ones valid.

- **Back door** (id 511, group Back): the rear 4 mm of the Body shell, split off with `cut` along y = 13.3; its four rim edges chamfered 0.3 as the seam.
- **Back leatherette** (513): rounded rectangle 115.5 × 47, R4, raised 0.3, rim R0.2.
- **Memo holder** (515): frame 40 × 39 with clipped and rounded lower corners, 1.5 thick, window 30 × 29 recessed 0.9; both rims chamfered 0.25 in one call (16 edges, two closed loops).
- **Rear contact** (519): revolved part Ø9 on the rear of the top cover beside the eyepiece, on the rewind side. What it is on the real camera was not established.
- **Eyepiece** (520) and **Eyepiece glass** (523), group Finder: a rounded frame 27 × 19 standing up above the old eyepiece block, trimmed to the finder with `boolean` difference `keepTools`, with a round ocular recess Ø16 (chamfered mouth built into the revolved cutter, cut into the Finder too) and a glass disc.
- **Front leatherette** left and right (528, 527, group Body): pads 0.3 high beside the mirror box, rims R0.2, the self-timer, the DOF button and the lens release boss subtracted with `keepTools`.

Findings:
- `extrude_profile` of a rectangle made with the same `normal` went +Y for a positive distance on the back (y = 17.3) and +Y for a **negative** distance on the front (y = −16.8): the direction is not decided by the sign alone. Corrected with `move_bodies`; the bounds have to be read every time.
- `boolean` difference with `keepTools` can split the target: the left pad came back as two bodies (the main pad as a new id in `created`, the old id left on a sliver cut off by the DOF ring). The sliver was deleted.
- There is no shaded view from behind: `set_view` has one isometric direction and the axis views are X-ray, so the back was checked only in X-ray (`examples/nikon-f2/back-view.png`). An idea, not agreed: a `direction` for the isometric view.

**`set_view` takes a `direction` (2026-10-05, on the Designer's word, ~0.3 h):** instead of a view name, the vector from the model towards the camera — any side, shaded like the isometric view (the axis views stay X-ray). Either `view` or `direction`; a direction along Z is refused (that is top / bottom); works together with `ids`. Verified over stdio on the scene (13 checks): [1, 1, 1] gives the returned direction (0.577, 0.577, 0.577) and leaves the X-ray state after an axis view; with the Back door's id the target is its centre; refusals; back to the isometric view; document untouched. First shaded look at the back: `examples/nikon-f2/back-shaded.png` — door, leatherette pad, memo holder, eyepiece with its round ocular and the rear contact are where the photo has them. Build passes. Checked through the MCP client after its restart: `set_view` with `direction` [−0.6, 1, 0.5] alone (no `view`) is accepted and gives a shaded view of the back from the other side (`examples/nikon-f2/back-shaded-left.png`). Not committed.

Differences from the photos seen and **not** changed: the shutter speed dial is low on the photos — the tall column comes from the Designer's drawing and stays; the real finder roof is a peaked prism with leatherette, the model has a hip roof; the rewind knob has a fold-out crank; the advance lever has a plastic tip and another arm shape; the top cover has a step line at the back; the strap lugs carry rings; the memo holder has a slot at the top.

Files: `examples/nikon-f2/nikon-f2-back.plasticity`, `.step`, `back-view.png`, `camera-with-lens.png`.

Seen in the first close screenshot (before the turn): the aperture scale reads upside down when the lens stands front up (as recorded above); the knurling, the twelve flats, the index dot and the glass look right; the M39 thread is not visible from that side.

### `smoke:native` after the day's server changes — ✅ passed (2026-10-05)

The debt named in the three sections above (topology filter, compact results, `set_view` ids and direction — none of them run through the smoke test because the window held the model) is closed: the Designer opened a fresh Untitled document and `npm run smoke:native` passed in full — every check ok, none failed, 51 s, the document back to its baseline (the default cube). The renderer of that Plasticity session (running since 2026-10-04 22:38) was at 836 MB before the run and survived it.

**Checks for the new things added to the smoke test (same day, on the Designer's word):** a block `listingChecks` with 13 checks — the topology filter (box on edges, faces by centre, kinds, both together, an empty box, a curve's segments and vertices, no `matched` without a filter), the printed form of results (one body per line, usual fields left out), `set_view` framing a chosen body, a direction from behind, leaving the X-ray state, an unknown id refused before the camera moves, a direction along Z refused. First run: 382 ok and one failure — in the new check itself, which assumed every new body is unnamed, while Plasticity names a cylinder "Cylinder.001"; the expectation was corrected, not the formatter. Second run: **383 checks, all ok, 52 s.**

Still outside the smoke test, because they live in the tools layer and the smoke test drives the native layer: the `box` of `list_regions` and the return shape of the group tools (both exercised through the MCP client on the Nikon).

After the run the Nikon scene was reopened from `examples/nikon-f2/nikon-f2-back.plasticity` with `open_document` (41 bodies). The window is now on that file, not on an Untitled document: body ids and history start anew, and Plasticity's own Save would write into that file.

### Nikon F2 — second pass by the photos ✅ (2026-10-05, ~1 h)

Designer's word on the brief of seven differences from the photos: all of them; the shutter speed dial low, as on the photos; a conventional serial number. Plasticity was restarted by the Designer before the pass and launched with `native_launch`; the window is on `nikon-f2-back.plasticity`, the result is saved as a copy. 45 Solids in eight groups; the new and changed ones pass `check_bodies`. All sizes are estimates by proportion from the photos.

- **Shutter speed dial** (id 530, group Top controls): cut low with `cut` at z = 47.9 (10 mm above the cover instead of the tall column of the drawing); the upper part deleted.
- **Finder** rebuilt (531): a box plus a `loft_profiles` between a front trapezoid and a low back profile gives the peaked prism roof; 14 edges R1.2 in one call; the eyepiece base united and its junction loop chamfered 0.4; "Nikon" engraved 0.4 on the front (text scaled 1.64 along x for the wide letters). 145 faces.
- **Eyepiece** rebuilt (539) on the new finder: rounded frame, rim R1, ocular recess; the small step above the roof rounded R0.6. Eyepiece glass (523) kept.
- **Rewind crank** (565): arm with a fold-out handle on the rewind knob.
- **Advance lever tip** (566): a separate plastic tip over the end of the lever, rims R0.6.
- **Strap rings** (563, 564, group Front): `pipe` Ø1 on circles of radius 3 through the lugs.
- **Memo holder** (515): the slot at the top. **Top cover** (243): the step line at the back as a groove, and the serial number "F2 7000000" engraved 0.3 — a conventional number, not from a real camera.
- **Materials**: Black paint (1) on the covers, shell, mirror box, back door, finder, eyepiece, memo holder, advance lever, self-timer, lens barrel; Leatherette (2) on the three pads and the lever tip; Chrome (3) on the dials, knobs, crank, buttons, lugs and rings, mount ring, bottom fittings, screws, aperture ring, rear contact; Glass (4, opacity 0.45) on the two lenses and the eyepiece glass.

Not done / left as it was: no numbers on the shutter speed dial; no leatherette on the finder roof; the advance lever keeps its arm shape; the purpose of the "rear contact" is still not established. The viewport is in a matcap shader mode, so the materials are assigned but were not seen in a screenshot.

Findings:
- `set_view` with `direction` [0.5, 1, 0.6], first camera call of this Plasticity session: the returned direction was (−0.36, −0.86, 0.35) — the model was shown from the front instead of from behind. The same call repeated gave (0.39, 0.79, 0.47). **Not a server defect, as far as it can be told:** the Designer was moving the viewport by hand at that moment, and the camera ended where he left it. Tried again on his word to fix it — four calls in a row (the same direction, turns to the opposite side, after the axis view front) all returned the asked direction; not reproduced, code not changed. The tool reported the real direction, which is how the wrong view was noticed.
- **Check added on the Designer's word (~0.3 h):** `set_view` with `direction` (and the isometric view) now fails with "The camera did not reach the asked direction: it looks from […]" when the camera rests somewhere else, instead of returning that other direction in silence; nothing is framed in that case. Verified over stdio on the scene: the direction script as before (13 checks ok, no false alarm), and a race of two servers turning the camera at the same time (32 calls: 20 returned their own direction, 12 failed with the new error, none returned a foreign direction). Not in the smoke test — it needs a second mover. The axis views (Plasticity's own navigation) are not checked this way.
- The region normal of text on a vertical face decided the sign of the engraving depth again (−0.4 for a normal along −Y).

Files: `examples/nikon-f2/nikon-f2-v2.plasticity`, `.step`, `v2-front.png`, `v2-front-close.png`, `v2-back-close.png`.

### Compact catalog — ✅ built (2026-10-05, ~1.5 h)

Asked by the Designer after a look at other MCP servers (`Mesteriis/plasticity-mcp` — a small default catalog plus one dispatcher tool; `build123d-mcp` — feedback tools; READMEs only were read, not the code). Of the ideas worth taking he chose this one first; the brief was agreed ("the 23 fit; write it into LM Studio").

- Start argument `--catalog=compact` (`src/tools/catalog.ts`, wired in `index.ts`). Without it, or with `--catalog=full`, the server is as before: 143 tools. An unknown value stops the start.
- The compact list: 23 core tools (`CORE_TOOLS`, what the Nikon was built with) plus two new ones — **25 tools, about 5.0 thousand tokens instead of about 24.8 thousand** (measured on `tools/list`: 20 034 of 99 396 characters).
- `find_tools`: full definitions (description + input schema), one per line — by `names`, by the words of a `query` (word match, plural folded; the name counts 3, the first sentence 2, the rest 1, each weighted by how rare the word is among the tools), by `family`; `limit` 5 by default, 20 at most; `total` says how many matched. Its description names all 143 tools by family.
- `call_tool`: any tool by `name` with `arguments`; the same handler, so the same argument checks and the same result. In compact mode the unlisted tools also still answer to a direct call by their own name.
- Nothing changed in the tools themselves, in the full mode or in the smoke test.

Verified:
- `src/catalog.test.ts` (no Plasticity needed, added to `npm test`): 25 checks ok — mode argument, both catalogs, search by query / names / family, refusals, `call_tool`.
- Over stdio against the live Nikon scene, two servers side by side (scratch script, reads and one camera move): 143 and 25 tools; 14 natural queries each found the wanted tool within the first five (12 of them in first place; "split a body with a plane" found `cut` only in fifth place, "assign material colour" found `set_material` in third); `list_groups` through `call_tool` gave the same text as the direct call in the full server; the tool's own argument check and an unknown name come back as errors.

The Designer's LM Studio entry (`~/.lmstudio/mcp.json`, outside the repository) now starts the server with `--catalog=compact`; LM Studio has to be restarted. **First try with Gemma (2026-10-05, the Designer, in LM Studio; seen by me only on his screenshot):** with a six-line system prompt (units, `native_connect` first, no bare edges, ids change after every operation, `find_tools` / `call_tool`, check and screenshot) and the task "plate 40 × 30 × 10 with a Ø8 hole through the middle, outer edges R2, a screenshot" the model built it correctly — box, cylinder, `boolean` difference, fillet of all outer edges, isometric screenshot. That task needs only the core tools; whether a small model manages the two steps (find, then call) for a tool outside the core is **still not tried**. Note for the Designer's setup: the system prompt goes into LM Studio's System Prompt field, not into Conversation Notes.

**Second try (same night, his screenshot):** "engrave TEST 0.5 deep into the top face, then a mirrored copy across the YZ plane" — the model found and ran tools outside the core (text, mirror) through `find_tools` / `call_tool`: the mirrored copy is right; the text was cut where the hole is, so only the two T's are whole (my task was badly put — the centre of the plate is the hole), and the text curves were left in the scene.

**Found: Plasticity closes after Gemma's turn.** The Designer's report. What was established (read-only look at the processes and logs): the Plasticity window Gemma works in is started by her own `native_launch` and is a child of LM Studio's server process (`Plasticity.exe` parent = `node … index.js --catalog=compact`); LM Studio replaces that server process often (two different process ids within 40 seconds); the earlier Plasticity instances were gone with no crash report (Crashpad untouched, nothing in the Windows Application log) and nothing in our server closes Plasticity. So the window is taken down together with the server process that started it — **the mechanism (process tree or job object) is not established.** Unsaved work in such a window is lost. Way round without code: Plasticity started from a long-lived process (Claude's `native_launch`), Gemma only connects. Fix on the Designer's word: `native_launch` starts Plasticity outside the server's process tree — on Windows through the system's process service (WMI `Win32_Process.Create`, called through PowerShell), falling back to the old child process with a line on stderr when that fails (`startOnItsOwn` in `src/launcher.ts`). Verified after the Designer closed Plasticity (scratch script `e2e-launch.mjs`, 10 checks ok): a server launched Plasticity — its parent is `WmiPrvSE.exe`, not the server; the window is visible and a screenshot works; the server was then killed with its whole process tree (`taskkill /T /F`) and Plasticity stayed; a new server found the same window, connected and read the scene. In LM Studio (the Designer, same night): a full turn of another local model (Nemotron) ran in the window started by that check, and Plasticity stayed open afterwards. **Not verified:** a window started by LM Studio's own `native_launch` through the new path (the window in that turn was the one my check had started — same way of starting, another caller), and the case of a job object (not simulated — a process created by the system service is outside the client's job by construction).

That turn was also the first hard task for a local model: the Nikon F2 drawing with "make 3d model use plasticity". Result (his screenshot): a box with rounded edges, a cylinder for the lens and a small cylinder on top — three primitives, no dimensions taken from the drawing, no further passes; the tool calls themselves (`check_bodies`, `set_view`, `screenshot` at the end) went through. So the server works for a small model; what is missing is on the model's side — reading a drawing and planning in stages — and the six-line system prompt has nothing of the skill's order of work. The smoke test was not run after the change (the launcher's other steps are untouched). Not committed: `src/launcher.ts`, `mcp-server/README.md`, `task.md`. The core set is a judgement from one test model (a camera); surface or curve work may want another.

### Modelling rules served by the server — ✅ built (2026-10-05, ~0.7 h)

On the Designer's word after the tries with local models ("add the rules from the server; I know the local ones are weak").

- New tool `modelling_guide` (`src/tools/guide.ts`, family `guide`): without arguments the rules — basics (units, axes, start), the order of work in four stages, and the rules on sizes, the plan before building, edges, ids, checking, screenshots — 1 842 characters, about 460 tokens. With `topic` (`drawing`, `blocking`, `edges`, `merge`, `detail`) the detailed rules of one stage. Text only: needs no connection, changes nothing.
- The server now sends `instructions` at connection ("… Before modelling call modelling_guide and follow it"); whether LM Studio passes them to the model is **not known**, so the tool's own description also says "Read this first" and it is the first tool in both catalogs.
- It is a core tool of the compact catalog. Counts now: **144 tools** in the full catalog, **26** in the compact one (24 core + `find_tools` + `call_tool`), about 5.1 thousand tokens.
- The text is a condensed form of the skill; both skill copies carry a line saying that a changed rule has to be changed in `guide.ts` too. Two texts can drift — accepted.

Verified: `npm test` (catalog test now 33 checks, among them: every tool name written in the guide exists in the server); over stdio in both catalogs — instructions arrive, the guide is listed first, rules and a topic come back without Plasticity, an unknown topic is an error; the catalog script against the live window again all ok with the new counts. **Not verified:** whether a local model actually calls the guide and works better with it — the Designer's next try. His six-line system prompt in LM Studio can stay or be cut down to "Call modelling_guide first".

**First try with the guide in place (the Designer, Qwen in LM Studio, the same Nikon drawing and prompt; LM Studio picked the new build up without a restart).** Looked at in Plasticity afterwards (read-only: `list_bodies`, `check_bodies`, front and top views): one valid Solid `nikon_camera`, 252 faces, 514 edges, 64 undo steps, 169 × 85 × 93 mm. What is there: body with rounded edges, mount ring with a recess, two front buttons, finder as two stacked rounded blocks with a window, two knobs and a small button on top, a lever bar, strap lugs, a plate on the bottom. Against the drawing: the body width (about 153 mm) and height (about 67 mm) are close to it, the depth is about twice too large (about 70 mm against 34), the lens axis is in the middle instead of 86.1 / 61.5, the finder is not a prism, the lugs sit at mid-height. Against the guide: everything is united into one body, moving parts included (the merge rule says to keep them apart); no fine detail. Far more than the three primitives of the earlier model — but it is another model, so **nothing can be said about what the guide itself changed**; Plasticity stayed open through the whole run. From the Designer's screenshot of the call list (qwen3.8-27b, prompt "make 3d model" with the drawing): **`modelling_guide` was the model's first call**, then `native_launch`, `native_connect`, `modelling_guide` again, and then — before building — a plan with sizes read from the drawing, as the guide asks: body 152.5 × 70.5 × 66.7 (152.5 is the sum of the drawing's 2.9 + 86.1 + 61.5 + 2), mount Ø59 with a Ø52 step, axis height 33.3 (drawing: 33.2), knob diameters, the list of details. So the guide is found and followed by a local model. Where it went wrong is in reading the drawing: 66.7 (height above the axis) taken as the body height, the depth, and the 86.1 / 61.5 split used only as a sum, not as the place of the lens axis.

**Gemma did not call the guide (the Designer's screenshot, gemma-4-31b, a picture of a spaceship, "make a 3D model of the ship"):** `native_launch`, `native_connect`, then `create_box` at once. His system prompt in that chat was still the old six lines, which say "Start with native_connect" — so the model did what the prompt said; that the tool's "Read this first" or the server's instructions would have been enough without that prompt is not shown either way. **Made on his word (~0.4 h):** in the compact catalog a `native_connect` that succeeds before `modelling_guide` was called carries the rules in its answer, once per server process (also through `call_tool`; not after a failed connection; the full catalog is unchanged — `compactCatalog` in `src/tools/catalog.ts`). Verified: catalog test (now 39 checks) and against the live window over stdio — compact: the first `native_connect` returns its JSON followed by the rules (2 124 characters), the second is plain; with the guide read first it is plain; full catalog plain. A model that has the rules in its context may still not follow them — not verified with Gemma. Next try by the Designer (his screenshot): with the system prompt cut to the one line "Call modelling_guide first and follow it." Gemma called `modelling_guide` as its first call and planned by it (shape the main parts, then fillets on the edges). That shows the one-line prompt works for Gemma; the fallback through `native_connect` was not exercised in that run, since the guide was read first. The result of that run, looked at in Plasticity (read-only; reference — a top view of a needle-nosed aircraft with a blended body, swept wings and twin tails): one valid Solid `Fuselage`, 26 faces, 650 × 285 × 54 mm, 75 undo steps — a square bar, a cylinder for the nose, two flat wing plates and a small dome; five helper curves (`Footprint`, two lines, two wing profiles) left in the scene. The outline was drawn first, so the model did start by blocking, and stopped there: no refining, edges sharp, no comparison with the reference. A free-form shape like this is outside what box / cylinder / extrude can give, and the guide said nothing on choosing the way to build a form.

**Two general rules added on the Designer's word (~0.3 h), in the guide and in both skill copies:** (1) choose the way to build a form by its kind — straight walls: extrude a profile; round: revolve; sections that change along the length: loft; one section along a path: sweep; a symmetric form: one half and a mirror — with the steps of each in the guide's topic `blocking`; (2) a list "Before saying it is done" — every stage finished or named, edges treated and bodies checked, helper curves deleted, screenshots compared with the reference from the same sides, estimates and omissions said. The core rules are now 2 543 characters, about 640 tokens. `npm test` passes (all tool names in the guide exist). Not tried with a local model.

**The Designer's rule on the rules (2026-10-05):** they must be general — the order from blocking down to details, chamfers and the like — not aimed at the camera. Said when I proposed two lines against Qwen's two mistakes; those lines were **not added**. On the same ground the camera-flavoured examples in the guide were replaced by general ones (the axis of the main round feature instead of the lens axis; shafts, knobs, rings, bosses; a housing and its bosses, ribs and lugs; moving parts as "whatever turns, slides or is pressed"), and the first stage now says "from large to small: no part gets details while another is still missing". `npm test` passes. The skill's own examples were then gone through on his word in the same way, in both copies (the user-level one and `skills/plasticity-mcp/SKILL.md`): the list of one-piece parts and of parts that stay separate, the knurling heading, the inscriptions line, the chamfer line, the one-call fillet example (it described the finder's roof), the junction example (it described the mirror box) and the list of round parts now name no camera part; the rules themselves are unchanged.

**OpenCode (2026-10-05):** on the Designer's word the server is registered in his OpenCode config (`~/.config/opencode/opencode.json`, section `mcp`, outside the repository) with the full catalog; he will try it with the model Muse Spark. First run there (his screenshots; the model shown is "LongCat 2.5 Preview Free", the same aircraft reference): the model gave a brief in the form the rules ask for (reference, sizes with a source and a scale, a table of bodies with the method for each — loft, extrude, mirror, revolve — an edge plan, estimates named), asked before building, lofted the fuselage through eight closed sections, built wings, tails, nacelles and a canopy, and after `fillet` and `chamfer` were both refused on the six long edges that meet in the tips it found edges the kernel accepts by itself. Its closing report follows the "before saying it is done" list. Checked in Plasticity afterwards (read-only): one valid Solid, 187 faces, 501 edges, 84 × 207 × 16 mm, 124 undo steps, no helper curves left — as reported; stars on both wings and text on the fuselage are there. Not as reported: the span is 84 mm, the brief said 100; the long edges of the fuselage look sharp in the views (the report says filleted — not checked edge by edge). Against the reference: the fuselage is a thin needle along its whole length where the reference widens towards the tail, and the wings are separate deltas, not blended into the body. The sizes "from public specs" in its brief are of a fictional aircraft and were not verified by anyone. Still: the first run of another model that went through all four stages on the server's rules alone.

### `export_drawing` knows Bezier curves — ✅ fixed (2026-10-05, ~0.5 h), found on the Nikon

The Designer asked for an SVG of the camera from all sides; `export_drawing` failed with "a projected geometry type this exporter does not know: 3009". Probed read-only on the open scene (45 Solids, front view: 6 707 segments, 531 of type 3009): a segment of this type holds `count` control points — 475 with three points, the rest with a multiple of four (4 to 168). Three points are one quadratic Bezier (start, control, end): at 74 of 76 joins of bent pieces the control point of one, the shared point and the control point of the next lie on one line (median 0.15 degrees), while the chords turn there by a median of 32 degrees. A multiple of four is a chain of cubic pieces: at all 382 joins the end of a group of four equals the start of the next, and the tangents continue. They come from the edges of engraved text and of lofted faces — no simple part had them, so the smoke test never met the type.

`src/drawing.ts` now draws type 3009 as an SVG path (`Q` for three points, `C` pieces for a multiple of four, a new `M` where pieces do not meet), measures it on the curve and refuses any other number of control points by name. New `src/drawing.test.ts` (10 checks, in `npm test`). Result on the Nikon through the freshly built server: `examples/nikon-f2/nikon-f2-views.svg` — front, back, left, right, top, bottom and isometric on one sheet 990 × 134 mm, visible lines only (14 015 of them), front view 152.5 × 101.7 mm as the model; rendered with headless Chrome and looked at (`nikon-f2-views-preview.png`): outlines, knurling and the engraved "Nikon" are right. Not run: the smoke test (needs an Untitled document), the same export with hidden lines. The MCP client of this session still holds the old build — a restart is needed for its own `export_drawing`. Committed after the tag: `v0.1.0` (on `6ce1bca`) does not hold this fix — whether to move on to `v0.1.1` is the Designer's open decision.

Still open from the same comparison (not agreed): volume / area / centre of mass from an exported mesh (~1.5 h); several views in one screenshot (~1.5 h); named checkpoints (~1 h).

### Mountain bike (2026-10-12)

A full hardtail MTB built from a geometry chart (Vitus Sentier 29 2019, size M; sources in the session report) and component specs found on the web. Files: `examples/mountain-bike/mtb_final.plasticity` (31 Solids, six groups: Frame, Fork+Cockpit, FrontWheel, RearWheel, Drivetrain, Seat), `examples/mountain-bike/mtb_blocking.plasticity` (checkpoint after blocking), screenshots `examples/mountain-bike/mtb_iso_front.png`, `examples/mountain-bike/mtb_iso_rear.png`. All bodies pass `check_bodies`; helper curves are deleted.

Built: frame as one body (tubes, tapered head tube, stays, dropouts; junction fillets at head tube and seat tube), fork (lowers+arch, crown+stanchions+steerer+top cap), headset, spacers, stem, handlebar with grips, dropper post with saddle, wheels (rim+hub+28 spokes as one body, treaded tyre with 96 knobs, slotted 180 mm rotors, axles), crankset (spindle, two arms, 32T chainring with teeth), 12-speed cassette 10–51T with teeth, derailleur (body+hanger, cage, two jockeys), chain of 54 links along a computed path (tangent lines + arcs over chainring, 18T cog and both jockeys).

Edges left untreated (kernel refuses or too many): frame junctions at the BB shell (tiny intersection fragments), dropout plate outlines, stanchion/crown junction, derailleur cage (sliver edges from circle/rectangle union), saddle underside outline (rail junctions), teeth of chainring/cassette, chain plates. Left out: cables, brake calipers and levers, shifter, spoke nipples, valve.

Pedals reworked on the Designer's request (2026-10-12): flat pedal 105×105×12 with R10 corners, axle tunnel Ø22 through the platform, four rounded windows, 12 traction pins per side (Ø4, chamfered), spindle Ø14 with a hex nut at the crank; edges filleted R1.5, tunnel ends R1. Built once, mirrored for the left side; both in the Drivetrain group, `mtb_final.plasticity` re-saved, screenshot `examples/mountain-bike/mtb_pedal.png`.

Fork crown and cockpit reworked on the Designer's request (2026-10-12): the crown is now a forged-style profile (three Ø44 bosses — two over the stanchions, one around the steerer — joined by a bridge 26 high, filleted R3/R2), seated 10 mm below the lower headset cup (the old box crown overlapped the head tube by 18 mm — found and fixed); stanchion collars Ø40 under the crown, dust seals Ø40 on the lowers; stem faceplate 50×38×10 with four chamfered bolts and two rear clamp bolts; top cap bolt with a hex socket; lower headset cup chamfered 2.5. Screenshot `examples/mountain-bike/mtb_crown.png`.

Brake system built on the Designer's request (2026-10-12), group Brakes: rotors 180 rebuilt as a braking ring R73–90 with 12 slots and 24 holes, six spider arms, a 6-bolt flange with chamfered bolts (one built, rotated into the wheel plane, copied to the front); post-mount calipers 64×30×35 with a 3 mm rotor slot (front behind the left fork leg at 160° from the axle, rear on the left chainstay at 22°), adapters with two bolts (front) and plain (rear); brake levers (clamp, master cylinder body, bent blade 85 mm, reach-adjust screw) built once at the origin, tilted 30° down, swept to the bar angle, mirrored; hydraulic hoses Ø5 swept along splines (front down the left leg, rear along the down tube and left chainstay). Untreated: rotor ring circles (0.4 mm chamfer skipped, ids buried among the hole edges), hose ends. Screenshots `examples/mountain-bike/mtb_brake_front.png`, `examples/mountain-bike/mtb_brake_rear.png`.

Cassette, chainring and derailleur reworked on the Designer's request (2026-10-12): six rounded windows through the five big cogs (28–51T) between r 36 and 48; lockring Ø38×4 with 12 notches on the 10T (first attempt at Ø34 sat inside the carrier bore and did not union — the bore is Ø35.2); four arc windows in the chainring spider (r 28–45); derailleur rebuilt as B-knuckle with pivot, two parallelogram links, P-knuckle with clutch cover, rounded hanger plate with bolt — one body, fillets R4; jockey wheels now 11-tooth with hubs. Screenshot `examples/mountain-bike/mtb_derailleur.png`.

Small hardware added on the Designer's request (2026-10-12): bolt-head prototypes (M4 cross-slot, M5/M6/M8 hex-socket, Ø20 cap, Ø18 cap nut, Ø14 axle head) built once at the origin with chamfers and sockets, then copied/mirrored into place and sunk 0.3 mm into their parts before union (face-to-face contact does not union). Placed: derailleur (cage pivot and B-pivot heads, two limit screws, cable clamp bolt with washer, jockey bolts on the cage), thru-axle levers and heads on the left ends of both axles with cap nuts on the right, crank pinch bolts and spindle cap on the left arm, seat clamp ear with bolt, two dropper-head bolts, two bottle-cage bolts on the down tube, lever clamp and grip bolts. Screenshot `examples/mountain-bike/mtb_hardware.png`. Not done: chamfers on the cage plates (sliver edges), fillets on the parallelogram links.

Saddle rebuilt on the Designer's request (2026-10-12): sporty shell 262 long lofted through six D-sections (open spline top + line bottom joined into closed wires; a closed spline through the bottom corners overshot by 40 mm and was dropped; the loft had to go through list_regions ids because the joined wires were reported ambiguous), end faces filleted R4; rails Ø7 swept along a spline, mirrored, joined by a crossbar at the tail; two coil springs (helix r12, 4 turns, wire Ø4) with washers between the crossbar and the shell. Shell and rails are separate bodies in the Seat group. Loft bulges to 164 mm wide between the 200 and 250 sections (intended 130) — left as is. Screenshot `examples/mountain-bike/mtb_saddle.png`.

Dropper head fixed on the Designer's request (2026-10-12): the old axis-aligned box (which left a wedge gap over the tilted post) was cut away; new head = round neck continuing the post axis, lower and upper clamp plates with half-round grooves for the rails, two M6 bolts through both plates; a 2 mm slit cut into the back of the seat tube under the clamp. All one body with the post.

Diamond knurl on the grips on the Designer's request (2026-10-12), the unwrap/deform way: unwrap_faces of the grip wall gave a 100.5×125 Sheet at the origin; 29 groove bars (1.2 wide, 1 thick, straddling the sheet) at +35° via array_rectangular, mirrored to −35°; one boolean intersection of all 58 bars with a box the size of the sheet trimmed them and, because they cross, merged them into one lattice body; deform carried the lattice onto the cylinder wall in one call; difference cut 0.5 mm grooves. The lattice was mirrored across the bike's centre plane for the left grip. Each grip is now about 2060 faces, both valid. Screenshot `examples/mountain-bike/mtb_grip.png`.

Brake levers and shifter reworked on the Designer's request (2026-10-12): lever = clamp ring (chamfered) with boss and bolt, round master-cylinder reservoir Ø22×45 with filleted cap and two screws, bleed screw, pivot block R2.5, pivot pin with head, blade lofted through three rectangles (8×8 at the root to 4×7 at the hooked tip, filleted R1.5), reach-adjust screw; built once at the origin, tilted 30°, swept to the bar angle, mirrored. Small parts that straddle a fillet corner refuse to union (PK_BODY_boolean_2 21653) — moved onto flat faces. Trigger shifter (right, inboard of the lever): clamp ring, body 53×30×22 R4 with indicator window, bridge, main and release paddles, cable exit; shift cable Ø4 swept down the right side of the down tube and right chainstay to the derailleur cable bolt. Dropper remote not built (not asked). Screenshot `examples/mountain-bike/mtb_lever_shifter.png`.

Dropper remote built on the Designer's request (2026-10-12): left side of the bar inboard of the brake lever — clamp ring, body 30×20×14 R3, bridge, thumb paddle 32×16×4 R1.5, cable exit, pivot bolt; built at the origin like the shifter, swept to the bar angle, mirrored to the left (original discarded). Cable Ø4 swept along a spline down the left side of the top tube to a cable stop on the dropper body (the first spline overshot 40 mm below the top tube at the turn into the seat tube — fixed with two extra points). Screenshot `examples/mountain-bike/mtb_dropper_remote.png`.

Cable routing fixed on the Designer's remark that cables ran through the frame (2026-10-12): all four lines rebuilt — the front hose went through the left fork leg under the crown, the rear hose and the shift cable clipped the BB shell and the chainstays, the dropper cable entered the seat tube; the rear hose also crossed the left chainstay on its way to the caliper and now comes in over the stay from above. Clearance verified with a boolean trick: copy the cable, intersect the copy with the frame / fork with keepTools — "no effect" means no overlap, a result body shows where they meet; copies deleted afterwards. Extra spline points were needed to stop the splines bowing into the tubes between far-apart points.

Brake levers re-angled on the Designer's remark that they stuck out (2026-10-12): each lever turned a further 5° down about the bar axis (35° in all) and 25° toward its grip about the vertical through its clamp, so the blade now runs along the bar in front of the grip; the mirrored left lever needs the opposite sign about the bar axis. Both hoses rebuilt from the new reservoir fronts (positions computed by replaying the transform chain in Python).

Brake levers rebuilt again on the Designer's remark that the blade stuck out forward at 90° to the bar (2026-10-12): the master cylinder now runs from the clamp outward along the bar (20° forward of it), the pivot block sits at its outer end, and the blade is lofted along the bar in front of the grip (local y −48…−125, 28–38 mm forward of the bar axis) with a down-hook at the tip; whole lever tilted 30° down about the bar, swept to the bar angle, mirrored. Hoses leave the inboard end of the body. Verified in the top view: blades parallel to the bar in front of the grips.

Previews (2026-10-12, taken from the Designer's own save `bicicle.plasticity`, 45 bodies, same model): `examples/mountain-bike/view-front|back|left|right|top|bottom.png` (axis views, X-ray) and `view-iso-front-right|rear-right|rear-left|front-left.png` (shaded). Committed with the model in `examples/mountain-bike/`.

Vector drawings (2026-10-12) through `export_drawing`: `examples/mountain-bike/drawings/bike-{front,back,left,right,top,bottom,isometric,sheet}.svg` (visible lines only — with hidden lines the whole bike, about 10–20 thousand visible lines per view, fails with "Maximum call stack size exceeded"; a server bug, recursion in the hidden-line pass) and `examples/nikon-f2/drawings/camera-{…}.svg` with hidden lines (camera from `nikon-f2-with-el-nikkor.plasticity`, 33 bodies, 1–3 thousand visible lines per view). The stray Wire "blade" left from the first lever build has been deleted; `mtb_final.plasticity` is the cleaned 44-body model.

Presentation boards (2026-10-12): `examples/mountain-bike/drawings/bike-presentation.png` and `examples/nikon-f2/drawings/camera-presentation.png`, one vertical 1600 px column each with all eight SVG drawings rasterised through resvg (the `mm` units in the SVG width/height attributes have to be stripped before resvg accepts the file; stroke widths were rescaled to about 1.6 px visible / 0.9 px hidden at output size).

Lessons for the server/skill: edge ids go stale after every change of the body and the server now says so; many-edge fillets on messy junctions fail — build tube ends inside the bodies they meet (the stay ends had to be trimmed after the union); the chain was cheapest as one link unit + `array_curve` + one union (54 bodies, OK).

### RC boat "CUBE" — form and engraved name ✅ (2026-10-18, ~2 h)

Built through **OpenCode** (compact catalog: 26 tools + `find_tools` / `call_tool`), Plasticity 26.1.3, Untitled document. Reference: the Designer's photo of an RC monohull with a bubble canopy, a rear wing on two fins, an air intake and two antennas. **No dimensions were taken from anything: web search was rate-limited (Exa free tier on this machine), so 800 × 230 × 110 mm and the bow / stern proportions are estimates by eye from the photo**, named as such to the Designer. Brief agreed in two parts: the form in full (blocking and edge treatment), plus "CUBE" engraved on the hull side.

Built in the guide's order (blocking → edges → merge → detail):

| Body | How | Result |
|------|-----|--------|
| `hull` (id 10) | one `loft_profiles` through eight closed sections (5-point arch topsides over a shallow V, sharp chine) | 10 faces, 24 edges, −400…400 X, ±123.9 Y, −2.9…119.3 Z |
| `canopy` (id 38) | a second loft through six sections, base z 95, crown 184.7 | kept as a separate part |
| `intake`, `wing`, `wing-fin` ×2 | boxes 40×36×50, 200×70×6, 30×6×66 | united into the hull |
| `antenna-1/2` (19, 20) | `create_cylinder` Ø5 × 95 | kept separate |

Edges: `fillet` R4 on both sheer lines and the two stern corners **in one call** (they meet in two vertices, so one radius / one call), R2 on the wing, R5 on the intake, R1.5 on the fins — the chine stays sharp, as the guide says. Merge: `boolean` union hull + intake + fins + wing (73 faces, 177 edges, top 162). Engraving: `create_text` (40 mm letters) at y 112 → `project` onto the hull → `imprint` (`complete: none`) → `offset` −1.5 on the six letter faces, then the same with a **mirrored** text for the port side. Four bodies left, all valid by `check_bodies`.

Findings:
- **A loft of four sections overshoots between them.** A cubic spline through the canopy's four sections put the widest point 11 % outside the widest section and the crown 7 % above it (75.5 mm against 68; 203.4 against 190) — with uneven spacing *and* with even spacing. Six evenly spaced sections cut both to under 2 %; the canopy came out 61.1 mm wide against the 60 drawn. Even spacing mattered more than the count.
- `project` along a horizontal direction returns the curves on **both** sides of the body, because the ray crosses it; the wanted side is picked by the `y` of the returned bounds.
- **A name for the other side must be drawn mirrored, not re-projected.** A projection keeps X and Z, so the port copies of the starboard letters came out reading right-to-left ("EBUC"). The port text was created separately with `xDirection` [1, 0, 0] and `normal` [0, −1, 0].
- **Engraving by `imprint` + `offset` works on a curved side**, and is cheaper than the unwrap / deform way used on the EL-Nikkor: the six letter loops imprinted on the topside split it into the letter faces (faceCount +6 — C, U, B, B's two counters, E), and `offset` with a negative distance pushed them 1.5 mm inward with the neighbours following. The body went 73 → 237 faces. The letters are cut in the topside's own coordinates, so the tilt of the side costs nothing and no flat cutter is needed.
- `boundsMm` grew 4.2 mm in Y after the sheer fillet although nothing was added — a trimmed B-spline face reports loose bounds (same effect as on the lens).
- Reading the hull's 24 edges in full was affordable and the filter was not needed at this size; the canopy's was never read.

Left for a later pass, not asked for now: the canopy frame, deck panels and the two small foredeck vents of the reference, materials, and the cold-start path of this particular window (it was already open). The work sits in an Untitled document — `save_document` was **not** called, so nothing was written to `examples/`.

**OpenCode — other MCP servers registered (2026-10-18):** the rest of this workspace was cloned and built on this machine and added to the same `~/.config/opencode/opencode.json`: `framer` and `framer-design` (`Framer-MCP`, `Framer-MCP-M2`; both wait for real project keys in their placeholder `projects.json`), `lmagent` (`BigSmall`; needs `mcp<2` — 1.30.0 installed, LM Studio on :1234), `gemma-figma` (`Ego_mcp`; disabled until `FIGMA_TOKEN` is in its `.env`), `worksection` (needs its own server on :8000). `plasticity` is registered with the **compact** catalog.

### ZX Spectrum 128 "toastrack" ✅ (2026-10-25, ~2.5 h with research)

Built on 26.1.3 started through the launcher beside the installed 26.2.1 (the launcher starts
`app-26.1.3\Plasticity.exe` directly; it came up fine, opened the Designer's last document, which
was left untouched, and a new document was used). Research: Wikipedia, Sinclair Collection,
Sinclair Wiki, the service manual (parts list, 8 screws, 2 legs, reset in a case cut-out), the user
manual (MIC/EAR/RS232/keypad on the left end), five reference photos (downloaded on the Designer's
word into `examples/zx-spectrum-128/reference/`). Brief approved by the Designer, then: blocking
(case 319 x 151 x 39, keyboard well, heatsink block), 58 keys (one filleted 1u key arrayed 13 x 4,
specials by hand, ENTER as an L profile), heatsink of 24 chamfered fins united to a base plate,
case cut into halves at z = 13, rear vents, five rear and five left-end connectors with socket
bodies, feet, folded legs, screws, "sinclair" / "ZX Spectrum" / "128K" raised 0.3 mm in the
built-in font, rainbow badge as four parallelograms in a 0.5 mm recess. All edges treated, 116
bodies valid, STEP exported, ten views and four detail shots in the example folder. Full sources
and estimates in `examples/zx-spectrum-128/README.md`.

**Keys reworked on the Designer's remark (2026-10-25, ~1 h):** the real keys are low flat plates
with a raised finger pad on the front half, not 6 mm blocks. Now: plate 4.5 mm tall (1.5 mm above
the case top, R0.8 all round), pad a Ø13 disc 1.2 mm high cut flat by the key's front edge (set
0.8 mm back so it sits on the plate's fillet tangent), R0.5 on top; pill-shaped pads 13 mm wide on
CAPS SHIFT, SYMBOL SHIFT, SPACE and along the lower bar of ENTER. One reference 1u key built
complete, arrayed 13 x 4, seven copies for row 5; the six specials by hand (pill = rectangle,
fillet R6.5 on the curve, extrude, intersection with a box from the front edge, union). All 58
valid; renders, `.plasticity` and STEP rewritten. Heights 1.5 / 1.2 mm are estimates from photos.

On the Designer's screenshot (sharp corners where the pad's front face meets the pill): R0.5
on the two vertical corner edges of the pad on the six wide keys (the 1u key already had them)
and R0.3 along the pad's base on all keys except the front line, which lies on the plate fillet's
tangent. 1u keys deleted and re-arrayed from the reference again; all 58 valid, files rewritten.

Two more remarks from the Designer with screenshots: (1) the heatsink fins have a notch at the
bottom inner corner, sketched as about 16.5 x 15.5 mm, running the whole length — heatsink rebuilt
from an L-profile fin (polyline in the XZ plane, extruded 1.5, chamfer 0.3 on the outer edges,
arrayed 24, united to the base plate); (2) the rear vent slots run up through the top edge as on
the reference photo — the 36 slots extended from z = 30 to the top surface. Both valid; files and
renders rewritten.

Seam and vents (Designer's screenshots): the parting line is now a real 0.3 mm gap (lower half
trimmed to z = 12.7) with a 0.4 chamfer on both outer perimeter edges, so renders show the seam;
the 36 vent slots got a 0.3 chamfer on their whole outline (288 edges in one call — top side
lines, the arcs through the R2 edge, the rear verticals and the 2 mm ends), picked from the
topology by coordinates with a script because the listing was 97 kB. Both halves valid.

Ports detailed on the Designer's go (2026-10-25, ~1 h): expansion slot 76 x 5 through both
halves with 0.5 / 0.3 chamfers and 2 x 28 gold contact fingers (2.54 pitch) on the PCB edge;
RGB DIN rebuilt as a metal shell with a 1.5 mm bore and key notch plus a black insulator with
7 pin holes on a Ø7 circle and a centre hole; TV phono got a black insulator and a centre pin,
9 V DC a centre pin; the two BT631 sockets got a 12 x 6 window 6 deep with a latch notch and
six gold contact blades each. All valid; Connectors group now 81 bodies.

Screws (Designer: "add screws"): the eight underside screw heads got R0.3 on the rim and a
cross recess 3.5 x 0.6, 0.5 deep. The DIN pin holes the Designer thought were missing are cut
(5 mm blind, checked in a shaded view; X-ray showed them as circles). Bug fixed: the "e" of
"ZX Spectrum" was solid because its three regions were extruded together — the counter was cut
afterwards with the eye regions scaled to 82 % so they no longer touch the outline (the boolean
on the full-size eye fails as non-manifold).

Corrections on the Designer's screenshots: the screw cross had been cut into the hidden upper
face of the head (the visible face is the underside) — cut again from below, R0.3 on the lower
rim; the first pocket stays inside the head, hidden in the case recess. The DIN shell was a full
cylinder sharing its volume with the insulator (z-fighting on the face) — bored through, so the
insulator sits inside a true ring.

Drawings (Designer: "and SVG like the others"): `examples/zx-spectrum-128/drawings/spectrum-{front,back,left,right,top,bottom,isometric,sheet}.svg` through `export_drawing` with hidden lines (188 bodies, 1–7 thousand visible and 5–12 thousand hidden lines per view, no stack overflow this time) and `spectrum-presentation.png` (1600 x 4860, all eight rasterised with resvg_py, strokes rescaled to 1.6 / 0.9 px, a label per view). Committed with the example as 796a6cd and the follow-up commit; pushed to origin/main on the Designer's word.

Found on the way: `chamfer` on the whole heatsink (142 edges at once, fins already united)
fails with `PK_ERROR_unsuitable_topology`; chamfering one fin and arraying it works.
`extrude_profile` with several text regions in one call fails with `PK_ERROR_non_manifold` when
glyph regions touch at a vertex (the "t" and "e" of the built-in font); one region per call
works, and the "e" needs its three regions together. Left out: key legends, texture, internals.

### ZX Spectrum 128 — Octane animation ✅ (2026-10-25, ~4.5 h work + 2 h 40 min machine time)

Designer's request: in the running Blender (Octane 2026.4 plugin, Blender 5.2.1) put materials and key legends on the model
from the Plasticity bridge and render an animation: assembly, three slow-motion fly-throughs, a somersault, a final
axonometric shot. Scene: `promo/blender/spectrum.blend`; key-legend atlas `promo/blender/tex/key-legends.png`;
floor grid `promo/blender/tex/floor-grid-10mm.png`; test frames `promo/renders/spectrum/test-*.png`.

- **Timeline 960 frames @ 30 fps**, cameras bound by markers: assembly 1–240 (action compressed to ~175 frames on the
  Designer's note "128 frames is too much"; lower case slides in on the floor, connectors drop, upper case from 0.32 m,
  heatsink from +X, keys by rows from 0.45 m, screws from below, decals from 0.50 m — the keys and decals start above the
  upper case so it no longer passes through them), fly1 keys 241–390, fly2 heatsink fins 391–540, fly3 rear ports 541–690,
  flip 691–810 (all meshes parented to `Pivot` at the model centre, 360° about X with a lift), iso 811–960.
- **Look (Designer's decisions):** background almost black, floor albedo 0.012 with specular 0.12 / roughness 0.8 ("a bit
  reflective, high roughness"), millimetre grid on the floor 10 / 2 / 1 mm ("each square divided in 5 with thin lines"),
  case darker than the keys (case 0.02, keys 0.07; specular 0.5–0.6, roughness 0.3–0.4 — "the plastic must have gloss"),
  focus on the model centre with the far floor in bokeh (assembly aperture 0.9 cm, fly-throughs 0.5, flip 0.6, iso none),
  near clip 1 mm on every camera ("the near clip cuts the frame").
- **Octane plugin findings** (cost most of the time): (1) lights and the world created from Python keep Blender node trees
  and Octane renders black — convert them with the add-on's own `NodeTreeHandler.update_new_light()` / `_on_world_new()`;
  (2) Octane area lights are opaque to the camera — `obj.octane.camera_visibility = False`, but keep "Visible on specular"
  on or the plastic has no gloss; (3) autofocus does not work in the final render and the Octane focal-depth field is
  ignored — the plugin reads Blender's `camera.dof.focus_distance` (keyed per camera to the distance to its aim empty);
  (4) Blender's orthographic camera renders wrong through Octane — the iso shot is a 240 mm lens at 3.6 m instead;
  (5) the texture atlas needs the UV layer to be the only / render-active one.
- **Final render:** `promo/tools/render_spectrum.py` run headless (`blender -b … --python … -- [scene] [--test]`),
  1000 samples, 1920×1080, PNG per scene in `promo/renders/spectrum/<scene>/frame_####.png`, `use_overwrite = False` so a
  crashed run resumes. Test frame headless: 14 s per frame incl. startup → whole run ≈ 3–3.5 h. Started 2026-10-25 ~03:55
  in the background, log `promo/renders/spectrum/render.log`. Stalled at frame 8 when the GUI Blender was closed (its
  OctaneServer went idle); headless Blender does **not** start OctaneServer itself — it must already run
  (`C:\Program Files\OctaneServerPrime31.10\OctaneServer.exe`, port 50051). Restarted 03:58 with a fresh server, resumes from the frames on disk. **Finished 06:34**: 960 frames, per scene
  assembly ≈ 55 min, fly1 ≈ 30, fly2 41, fly3 33, flip 23, iso 34 min (≈12–17 s/frame; the fly-throughs with DOF are slower).
  mp4s built with `promo/tools/make_spectrum_mp4.sh` (H.264 crf 15, 1080p30): `promo/videos/spectrum/spectrum-{assembly,fly1,fly2,fly3,flip,iso}.mp4`
  and the joined `spectrum-cut.mp4` (32 s, 27.6 MB). Not committed (renders/videos are gitignored under `promo/`; the
  blend, textures and the two tool scripts are new files). **Accepted by the Designer 2026-10-25 (morning).** On his "давай його в ае" the six scene clips are assembled in After
  Effects through the kumo MCP: `promo/ae/spectrum-cut.aep`, comp "Spectrum cut" 1920×1080 30 fps 32 s, six footage layers
  back to back (assembly 0–8, fly1 8–13, fly2 13–18, fly3 18–23, flip 23–27, iso 27–32), stitches verified by frame
  captures (`promo/ae/check/cut_sheet.png`). The flip layer is time-remapped on the Designer's sketch (slow start, sharp ramp, fast somersault, gentle
  settle): first try with five easy-ease keys was "very jerky" (speed steps 0.5×→1.8×→2×); now TWO keys 23.0→0 and
  27.0→4 s with one asymmetric bezier (out-influence 60 at the start, in-influence 72 at the end, speeds 0): a single smooth
  speed hump peaking ≈2.8× at 24.8 s, pixel-motion frame blending; the slot stays 4 s so the iso shot does not move. kumo note: `keyframe.apply replace:true` on Time Remap wipes the keys
  and disables the remap — enable with `timeline.set_active_comp` + `timeline.select_layers` + `command.execute 2153`, then
  `keyframe.add` without replace. Then on his word the six layers are precomposed into "Spectrum video"; in "Spectrum cut" that layer is scaled to 92 %,
  cut by a rounded-rect mask (1920×1080, radius 8 px — was 48, "радіус 8 пікс") and sits on a ZX Spectrum tape-loader border ("пілотон" = pilot tone). First try was a shape-layer stripe loop; on
  "як в реальному загрузчику" it is now a simulation of the ROM loader (`promo/tools/pilot_tone.py` →
  `promo/assets/video/zx-loader-border.mp4`, 32 s 1080p30): border toggled on every tape edge, pilot 2168 T red/cyan
  (header pilot 8063 pulses ≈ 5 s, data pilot 3223 ≈ 2 s), sync 667+735 T, bits 855/1710 T blue/yellow, 1 s white pause
  between blocks, 312 lines × 224 T per 50 Hz frame so colour changes land mid-line; phases at 0–5.0 pilot, 5.0–5.1 header,
  5.1–6.1 white, 6.1–8.1 pilot, 8.1–32 data. Footage layer "ZX loader border" under the video; the #161616 solid is gone.
  Frame blending on the flip layer is OFF: pixel motion warped the case underside at the 2.8× peak and frame mix
  showed triple echoes of the screws; the slow phase barely moves, so held frames are invisible there. HUD overlays on the Designer's sketch ("1–5 мітки, 6 таймінг, 7 текст на кожну секцію", texts approved with "го"):
  five static Cascadia Mono 16 px labels (timecode 18 px) 8 px in from the window edges ("менше і ближче до країв") (PLASTICITY MCP · ZX SPECTRUM 128 · TOASTRACK ·
  OCTANE · 1000 SPP · 188 SOLIDS · 143 TOOLS · PLASTICITYMCP.GITHUB — URL placeholder), a live timecode
  (`timeToTimecode(time, 30, false)`, tan) bottom-centre, and per section a title (Adhesive Nr. Eight 64 px, white on "колір тайтла білий") + subline (Montserrat 26 px),
  the block left-justified at x = 1380 (was 1180, "ближче до краю") and vertically centred (title y 512, subline in two lines from y 556, leading 34 — "по центру по висоті, виключка
  вліво"), 10-frame opacity fades at the section bounds; a small white cross icon (shape layer "7c cross", 22 px, 2 px strokes) sits above the
  block's left edge at (1392, 460) and fades with the titles; opposite the block a small progress bar (shape layer "7d progress" at (310, 500): white frame ("білим")
  300×12 px stroke 1.5, inner 6 px line driven by Trim Paths End 0→100 % over each section with a hold key one frame before
  the bound and a reset to 0 on it); "7b sub AXONOMETRIC" was lost in the UI and recreated on 2026-10-26 ("тут теж треба якийсь сабтекст"); layer names "1 label TL" … "7b sub …".
  Post stack on top ("коректуючий слой, нойз, віньєтка і хроматичні аберації"; "аберації слабо в центрі, сильно по
  краям"): everything below is precomposed into "Spectrum composite"; in "Spectrum cut" it sits three times with Shift
  Channels ("CA red" red-only, scale 100.3 %, Add; "CA blue" blue-only, 99.7 %, Add; "CA green" green-only, 100 %, Normal) —
  radial chromatic aberration, zero at the centre, ≈3 px at the corners; above them the adjustment layer "Post · vignette
  grain" with CC Vignette (amount 1.2, angle of view 70, pin highlights 0) and Noise (6 %, mono, clipping on). The VR
  Chromatic Aberrations effect was tried first and does nothing visible on a flat 16:9 frame even at ±40, so it was removed. **Intro (2026-10-25, Designer: "процес загрузки як в спектрум бейсік … print 'hello speccy'", "даю добро, го"):**
  `promo/tools/speccy_intro.py` renders a ZX Spectrum 128 sequence on a 320×180 Spectrum-like raster (40 columns) scaled nearest into the main cut's
  video window 1766×994 at (77, 43) with 7 px rounded corners, so the loaded SCREEN$ cuts seamlessly to the video (Designer:
  "екран загружчика такий самий по розміру як в роліку"; the first 256×192 ×4 version was replaced), font
  ZX Spectrum-7 by Style-7, freeware, downloaded from font.download into `promo/assets/fonts/`, size 20 = 8 px cell):
  0.3 s 128K menu (Tape Loader → 128 BASIC) → 1.6–4.4 typing `10 PRINT "hello speccy"` → RUN, `hello speccy`, `0 OK, 10:1`
  → `LOAD ""` at 7.0 → tape sim (pilot 1.4 s, header, `Program: toastrack`, pause, pilot 0.7 s) → 9.7–12.0 SCREEN$ of the
  axonometric frame (promo/renders/spectrum/iso/frame_0960.png, contrast-lifted, 15-colour palette, two colours per 8×8
  cell with Bayer dither, loaded in display-file order then attributes). Output `promo/assets/video/speccy-intro-v2.mp4`
  (12 s; AE holds the open footage file, so re-renders go to a new name + `footage.replace`) and, from the same simulation, `zx-loader-border.mp4` regenerated as sim time 12–44 s (data stripes only) so the
  border continues seamlessly. AE: "Spectrum composite" and "Spectrum cut" are 44 s, every composite layer shifted +12 s,
  intro footage at 0–12 on top, timecode expression `timeToTimecode(Math.max(time - 12, 0), 30, false)`.
  **Music (2026-10-26):** Suno track from the prompt in the session ("upbeat 8-bit chiptune, ZX Spectrum AY-3-8912 …, 128 BPM")
  delivered as `promo/assets/audio/loading-screen.mp3` (156.8 s, quiet intro to ~7 s then drums); in "Spectrum cut" as
  audio layer "Music · Loading Screen" from 0 s, trimmed to 44 s, Audio Levels 0 dB → −48 dB over 41.5–44 s.
  Under the progress bar a text layer "7e part" (Cascadia Mono 16 px, white, at (161, 526)) reads `PART #n / 6` from a
  Source Text expression keyed on the section times ("під прогрес додамо парт #1 - 2 - …").
  **Preview proxy (2026-10-26, "превью тормозить"):** the CA stack renders the 22-layer composite three times per frame.
  AE's own Render Queue H.264 output crawled (5.9 MB in 11 min) and the scripted `render.start` froze the UI until AE was
  killed; `aerender -comp "Spectrum composite" -OMtemplate "TIFF Sequence with Alpha" -mfr ON 90` did all 1320 frames in
  ~1 min, ffmpeg → `promo/ae/proxy/spectrum-composite-proxy.mp4` (intra H.264, crf 15, 92 MB), set as the comp's proxy
  (`footage.set_proxy`). Rule: after editing inside the composite run `promo/tools/make_proxy.sh` — AE keeps the current proxy file open, so it
  writes a timestamped new file that is then relinked with `footage.set_proxy`; for the
  final render use "Use No Proxies" in the render settings. Viewer fast preview = Adaptive Resolution.
  **Final render (2026-10-26, "додавай звук, моушен блюр і рендери"):** motion blur switched on in all three comps (180°) and
  on every animated layer; rendered with aerender ("Best Settings" = no proxies, MFR; always pass `-s 0 -e 1319`, the default span is the comp's
  work area, which the Designer often narrows to one frame) to TIFF, then ffmpeg muxes the
  frames with `loading-screen.mp3` (trimmed to 44 s, 2.5 s fade-out from 41.5 s, AAC 192 k) into
  `promo/videos/spectrum/spectrum-final.mp4` (1080p30, H.264 crf 15, 508 MB — the grain costs bitrate) and a delivery copy
  `spectrum-final-15mbps.mp4` (77 MB). **Rendered 2026-10-26**: 1320 frames, 44.0 s, AAC 192 k, verified by frame sheet. The AE Render Queue's own H.264 encoder is avoided
  on purpose (it crawled and froze the UI).
  **Portfolio copy (2026-10-26):** Fiverr entry for the Spectrum promo appended to `promo/fiverr-portfolio.md` (name,
  industry, description ≈1180 chars, attachments) with cover `promo/assets/img/fiverr-cover-zx-1024x768.png` built like the
  Technics/NES covers (Octane axonometric frame re-rendered headless without the floor, alpha channel on, `promo/assets/steel/zx-rgba.png` — the Designer wanted the Spectrum cut out of its background); Contra copy for two cards (PlasticityMCP and
  the Spectrum promo) in `promo/contra-portfolio.md`. Not committed. Possible follow-ups, not requested: sound and titles, colour grade, a Short cut. Next: ffmpeg mp4 per scene + joined cut into
  `promo/videos/spectrum/`, show the Designer. Out of scope: sound, titles.

## Risks

- **Binary protocol details**: WS payloads are likely binary (efficient mesh transfer). Recon must decode framing exactly. Mitigation: addon source is Python and readable.
- **Version drift**: each Plasticity release may change opcodes or add fields. → Keep MCP tolerant of unknown opcodes; pin tested versions.
- **CommandExecutor headlessness**: some commands rely on UI gizmos/picks. Recon must enumerate the headless-safe subset.
- **Patch maintainability**: keep fork patch minimal; tag-based rebase workflow.
- **License**: forking ok for personal use; publishing requires LICENSE review.

## Out of scope

- Fully headless Plasticity (window required)
- Multi-user / remote network access
- Public MCP distribution
- Custom C3D operations beyond `CommandExecutor`

## Open questions

1. WS port — fixed or configurable? Default in addon source. (Recon Phase 0)
2. Auth — token? Localhost-only? (Recon Phase 0)
3. Does `PUT_SOME_1` create true B-Rep solids or just imported meshes? Affects whether mesh-push covers any "generation" use cases without fork.
4. Does any existing opcode invoke `export_step`? (Worth checking before assuming fork is needed for export.)
5. Sync vs async tool responses for long-running booleans?

## Repo layout (planned)

```
PlasticityMCP/
├── team.md
├── task.md
├── README.md
├── docs/
│   ├── ws-protocol.md           # filled during Phase 0
│   └── architecture.md
├── plasticity-fork/             # gitignored; cloned locally during Phase 2+
├── bridge/                      # patch files for fork (Phase 3+)
├── mcp-server/                  # Node MCP server
│   ├── src/
│   ├── package.json
│   └── tsconfig.json
└── scripts/                     # dev helpers
```

## Promo videos (2026-10-13) — ✅ published

YouTube promo of the server, two cuts, built with HyperFrames in `promo/` (not part of the server; `promo/assets/fonts` and
render artifacts are gitignored). Sources: `promo/src/{16x9,shorts}/*.html` + `common.css` + `helpers.js` → `python promo/tools/build.py <fmt>`
inlines the chunked drawings (`promo/tools/svgprep.py`) into `promo/videos/plasticity-mcp-{16x9,shorts}/`. Edit the templates, not `compositions/`.

- 16:9, 68.3 s: typed prompt → NES drawing draws itself + tool-call log → matcap render → Qwen photoreal → details → screen
  recording of the orbit (`~/Videos/2026-10-13 15-46-49.mp4`, trimmed) → gallery (Technics, Nikon, bike: drawing → render → photoreal)
  → the four drawing sheets as flush columns → "144 MCP tools" → lockup + GitHub URL.
- Shorts 9:16, 34.5 s: same material, condensed.
- Decisions of the Designer: English in frame; headings in Adhesive Nr. Eight (Adobe Fonts); the Plasticity dark palette with the
  tan matcap accent stays (an O'Tool blue version was considered and dropped); double background grid (96 px + 5×5 at 30 %);
  text plates with backdrop blur 12 px. After every object's matcap render a **brushed-steel Cycles render** of the real
  geometry: OBJ exported through the server (`promo/tools/export_meshes.mjs`, copy in `mcp-server/scripts/`, `export_mesh`
  tol 0.02 / 8°), rendered headless in Blender 5.2 (`promo/tools/blender_steel.py`, `render_steel.sh`): one anisotropic
  steel material, Technics dust cover (`Extruded.008`) as clear acrylic, 4 area lights + gradient env for reflections,
  ortho iso camera az −45° el 32°, shadow-catcher floor, RGBA → composited over #161616. Qwen Image photoreal attempts
  (`promo/tools/photoreal.py`, `assets/photoreal/`) were rejected by the Designer (invented text, sunk housings, flat look).
- Sound: HeyGen catalog track "dark driving minimal synth-bass" (id b60cea1f…, 35 s; looped 2× with a 1 s crossfade for
  16:9, loudnorm −16 LUFS) + bundled Pixabay SFX (key-press, click-soft, chime, whoosh-short, impact-bass) placed by
  `promo/tools/audio_layout.py` on tracks 8–12 of each `index.html`. HeyGen CLI runs in WSL Ubuntu (`~/.local/bin/heygen`,
  OAuth credential copied from the Windows `~/.heygen`); the Windows `npx hyperframes auth login` only works from the
  user's own terminal.
- Post layer `px.html`: grain only (vignette and chromatic aberration removed on the Designer's request — he grades himself).
- **Finals** (`-q high`): `promo/videos/plasticity-mcp-16x9/renders/final-16x9.mp4` (68.3 s, 1080p30) and
  `promo/videos/plasticity-mcp-shorts/renders/final-shorts.mp4` (34.5 s, 1080×1920). Both pass `npx hyperframes check`.
- Published on the Designer's YouTube channel 2026-10-13: the 16:9 (title "PlasticityMCP — an LLM models real CAD in Plasticity (NES, Technics SL-1200, Nikon F2, MTB)", description with chapters) and the Short (title "An LLM modelled this in Plasticity — no mouse, 144 MCP tools", Related video → the 16:9). Channel advanced-features verification done so description links become clickable. Open: optional own colour grade / vignette pass; custom 16:9 thumbnail.
- Fiverr portfolio entry (2026-10-19) — ✅ published on the Fiverr account, 5 attachments, title "PlasticityMCP: an AI that models real CAD parts", categories Software Development / AI Development / Industrial & Product Design, cost "Up to $50", duration 3–6 months. Field copy and attachment order in `promo/fiverr-portfolio.md`; two 4:3 covers `promo/assets/img/fiverr-cover-{tt,nes}-1024x768.png` from the steel renders, Technics first (Designer's choice). Industries chosen: Software Development, Engineering. Cost field left to the Designer.

## Re-check 2026-10-24 — Plasticity 26.2.1 closes the native path

The Designer's machine updated itself to **26.2.1** (installed 2026-10-20; 26.2.0 and 26.2.1 are from 2026-10-19, a 26.2.2 pre-release from 2026-10-23). Findings, all read from the installed build and the release notes, no live write test:

| What | 26.1.3 | 26.2.1 |
|------|--------|--------|
| Electron | 26.6.9 | 42.11.8 |
| Fuse `EnableNodeCliInspectArguments` (our `--inspect-brk` hook) | on | **off** |
| Fuses `RunAsNode`, `EnableNodeOptionsEnvironmentVariable` | on | off |
| Fuses `EmbeddedAsarIntegrityValidation`, `OnlyLoadAppFromAsar` | off | **on** |
| App code | unpacked `resources/app`, bytenode `.jsc` (strings readable) | `app.asar` + `plasticity.jsc.pack`; renderer bytecode in a Plasticity container `PLSEC001` (encrypted, no readable strings) |
| Main-process entry | 5.8 kB bytenode loader | 14-byte stub; real main code loaded by the patched exe (248 MB) |
| WebSocket bridge, port 8980 | 13 opcodes | same 13 opcodes, `npm run smoke` passes (read, subscribe, refacet); still no `PUT_SOME_1` |

Conclusion: the main-process inspector trick is closed by design in 26.2.x (inspector flags fused off, asar sealed, bytecode encrypted). The 143 native tools cannot work against 26.2.x; `native_status` reports `supportedVersion 26.1.3`. The read-only WebSocket path (Phase 1) still works on 26.2.1. The release notes mention no API, scripting, plug-in or MCP access.

Still on disk: `C:\Program Files\Plasticitypp-26.1.3` (and `app-26.1.2`) are intact, so the launcher (which starts `app-26.1.3\Plasticity.exe` directly) can still run the pinned version. Risks: the Squirrel updater may remove old version folders on a later update; both versions share `%APPDATA%\Plasticity` (settings, licence, crash backups); a document saved by 26.2.1 may not open in 26.1.3.

New 26.2 features that would have become tools if the path were open (reference for a later re-check): `Viewport: Home View`; `Viewport: Toggle Images / Meshes / Constraints`; Deform with curves as reference and target; Extend with modify / unmodify for untrimmed sheets; Slide with proportional falloff; Edge Align (renamed from Align, Collinear solver, Skew boundary); Offset Curve vertex offsets past adjacent vertices; `.plasticity` import with meshes, images and instances; Assets (mark, export, place — `command:export-asset-pack` already existed in 26.1.3); Gaussian / Mean / Max curvature shader (display only). Studio only, out for the Indie licence: Project Align, Constraints, Select All Constraints.

**Live check with Plasticity closed (2026-10-24, on the Designer's word):** 26.2.1 started directly with `--remote-debugging-port=9223 --inspect=9229` listens on neither port; only the WebSocket bridge on 8980 comes up. So the app still strips the Chromium debugging switch and the fuse blocks the Node inspector. The test instance was closed again; no document was touched.

**Backup of the pinned version (2026-10-24, on the Designer's word):** `C:\Program Files\Plasticitypp-26.1.3` copied with robocopy to `E:\Soft\Plasticitypp-26.1.3` — 441 files, 573 MB, counts and sizes equal, hashes of `Plasticity.exe` and the renderer `.jsc` equal. If the installer removes the original, point the launcher at the copy with `PLASTICITY_EXE=E:\Soft\Plasticitypp-26.1.3\Plasticity.exe` (the launcher reads that variable first).

**What the web says (2026-10-25, on the Designer's word):** nobody has a way in. The only public report is Mesteriis/plasticity-mcp issue #10 (2026-10-20, open, no maintainer reply): same fuse finding, "no non-invasive alternative". kad-xyz, gumayunov, nscrdev, Sparrow51 and te9no forks all still pin 26.1.3 or older and say nothing about 26.2. Plasticity's Canny board (1,330 requests) has no request for an API, scripting or MCP; the release notes and press coverage mention no API. No Reddit or Discord thread found.

Decision needed from the Designer: (a) keep working on 26.1.3 from the surviving folder (back it up first), or (b) stop native development and keep the server as read-only on 26.2.x, or (c) ask for official access (feature request `docs/feature-request.md`).

## Free-form surfacing spike (2026-11-19, ~4 h) — ✅ done, OpenSpec change opened

The Designer's request: the skill handles complex curved objects badly (it knows only loft for free forms). Make it build with patches, rely on tangents for curvature, use every tool and every parameter of the tools, combine techniques (patch then booleans, parts of a surface by different methods then joined), and try real objects — cars, aircraft, rockets.

Decisions (Designer): scope is skill **and** server; **Indie licence only** — xNURBS (XSided / Square / RefitSurface factories) is Studio-only and Studio is not bought; `modelling_guide` gets the same material as on-demand topics for local models.

Done on 26.1.3 (started through `native_launch`, Untitled document, 62 test bodies left there): read-only inventory of all 182 factories with their settable fields; enum codes resolved; live tests of patch, edge loft, region loft, revolve, sweep with rails, bridge surface, fillet shapes; four combined objects — rocket (revolve ogive + G2 fin-root blend), aircraft (loft fuselage + loft wing + mirror + union + G2 wing-root blend + G1 patched nose/tail), car body (three-view intersection + round + wheel arches), pipe elbow (edge loft Clamped). All bodies pass `check_bodies`. Results: `docs/surfacing-spike.md`; parameter audit (server vs Plasticity): `docs/parameter-audit.md`.

Key findings: patch takes G1 / G2 on Indie (per-edge values exist but the kernel uses the highest for the whole loop; guides must end at boundary vertices); edge loft with Clamped tangency + magnitude ≤ 0.6 joins tubes G1 / G2; region loft end conditions do nothing; a control-polygon spline revolved and joined gives an exact G1 seam; sweep takes 1–3 rails; fillet shape G2 gives G2 seams; bridge `trimWalls: false` gives a separate blend sheet. Server bugs found: `measure_continuity` reports "none / 17.32 mm" on circles split into three edges; `boundsMm` of BSurf faces is the control-hull box.

Not verified: G1 of the patched aircraft nose (`measure_continuity` says 90°, the shaded view looks smooth); guides on patches beyond corner-to-corner; sweep `thickness` bounds.

Next: OpenSpec change `add-freeform-surfacing` (proposal, design, specs, tasks) → Designer's review → `/opsx:apply`.

## Free-form surfacing — implemented (2026-11-19/20, ~6 h), change `add-freeform-surfacing` 26/26 tasks

On the branch `freeform-surfacing`, not committed yet. 145 tools (new `loft_edges`).

- `patch`: `continuity` G0 / G1 / G2, `topology`, `smoothness`, `fill`, `guideIds` (hints for 22093 and guides off the boundary vertices). Capping every hole of a Sheet takes no options (its factory has none).
- `loft_edges`: Sheet boundary edges / curves, `tangency` natural / free / clamped (one value — the kernel refuses per-end values), `startMagnitude` / `endMagnitude`, `join` as a separate step (the factory's own join fails).
- `sweep_profile`: rails `guideIds` (1–3), `alignment`, `corners`, `thickness`. `revolve_profile`: `thickness` as revolve + thicken (revolve's own rail and thickness fields do nothing on 26.1.3 — Designer chose this). Guide method not exposed (identical results).
- `fillet` `shape` round / conic + `rho` / g2; `chamfer` `distance2`; `bridge_surface` `shape: conic`, `trimWalls`, `trimBlend`.
- `extrude_profile` `distanceBack`, `thickness`; `pipe` `sides`, `twist`; `deform` scale / offset / flip / mirror. Left out after live tests (in `docs/coverage.md`): extrude draft, draft method, hollow `local`, face rebuild degrees (Studio).
- `measure_continuity`: the angle is now measured by the server from both face normals at the same points; the false "none / 17.32 mm" on split circles is gone; curvature is left out with a `note` where Plasticity samples inconsistently. The aircraft-nose case re-measured: near-tangent, 0.04–0.45°.
- `boundsApproximate: true` on bodies with spline faces (results and `list_bodies`).
- Skill (both copies, v1.1.0): sections "Free-form surfacing" and "Choosing the tool"; `modelling_guide` topics `surfacing` and `tools`.
- Also fixed on the way: `build-nes.ts` type error, `drawing.test.ts` (expected the refusal that 1ad2115 replaced with a polyline fallback), region-bounds tolerance in the smoke test 0.01 → 0.05 (display-mesh bounds, 0.015 off seen).

Verified: `npm test` all pass; `npm run smoke:native` **SMOKE PASSED, 416 checks** (new group `surfacing`, `SMOKE_ONLY=<groups>` runs a subset); a fresh stdio MCP client lists 145 tools, serves the new topics and runs `loft_edges` clamped + join against the live window. Before / after: the MTB saddle rebuilt as a D-section swept with three rails (plan outline + crown), nose G1 patch, rear rim G2 — valid, width ≤ 130 checked with a boolean (the old loft bulged to 164); `examples/mountain-bike/saddle_rails.plasticity`, `mtb_saddle_rails_{iso,top}.png`. Spike test bodies: `examples/surfacing-spike/spike-test-bodies.plasticity`.

Not verified / open: the Claude Code MCP client of this session still runs the old build — restart it (and LM Studio / OpenCode) to get the new schemas; the saddle nose from the G1 patch is pointed, a real nose is blunter; spec deltas changed during the work (edge-loft per-end tangency, revolve rails, guide method, feature parameters) — reviewed in the change; the skill's user-level copy has rules the repository copy lacks (seating pass, pyramid grip, pitfalls) — drift from before this change, not reconciled.

## Maserati 300S from a drawing (2026-11-20, ~4 h) — ✅ built, free-form body

First real free-form object after the surfacing change. Drawing: drawingdatabase.com/maserati-300s (early short-nose 1955 body). Brief with sources and the Designer's "go": `examples/maserati-300s/brief.md`. Axes: X forward (nose +X, front axle X 0), Y left, Z up; RHD, driver at Y < 0. Scale from the wheelbase 2310 (4.19 mm/px); the plan of the drawing is stretched across, only its shape is used.

How the body is built (Designer's surfacing route, no three-view intersection): 12 stations × 2 half-sections as control-polygon splines (each leaves the symmetry plane at a right angle), the crest control points fitted by a script to the drawing silhouette (`body.py` in the session scratchpad, overlay checked before building) → `loft_profiles` upper and lower half-skins with the shoulder line as guide → `join` → `mirror_bodies` + `join` → tail `patch` G1 single → mouth `patch` G0 → Solid. Then arches (cylinders, boolean) with `fillet` g2 r20 lips, cockpit (plan outline, boolean) with g2 r25 rim and r30 tub, mouth recess with r8 / r10, headlamp recesses tilted 45° up with r8 rims, 2 × 4 side vents with r4 rims and floors, windscreen by `sweep_profile` with a rail, exhaust elbows by `loft_edges` clamped 0.6 + join + thicken 3, wire wheels (revolved rim and hub, 2 × 24 spokes, three-eared spinner), grille (rod mesh clipped to the oval + plate, revolved spindle bar, badge plate), fuel cap, mirror, tail lights, steering wheel, seat, three dials. Materials and groups Body / Wheels / Lights / Cockpit / Exhaust / Details.

Checked: 33 Solids, all `check_bodies` valid; helper curves and probe boxes deleted. Seams (`measure_continuity`): centre line G2 (0.000002°), shoulder G1 (≤ 0.0002°), tail patch G1 (0.08° / 0.015°), exhaust elbows G2 (0.005°). Sizes by boolean probes (bounds are approximate): nose X 685–695, tail X −3058…−3068 → length ≈ 3750; half-width 750–758 → width ≈ 1500–1516; body top 838–852 (rear crest, target 842); windscreen top ≈ 1006. Drawing overlays: `compare-side.png` (silhouette, wheels, arches, vents, lamp, fuel cap match), `compare-front-rear.png`. Files in `examples/maserati-300s/`: `maserati_300s.plasticity`, `view-{side,top,front,rear,iso-front,iso-rear}.png`, `drawings/`.

Estimated / differs from the drawing or the brief: length ≈ 3750 (brief ≈ 3790; the tail is 20–40 mm short of the drawing); front fender crests stand less proud of the bonnet than in the front view; the mouth is a little smaller (±392 × 168 against ±430 × 225); tail lights at Y ±600 (drawing ±670); windscreen lower and less raked than in the side view; seat back upright (a tilt runs into the cockpit rear wall); spokes 2 × 24 (brief said 2 × 36). Section shapes between the views, the vents' depth, the exhaust route, cockpit and dials are estimates from photos.

Deviations from the brief and findings: the mouth duct is a flat G0 patch + boolean recess, not `loft_edges` (it takes one edge per end, the mouth rim is four edges) — `loft_edges` clamped went to the exhaust elbows; `sweep_profile` `thickness` fails on the rail-swept screen (`PK_BODY_hollow_2`, 914) → sweep a Sheet + `thicken`; the rail lifts the middle of the screen's bottom edge (830 instead of 765) → scaled the screen 1.3 in Z about its top; the full inner loop of a wheel well refuses a fillet (16063), only the arch circle took r8 — the well bottom edges (underside) are sharp; not done: passenger tonneau, bonnet panel groove, boot-lid line, number plates, trident (badge plate only).

**Fix pass (2026-11-20, on the Designer's "go", ~1.5 h):** fender crests, mouth and tail lights. The previous state is kept as `maserati_300s_v1.plasticity`. The body was re-lofted from the same frame with retuned sections (the script now fits the valley depth as well as the crest): front bonnet centre lowered 748 → 730 at the front axle and the valley between bonnet and fender to 692 (96 below the crest, as in the drawing's front view; at X +330 / −450 likewise), rear deck lowered 805 → 790 with a valley 772 at the rear axle; crest heights unchanged, so the side silhouette is unchanged. Mouth rim widened to ±445 × 230 (Z 255–485), lip G2 r10 instead of r20, recess ±425 × 190 (was ±392 × 168); grille mesh, plate, spindle bar (now ±460) and badge rebuilt for it. Every body feature re-applied in the same order (arches with G2 r20 lips, cockpit G2 r25 / r30, headlamp recesses r8, 2 × 4 vents r4, well circles r8). Tail lights moved from Y ±600 facing back to (−2914, ±650, 440) on the rear quarter, aimed rearward-outward 45°, about 25 mm proud (checked with a boolean). Seams after the re-loft: centre G2, tail patch G1 (0.08° / 0.015°). 33 Solids valid, helper curves deleted. New screenshots and overlays: crests, mouth and tail lights now sit on the drawing's front and rear views.

**Second fix pass (2026-11-20, ~1.5 h): windscreen and tail.** Windscreen rebuilt as a raked wrap screen: `loft_profiles` between two open control-polygon curves — base U on the scuttle (apex forward at X −1019, ends at X −1215 by the cockpit front wall, 10–20 mm into the body) and top edge (Z 1010 over the driver, 905 at the ends) — then `thicken` 6 and r 2.5 on the top and side edges; the centre is raked about 45°, as the drawing's side view shows. Tail: three cheap routes failed and were undone — `patch` with a `guideIds` curve across the opening (22096, then 22094 with the guide on the exact vertices, any topology), `extend` of the open tail edges (the body collapsed to one face), `offset` of the cap face (it builds a 20 mm wall at 90°); a G2 cap gains only 3 mm; the patch's control points do not come through the filtered topology listing. So the body was re-lofted again with the last two stations moved back (X −2950 → −2965, −3040 → −3065) and every body feature re-applied as before; tail tip now ≈ −3088 (drawing ≈ −3080…−3090), total length ≈ 3780. Seams: centre G2, tail cap G1 (0.08° / 0.013°). Tail lights still sit 25–35 mm proud on the new surface. 33 Solids valid; screenshots and overlays redone — side silhouette, tail end and windscreen now follow the drawing.

**Spokes 2 × 36 (2026-11-20, ~20 min).** Wheels rebuilt to the brief: rim (inner barrel now drawn at R 191, no offset step), hub, outer row 36 spokes (hub flange → rim, 14° tangential lace) and inner row 36 spokes shifted 5° and laced the other way, Ø 4 pipes, all united into one body per wheel (107 faces, 394 edges); front-left built, copied to the rear (Y 625) and mirrored. Valid; close-up `view-wheel.png`. After `move_to_group` / mirroring the new wheels drew with a yellow highlight although `get_selection` was empty — hiding and showing them again cleared it (a display-state quirk worth noting for screenshots).

**Bonnet and boot lid (2026-11-20, ~1 h, on the Designer's "go, with bulge and catches").** Lid outlines measured from the drawing's plan: bonnet X −913…+222, half-width 412 at the scuttle → 330 at the front, corners r 35; boot lid X −2858…−2103, half-width 484, corners r 50. Bonnet bulge: outline 45 mm inside the lid imprinted onto the body (`imprint` along −Z), the two faces pushed out 12 mm (`extrude_faces`), top rim round r 6 (g2 failed, 16065), base r 5. Catches: four 24 × 70 mm stadium outlines imprinted (two across the bonnet side shut lines at X −300, two across the boot lid rear edge at Y ±250), the faces turned into separate 5 mm chrome plates with `thicken` (`faceIds`, body unchanged), top edges r 1.5. Shut lines: outlines `project`ed onto the body along −Z (one closed curve each), `pipe` Ø 5, `boolean` difference → 2.5 mm deep round-bottom grooves, rims r 0.8 (edges picked as the edges of the 14 groove faces of each loop minus the seams between them). Body and catches valid; 37 Solids. New: `view-bonnet.png`; iso and top views retaken. The bonnet's raised panel follows the photos of s/n 3053 (height 12 mm estimated); catch positions are estimates.

**Third fix pass (2026-11-20, ~4 h, on the Designer's remarks).**
- Bonnet corners concentric (Designer's option 2): lid shut line r 90, bulge outline offset −45 from it (r 45), so the band between them is a constant 45 mm; bulge 12 mm, rims r 6 / r 5, groove Ø 5 with r 0.8 rims.
- Fuel cap rebuilt to follow the deck: circles R 58 / R 46 at (−2030, −520) imprinted onto the body, the ring thickened 4 mm → bezel, the disc 7 mm → lid, r 1.5 / r 2. The old flat disc floated over one side and sank into the other.
- Windscreen rebuilt: `loft_profiles` between a base curve on the scuttle and the top edge (Z 1030 over the driver), `thicken` 6, then `boolean` difference with the body (keepTools) so its foot follows the cowl exactly; ends at Y −30 / −680, edges r 2.5. Mirror moved 200 mm forward (X −950…−932).
- Headlamps. First try (v1) rejected by the Designer: an outline projected along X onto the shallow wing front stretched into a long trough with normal-ruled walls and a flat floor, with a small lamp inside. v2:
  - teardrop outline (≈ 185 wide, tail down-inboard as on the photos of the later cars) drawn in a plane ⊥ the lamp axis (forward, 20° up, 7° out) and projected along that axis;
  - niche tool = prism of the outline along the axis ∩ a slab whose face is parallel to the wing at 70 mm depth → walls along the axis and one flat floor; floor edges r 25 (reads as a bowl), rim r 3;
  - the clear cover is a copy of the wing faces inside the outline, 3 mm thick, flush with the wing;
  - lamp: revolved chrome bezel/bucket Ø 164 (ring profile, a profile touching the axis left the body invalid, 13826) and a domed lens (Sheet; `thicken` of the dome fails, 21456 / 21460), axis tilted 15° towards the wing, the bucket trimmed by the body;
  - mirrored to the left.
- Intakes under the headlamps (from the photos; the drawing's early car has none): oval 120 × 76, duct along the local surface normal (the cheek wraps back 100 mm per 150 mm across), 70 mm deep, floor r 12, rim r 6. The first try along X broke through into the wheel arch and was undone.
- 40 bodies (38 Solids, 2 lens Sheets), all valid, helper curves deleted. Screenshots and overlays retaken; new `view-headlamp.png`.

Findings: `set_visibility` does not refresh the viewport. Hidden bodies stay drawn, and bodies changed while hidden do not appear after showing them again. `unhide_all` refreshes the display, although it returns an error. A screenshot right after a non-camera change can repeat the previous frame; `set_view` first fixes it. A thicken tool flush with the target leaves an internal void in `boolean` difference (give it `front` > 0). `thicken` with `faceIds` builds walls along the surface normals, so a pocket cut with it leaves slivers of the original face at the rim; use a prism along the view axis instead.

**Cockpit: seat, dash and steering wheel (2026-11-20, ~2 h, on the Designer's "go").** References: photos of s/n 3053 (Tom Hartley Jnr).
- Seat: a one-piece bucket. 5 U-sections as control-polygon curves, from the cushion front to the top of the back (recline 16°, side wings up to 140 mm), `loft_profiles` → `thicken` 8, rims r 3.5. Two 25 × 120 slots in the back cut with `create_slot` + extrude + boolean, rims r 2. Cushion: a rounded outline imprinted onto the pan and thickened 45 (`faceIds`), so it follows the pan; top r 15. New material Leather_red. The old box seat is deleted.
- Dash: the cockpit front wall faces (plane + two R 130 corners) duplicated, thickened 3 mm into the cockpit and intersected with a prism of the outline from the photo (≈ 512 × 216, arched top under the cowl, curved bottom), edges r 1, 12 dome screws united into it; Aluminium.
- Gauges: oil pressure and water Ø 72, oil temperature Ø 64. Revolved chrome bezels plus cream faces (new material Gauge_face).
- Small parts: maker's plate 72 × 26 with 4 rivets, pilot light, ignition switch with key, column bracket with the column through it. The old dial discs are deleted.
- Steering wheel: wood rim Ø 400 (revolved ellipse 26 × 22, Wood). Three aluminium spokes (lofted plates 55 → 30 × 4, T layout at 100° / 100° / bottom), dished 40 mm, edges r 1.5. Hub with 6 screws and a horn button, column Ø 40 to the bracket. Same centre and rake as the old wheel.
- Checks: wheel, screen, body and seat do not cross (`project` of body pairs). 53 bodies, all valid. New `view-cockpit.png`, `view-seat.png`.
- Not done: gauge needles and dial numbers, the plate text, seat stitching; the passenger side stays closed (3053 has an open one with a second seat).

Screenshots: the first set came out in X-ray — the viewport's X-ray toggle was on, and the server has no display-mode tool (the screen was locked, so I could not click it). The Designer switched X-ray off; all eight images and both overlays were retaken shaded, axis views included (so axis views do not force X-ray on 26.1.3, contrary to what the skill and the `set_view` description say). The viewport shows the matcap, not the materials. Nothing committed.

## Boat "CUBE", second attempt with the surfacing skill (2026-11-20, ~3 h) — ✅ built

Same reference photo as on 2026-10-18 (an AI-generated concept: garbled text, QR code — no real boat to research). Brief agreed in chat; the Designer chose **full size 6 m**. All proportions are estimates by eye from the photo. Axes: X forward (bow +X), Y left (port), Z up, keel at Z 0. Files: `examples/cube-boat/cube_boat.plasticity` (9 Solids), `cube_boat_with_curves.plasticity` (same plus all station / helper curves), `view-photo-angle.png`.

How it is built:
- **Hull** 6000 × 1460 × 950: 12 stations, each two control-polygon half-sections (deck leaving the centre plane at a right angle; side with a vertical topside, round bilge and a straight V near the keel), `loft_profiles` deck skin + side skin with the sheer line as guide → `join` → `mirror_bodies` + `join` → `patch` both ends (planar transom, planar 50 mm stem face) → Solid. Deck centre line measures G2.
- Sheer, transom loop and stem face R15 in one call; keel R15 separately.
- **Cabin** (coaming + mast hump): loft through 8 closed control-polygon sections whose end sections lie under the deck, `boolean` union, junction R40 round.
- **Canopy**: loft through 6 sections, seated in a socket cut by a 1–2 % larger copy (≈4 mm shadow gap), socket rim chamfer 4. **Canopy arch** (windscreen frame bow): `thicken` of the canopy face 8 mm ∩ a 45 mm slab, trimmed by the hull, edges R3.
- **Mast**: revolved pod united into the hump (R12 junction), column in a socket (gap 3 mm, rim chamfer 2), platform 460 × 170 (R40 corners, edges R5), two U-frames (`pipe` along filleted polylines, united, R4), whip antenna (revolved, chamfers in the profile), orange light box R6. The mast was lowered 150 mm after comparing with the photo.
- **Deck**: two moulded vents (stadium extrude, union, R10 junction, R22 top, forward mouth with R2 rim), two recessed aft-deck hatches (imprint + `extrude_faces` −8, rims R3 / R2), two revolved stern bollards, bow cleat (filleted profile, R3).
- **Livery split lines** imprinted on both sides (yellow-panel boundary, parallel orange stripe, forefoot stripe) — faces are split for a later render; the server's `set_material` is per body, so the colours are not applied in Plasticity.
- **"CUBE"** 340 mm, engraved 3 mm on both sides (`project` along ±Y → `imprint` → `offset` −3); port text reads bow → stern, starboard text drawn separately so it reads correctly from that side.
- Materials: Carbon_dark (hull), Canopy_tint (opacity 0.55), Black_satin (mast, antenna, arch, bollards, cleat), Signal_orange (light). All 9 bodies valid; helper curves deleted from the main file.

Findings:
- **A G1 `patch` on a narrow, cornered bow opening gives three triangle faces with a flat facet, and its crease edges refuse every fillet (16065 / 16067).** A narrow planar stem section at the bow end (here ±25 mm) closed with a G0 patch is much better: it takes the fillet network in one call.
- **A sheer fillet wider than half the stem face makes the body invalid (13808) without an error** — at ±10 mm R25 failed this way; at ±25 mm R15 is valid. Run `check_bodies` after every fillet near a narrow end.
- The sheer + transom + stem network takes one call, but adding the keel to it fails (16067); the keel alone right after works.
- `fillet` `shape: "g2"` failed on the cabin junction (16065) where round R40 worked — the cabin's buried end sections make the junction run nearly tangent at its tips.
- A canopy loft section that sits just above the coaming leaves a small visible planar end face — put the end sections fully inside the receiving body.
- `project` along −Y returned only the near-side curves this time (on 2026-10-18 it returned both sides).
- `set_view` failed four times in a row ("camera did not reach the asked direction") while the Designer was orbiting the viewport; the photo-angle screenshot is the Designer's own camera.

**Fix pass by the photo (2026-11-20, on the Designer's "так, виправ", ~1 h).** Old canopy and arch deleted; the old mast pod removed from the hump with `delete_faces` (heal). New coaming + hump: loft through 9 closed sections (X +1300 … −1900, top up to 1380 at X −700, base half-width up to 495), built to envelop the old cabin everywhere, so a single `boolean` union buried the old one (and filled its canopy socket) — vents, hatches, letters and livery lines untouched; junction R40. New canopy 1500 × 675, top Z 1420 (old 1110 × 545, top 1352), socket with ≈4 mm gap, rim chamfer 4; new arch at X 480–530, R3. Mast moved to X −800 right behind the canopy on a new pod (top Z 1440, R12 junction, column socket + chamfer 2), platform now at Z 1625. 9 bodies, all valid; screenshots `view-photo-angle.png`, `view-side-port.png`, `view-iso-rear.png`, `view-top.png`; `cube_boat.plasticity` overwritten. `cube_boat_with_curves.plasticity` still holds the first-pass superstructure.

**Letter rims (2026-11-20, on the Designer's "так, зніми").** 1 mm chamfer on the rims of all eight letters (both sides, B counters included), one call per letter, every step valid. Done by a subagent so the topology reads (≈ 120 k tokens) stayed out of the main context: per letter, `include: "faces"` in a tight box; each wall face has 4 edges — floor, two neighbour seams, and the rim (the one left). Hull now 613 faces / 1453 edges; close-up `view-letters.png`; model saved. Open next: stern with two electric outboard modules (Designer picked variant 2; brief sent, waiting for "go").

**Starboard livery (2026-11-20, Designer's remark "one side differs from the other").** The first livery imprint (curves at y +900, direction −Y) reached only the port side — like `project`, `imprint` along a direction marks the first surface hit, not both sides. The same three lines were imprinted from y −900 along +Y; starboard now matches port. The letters stay as they are (each side reads correctly; a mirror copy would read backwards). `view-side-starboard.png`; model saved; hull valid, 623 faces.

**Stern: two electric outboard modules (2026-11-20, Designer's variant 2 + "go", ~2 h).** Reference for scale: Vision Marine E-Motion 180E (180 hp, 20″/25″ shaft, ≈188 kg; no overall dimensions published) — cowl and gearcase sizes are estimates from a 25″ outboard. Modules at Y ±380, 30″-class leg because the transom is ≈765 mm deep there. Per module (starboard built, then `mirror_bodies` about Y 0 — the mirrored prop is counter-rotating, as on real twins):
- `outboard-lower-*` (one body): transom plate 260 × 300 × 40 + swivel arm wrapping the leg, foil leg lofted through 3 closed control-polygon foil sections (chord 300→390, thickness 64→90; the closed splines were "ambiguous" for `loft_profiles`/`extrude_profile` by id, `regionIds` from `list_regions` worked), anti-ventilation plate at Z 121–135 (filleted outline, R4 rims), revolved gearcase Ø146 on axis Z −90, skeg to Z −343; all junctions R6 in one call, arm R6, plate R8, skeg rims R3.
- `outboard-cowl-*`: loft through 6 closed sections with a shoulder line (soft, from the section shape — not a sharp crease), end caps R45, leg socket (prism of the top foil section ×1.03/1.14, rim chamfer 2), three cooling slots per side (rims R2), top groove from an imprinted stadium + `extrude_faces` −6, rim R1.5.
- `outboard-light-*`: orange insert = the groove floor thickened 4 mm, narrowed for a shadow gap, top R1.5.
- `outboard-prop-*`: revolved hub (chamfers in the profile), three blades (stadium-ish outline, ±5 mm, rims R3, 28° pitch, `array_radial`), roots R3; Ø ≈396.
- Transom: recessed light pocket 340 × 22 between the brackets (rim R2) with an orange insert `transom-light`.
18 Solids, all valid; materials set; helper curves deleted; `view-stern.png`, `view-outboards.png`; model saved (4.2 MB). Hub profile creases (mild cone transitions) were left as drawn.

**Spade rudder (2026-11-20, Designer's choice of the balanced spade, ~40 min).** On the centre line, stock axis X −2750 (250 mm ahead of the transom), clear of the props (Y ±180…578). Bearing boss Ø140 revolved and united into the hull bottom (junction R6), socket Ø55 cut through it (rim chamfer 1.5), separate bearing bush Ø53/Ø30 with chamfers in its profile (`rudder-bearing`), rudder = blade lofted through 3 foil sections (chord 300→220, thickness 36→26, Z −26…−340, swept LE/TE) + stock Ø28 inside the blade up into the bush (gaps 1 mm), top/bottom rims R2 (R3/R5 refused — the trailing edge is only ≈2 mm thick), stock junction R3. 20 Solids, all valid; `view-rudder.png`; model saved.

Findings: a stock wider than the blade leaves ledges whose edges refuse fillets (16065) — keep the stock inside the foil; `revolve_profile` by id is refused when an old profile wire lies in the same plane (delete helper wires right after use); `undo` steps back through deletes too, so count steps before undoing.

Finding: edge/face ids keep their numeric suffix across body versions — only the version prefix changes — but a fillet that trims an edge gives it a new suffix, so re-read after fillets.

Finding: enlarging a merged-in part is cheap when the new shape is built to envelop the old one — one union replaces it without rebuilding the details around it.

Not done / differs from the photo: in side view the canopy still rises less above the hump than in the photo; the small "CUBE" on the yellow aft panel, QR code, small texts, the interior under the canopy and any underwater gear are left out; the underwater hull shape is a guess. Only one screenshot was saved (camera control was taken by hand meanwhile). Nothing committed.

## Promo of the free-form surfacing release (2026-11-20) — planned, OpenSpec change `promo-surfacing-video`

Planning only, nothing built. Artifacts in `openspec/changes/promo-surfacing-video/` (proposal, spec `promo-render-pipeline`, design, 30 tasks in 8 groups); `openspec validate --strict` passes.

Designer's decisions: 16:9, 60 fps, ~65–70 s; structure of the first promo, look of the Spectrum cut; Maserati 300S and CUBE boat; per object several detail fly-throughs + a 360° orbit (no assembly animation); zebra / curvature captured from Plasticity (or Blender material preview) to show the CAD surface and that the mesh density follows curvature; mesh export through the Plasticity → Blender bridge with tessellation per part; Claude sets base light, the Designer fine-tunes; render settings tuned on the laptop; final render on **free Colab (T4)** with the Designer's own notebook `Мій диск/Colab Notebooks/blender-render.ipynb` (`gdrive_direct` writes straight to the configured Drive folder), Maserati first, then the boat; PNG sequences on G:; edit in AE + Audition (Premiere only for a Shorts cut). Stages: 3D → curvature capture → edit on previews → approval → final render.

Laptop: Ryzen 7 5800H, 16 GB RAM, RTX 3050 Laptop 4 GB, Blender 5.3 with the `plasticity` add-on; no Octane, so the look is rebuilt in Cycles.

Open: three fly-through details per object (proposed: headlamp / wire wheel / cockpit; canopy + mast / outboards + prop / engraved "CUBE"), section durations, music source, Shorts cut.

**Group 1, feasibility check — done (2026-11-20, ~1 h).** Plasticity 26.1.3 here is `C:\Program Files\Plasticity\app-26.1.3` (started by `native_launch`); models copied to `C:\Projects\promo-work\` (Plasticity refuses Cyrillic paths). Bridge add-on 2.2.1 in Blender 5.3, driven by a probe script in GUI Blender (the bridge needs `bpy.app.timers`, so not headless). Result `C:\Projects\promo-work\maserati_bridge.blend`, test frames `promo/renders/surfacing/test/`.

| Measure | Plasticity default facets | Refacet tol 0.001 / angle 0.15 (relative to bbox) |
|---|---|---|
| Bodies / triangles | 53 / 447 k | 53 / 577 k |
| Viewport, Solid / Material Preview | 92 / 83 fps | 105 / 97 fps |
| GPU memory in use (whole card, Plasticity + LM Studio + Figma included) | 3.5 of 4 GB | 3.2–3.3 of 4 GB |
| Blender RAM (working set / private) | 1.2–1.4 GB / 3.4 GB | same |

Cycles on the laptop (RTX 3050 4 GB, OptiX, 256 adaptive samples, threshold 0.02, OptiX denoiser, probe studio with 3 area lights, glossy paint, floor): **960 × 540 — 5.2 s, 1920 × 1080 — 14.0 s per frame**, no out-of-memory. The probe light is overexposed; look is not judged here.

Findings:
- **The bridge crashes Blender 5.3** (`EXCEPTION_ACCESS_VIOLATION` in `mesh_normals_corner_custom_set`) on meshes with degenerate triangles: `Dash_panel` has 12 in Plasticity's default facets. A minimal mesh does not crash. Worked around by a runtime shim in the probe (add-on files untouched) that skips custom normals for such meshes. On the refacet path the add-on passes indices in the original vertex numbering, so the shim's out-of-range check gave false alarms there and left every body without Plasticity normals in this probe — the check must compare against the normals count before the real export.
- Free RAM was only 1.2–1.3 GB of 15.4 during the probe (memory compression 2 GB; Chrome, two Claude processes, LM Studio and Figma open; LM Studio and Figma also hold GPU memory). Close them for heavy steps.
- 2200 frames × 14 s ≈ 8.5 h on the laptop GPU itself — about what the free T4 would take, before DOF and the final light.

Next: 1.3 — report to the Designer and agree the laptop / Colab split. *(reported; split still open)*

**Task 2.1 + materials + studio (2026-11-20, ~1.5 h).** Scene `promo/blender/maserati.blend` (working copy `C:\Projects\promo-work\maserati.blend`, backups `maserati_before_bk / _bk_raw / _before_studio / _studio.blend` there).
- Export tool `promo/tools/bridge_export.py` + `tess_maserati.json`: per-part refacet through the bridge (tol / angle relative to each body's bbox): hero (Body, headlamp covers / lenses / bezels, Windscreen, Mirror_head) 0.0002 / 0.05; wheels, tyres, spinners 0.0005 / 0.08; rest 0.001 / 0.15. **447 k → 1.62 M triangles** (hero 932 k, wheels 521 k, rest 169 k). Linked duplicates: Wheel_RL → FL, spinners FR / RL / RR → FL (mirrored where needed) → 1.50 M unique; Wheel_FR / RR and the mirrored tyres tessellate with a different vertex count and stay separate (config now also links Wheel_RR → FR for the next export).
- Earlier artefacts on the headlamp glass and bonnet shut lines came from the probe shim stripping Plasticity's custom normals on the refacet path (indices were checked against welded vertices instead of the normals array). Fixed in the export tool; all bodies carry custom normals except `Dash_panel` (12 degenerate triangles → sharp by 30°).
- Materials: all made in Blender, none come over the bridge. On the Designer's word taken from **BlenderKit** (signed in, add-on's own download operator, `promo/tools/bk_materials.py` in GUI Blender — the BlenderKit client does not start headless): body "Red Car Paint" (procedural, clear coat), wheels + spinners "Gold fresh and polish", tyres "Black Rubber" (procedural), glass "AR3DMat Architectural Clear Glass" (windscreen, headlamp covers and lenses, pilot lens), chrome "Polished Chrome Metal", taillights "Mosaic Glass (Red Glass)", dark parts "Dark Gunmetal", seats "Red leather", steering rim "Pear Satin varnished wood", dash "Editable Brushed Aluminium", gauge faces "Brushed paint cream". First picks rejected by the Designer: Damascus steel body, "Tire Rubber" with tread texture. Bridge meshes have no UVs, so `promo/tools/uvless_materials.py` moves texture coordinates from UV to Object and sets image textures to Box projection.
- Studio: the Designer loaded BlenderKit scene **"White Light Studio"** (`C:\Projects\promo-work\studio.blend`: top / left / right softboxes, side reflection panel, cove backdrop ≈ 14 × 16 m, view transform Standard). Appended into the Maserati scene with `promo/tools/append_studio.py` (collection "Studio"; placeholder sphere and its camera left out). **This replaces the Spectrum dark look of design decision 2 / task 2.3** — Designer's choice.
- Test frames in the studio (`promo/renders/surfacing/test/maserati_studio_{overview,headlamp,wheel}.png`, 1080p, 256 adaptive samples, laptop GPU): **144 s / 72 s / 49 s** per frame — 5–10× the probe studio. At this cost 2200 frames are 30–90 h; render settings (light paths, caustics, samples, light tree) must be tuned in 2.7.
- Blender 5.3 tool gotchas: GUI Blender started without a file prints nothing to a redirected stdout; `--factory-startup` disables the BlenderKit extension; `links.new` onto a linked input replaces the old link (removing it again raises).

**Designer's pass on light / materials / cameras (2026-11-20).** Saved as `C:\Projects\promo-work\maserati_correct.blend` (kept untouched as the Designer's original). Changes: three cameras `Camera` (overview), `Camera._closeup` (front wheel + headlamp), `Camera_cabine` (cockpit, active); world black; samples 200; tyres "Matte Tire Rubber" (UV-textured — without UVs it reads as one flat colour, as in the viewport; left as is), spinners "Polished 24k Gold", seats and steering rim "Stained Leather", dash / horn / steering spokes "Stainless Steel". Studio lights unchanged. Stills: `promo/renders/surfacing/test/maserati_correct_*.png` — 38 / 47 / 45 s per 1080p frame on the laptop.

**Render optimisation (on the Designer's "оптимізуй").** `promo/tools/optimize_render.py`: adaptive sampling on (threshold 0.04, min 32), caustics off, bounces total 8 / diffuse 3 / glossy 4 / transmission 8, persistent data on; samples, denoiser (OIDN) and look unchanged. Same three cameras: threshold 0.02 → 22 / 30 / 33 s (PSNR 47–53 dB vs. original); **threshold 0.04 → ≈ 22 / 24 / 21 s** (PSNR 44.7–46.3 dB, no visible difference) — about half the time. Main scene `promo/blender/maserati.blend` = Designer's file + these settings. At ~20 s per frame (less inside an animation, persistent data keeps the BVH) 2200 frames ≈ 12 h on the laptop GPU.

Still open: scene frame rate is 24 (the spec asks for 60 — set with the shots in 2.5); 2.2 / 2.4 approvals have not been given in words.

2.2 and 2.4 approved by the Designer ("Так, до прольотів").

**Frame rate 24 fps (Designer, 2026-11-20: "давай повернемось на 24 — це збереже час").** Replaces the 60 fps of the plan in all change artifacts (proposal, design, spec, tasks); 2.5× fewer frames to render.

**Shots — task 2.5 (2026-11-20).** `promo/tools/build_shots.py` + `shots_maserati.json`: one camera + aim empty per shot (Track To; with DOF the aim is the focus object), eased Bezier keys, constant-speed orbit, markers bound to the cameras, near clip 1 mm, collection "Shots"; the Designer's three cameras stay. 24 fps, 444 frames:

| Shot | Frames | What | Lens / DOF |
|---|---|---|---|
| maserati_fly1 | 1–84 (3.5 s) | glide along the right wing from the headlamp down to the intake and grille | 50 mm, f/2.8 |
| maserati_fly2 | 85–168 | arc around the front-right wire wheel, focus on the spinner | 50 mm, f/2.8 |
| maserati_fly3 | 169–252 | from the Designer's `Camera_cabine` push-in to the wheel and gauges | 40 mm, f/4 |
| maserati_orbit | 253–444 (8 s) | 360° at constant speed, starts at the Designer's `Camera` azimuth (−52°), r 5 m, z 2 m | 45 mm, no DOF |

Orbit radius 5 m, not the 6.85 m of the Designer's overview camera: at 6.85 m the path crosses the side softboxes (y ±6). First orbit try with 35 mm / z 2.4 left the car at a third of the frame → 45 mm / z 2.0. Workbench playblasts (50 %, `promo/tools/playblast.py`): `promo/renders/surfacing/playblast/maserati_*.mp4`, contact sheets `sheet_*.png`; frame counts checked with ffprobe (84 / 84 / 84 / 192 at 24 fps). Workbench shows the BlenderKit materials grey (no viewport colours). Scene saved to `promo/blender/maserati.blend` (before the shots: `C:\Projects\promo-work\maserati_before_shots.blend`).

2.6 approved by the Designer ("Затверджую, далі човен"). 2.7 (render settings per shot) is still open — the settings themselves are in place (`optimize_render.py`), per-shot test frames not yet made.

**CUBE boat scene — task 3.1 in progress (2026-11-20).** Plasticity 26.1.3 with `C:\Projects\promo-work\cube_boat.plasticity` (20 bodies; materials Carbon_dark, Canopy_tint, Black_satin, Signal_orange). Export `bridge_export.py` + `tess_cube.json`: hero (hull, canopy, canopy-arch, outboard cowls and props) 0.0002 / 0.05, detail (mast, lights, outboard lowers, cleat, bollards, transom light) 0.0005 / 0.08, rest 0.001 / 0.15 → **159 k → 1.04 M triangles**, no degenerate meshes. Linked: outboard lights port → stb, bollard.001 → bollard; mirrored cowls / lowers / props tessellate with a different vertex count and stay separate.
- Livery (`promo/tools/livery.py` + `livery_cube.json`) by Plasticity face id, both sides alike: aft side panel (faces 78679 / 85650, x −2.93…−0.21) → slot 1 yellow; stripe between the diagonals (83658 / 85651) and the forefoot strip at the bow bottom (83661 / 85648) → slot 2 orange; the rest of the hull and the engraved letters slot 0. The reference photo is not in the repo — colours (yellow aft panel, orange stripes, carbon hull) are a proposal for the Designer.
- BlenderKit (`bk_materials.py` now fills one material slot with `"slot"`): hull and cowls "Carbon Fiber Black", livery "Yellow Exterior Car Paint" / "Metallic Orange Car Paint", canopy "Smoked Light Colored Glass", black parts "Black Textured Plastic", lights "Orange Glossy Plastic". `uvless_materials.py`, `optimize_render.py` applied.
- Studio: props and rudder hang 0.34 m below the keel, so the studio is lowered 0.35 m and moved +0.83 m in X (`append_studio.py` now takes an offset, prefers the scene / collection named "Studio*" in the source file and copies its samples). First with the raw `studio.blend` (grey world 0.051): boat dim but readable, livery matches on both sides. Then with the Designer's tuned studio from `maserati_correct.blend` (black world, 200 samples): **the boat renders as a black silhouette** — the softbox emission goes through a Light Falloff (quadratic) node, so on a 6.9 m dark carbon boat almost no diffuse light arrives; the Maserati only reads through glossy reflections of the softboxes in its red paint. Test frames `promo/renders/surfacing/test/cube_{stb_front,port_rear,letters}.png` (current = black version).
- Scene saved `promo/blender/cube.blend` (working copy `C:\Projects\promo-work\cube.blend`, backups `cube_bridge / cube_before_bk / cube_raw_studio.blend`), opened in Blender for the Designer to light.

**Designer's pass on the boat (2026-11-20), saved as `C:\Projects\promo-work\cube_correct.blend` (kept untouched).** Cameras `Orbit`, `Side`, `Back` (active); "Clean chrome" on mast, antenna, bollards, bow cleat, outboard lowers and props, rudder; canopy "Cool glass"; studio objects and black world unchanged. Stills `promo/renders/surfacing/test/cube_correct_{Orbit,Side,Back}.png`, **≈ 17 s per 1080p frame** — the carbon now reads through soft softbox reflections, livery bright, chrome lit. 3.1 and 3.3 closed (livery matched on both sides in the earlier raw-studio frames; lit stills now).

**Boat shots — task 3.5.** Main scene `promo/blender/cube.blend` = Designer's file + `build_shots.py` with `shots_cube.json`, 24 fps, 444 frames:

| Shot | Frames | What | Lens / DOF |
|---|---|---|---|
| cube_fly1 | 1–84 | from the Designer's `Side` along the canopy to the mast | 50 mm, f/4 |
| cube_fly2 | 85–168 | arc behind the stern from the Designer's `Back` side to the other, both props and the rudder | 50 mm, f/4 |
| cube_fly3 | 169–252 | starboard side from the bow: engraved "CUBE", then the orange stripe and the yellow panel | 50 mm, f/4 |
| cube_orbit | 253–444 | 360°, starts at the Designer's `Orbit` azimuth (−51°), r 5.5 m, z 4.2 m | 30 mm, no DOF |

Orbit radius 5.5 m, not the 6.6 m of the Designer's `Orbit` camera (the softbox planes are at y ±6). Known: halfway round the camera is near the stern, so the outboards come out large and touch the right frame edge (30 mm perspective). Playblasts `promo/renders/surfacing/playblast/cube_*.mp4`, sheet `sheet_cube_all.png` (Workbench shows the livery in viewport colours).

3.6 approved by the Designer ("Так, затверджую"), after the canopy arch was switched to his "Clean chrome" (`promo/blender/cube.blend`; still `promo/renders/surfacing/test/cube_Side.png`).

**Per-shot render tests — 2.7 done, 3.7 open (2026-11-20).** `promo/tools/render_shot_tests.py` renders the middle frame of every shot (scene settings: 200 samples, adaptive 0.04, OIDN, bounces 8, persistent data), laptop GPU, 1080p; frames `promo/renders/surfacing/shot_tests/`, sheet `sheet_shot_tests.png`.

| Shot | Frame | s / frame | | Shot | Frame | s / frame |
|---|---|---|---|---|---|---|
| maserati_fly1 | 42 | 26.0 | | cube_fly1 | 42 | 17.3 |
| maserati_fly2 | 126 | 27.2 | | cube_fly2 | 126 | 16.7 |
| maserati_fly3 | 210 | 21.2 | | cube_fly3 | 210 | 27.2 |
| maserati_orbit | 348 | 18.5 | | cube_orbit | 348 | 15.1 |

Totals at these rates: Maserati 444 frames ≈ 2.7 h, boat ≈ 2.2 h — **≈ 5 GPU-hours for both on the laptop itself** (single stills include scene load; inside an animation persistent data saves part of it). The free Colab T4 is no longer the only way; the split is the Designer's call.

Open: **`cube_fly3` renders almost black** — the starboard carbon at a grazing angle catches no softbox reflection and the engraved letters are black on black. Needs a light decision (a strip light / reflector for the side, or a camera path that picks up the side softbox reflection).

**cube_fly3 light strip — 3.7 closed (Designer: "Додай світлову смугу").** `promo/tools/add_strip_light.py`: area light `Strip_fly3` 4.5 × 0.4 m at (0.75, −2.4, 0.15) aimed up at the starboard side (1.0, −0.65, 0.6), 300 W, invisible to the camera, power keyed constant 300 W on frames 169–252 only (0 elsewhere — the approved shots keep their look). It sits low beside the camera path, where the mirror reflection off the side lands at letter height: the carbon weave now shows a light band and the engraved "CUBE" reads by its rims (`shot_tests/cube_fly3_f0210.png`, 19.4 s).

**Fix found on the way: orbits were not constant-speed.** In Blender 5 the F-curves live in the action's channelbag per slot; `build_shots.py` read `action.fcurves` and silently set nothing, so both orbits kept the default Bezier ease (slow-in / slow-out at the ends). Fixed with `bpy_extras.anim_utils.action_get_channelbag_for_slot`; shots of both scenes rebuilt (same paths, orbits now LINEAR — checked), strip re-added. Same gotcha handled in `add_strip_light.py`. Both scenes copied to `promo/blender/`.

**2D parts — group 5 (2026-11-20, on the Designer's "Так, роби 2D", worked unattended).** New format `surfacing` in `promo/tools/build.py`; templates `promo/src/surfacing/*.html` → project `promo/videos/surfacing-2d` (HyperFrames 0.9.72, root `data-fps="24"`, 36 s, no audio — sound goes to Audition). Seven scenes back to back:

| Scene | Start–length (s) | Content |
|---|---|---|
| s1-open | 0–4.5 | typed prompt "model a Maserati 300S and a boat with free-form surfaces", "plasticity-mcp · 145 tools · free-form surfacing — connected" |
| s2-maserati | 4.5–8 | Maserati isometric drawing draws itself (visible lines only, 64 chunks — 25 k hidden spoke lines left out), tool log of the real build (24 sections, loft_profiles shoulder guide, patch tail G1 / mouth G0, fillet g2, loft_edges clamped, pipe spokes, measure_continuity G2 0.000002°, 53 bodies valid) |
| s3-cube | 12.5–6 | CUBE isometric with hidden lines, tool log (24 hull sections, loft deck + side, patch G0, fillet R15, cabin loft, boolean R40, project + imprint "CUBE", 20 solids valid) |
| s4-cards | 18.5–4.5 | "Free-form surfacing" + five cards with small line diagrams: patch G0·G1·G2, loft_edges clamped, sweep_profile 1–3 rails, fillet round·conic·G2, measure_continuity 0.000002° |
| s5-sheets | 23–5 | the two presentation sheets as scrolling columns, recoloured to light lines on #161616 (PIL, not CSS filters) |
| s6-stats | 28–4 | "145" count-up, MCP TOOLS, four pills |
| s7-outro | 32–4 | lockup, GitHub URL, Maserati side elevation drawing behind (Plasticity names the side views `front` / `back`; `left` / `right` are the end views) |

Icons are inline SVG (check mark, arrow) — no text glyphs, per the icon rule; the first promo's ✓ / → are not reused. `npx hyperframes check` passes (`ok: true`); remaining warnings accepted: film_silent (by design) and the 28 px type floor (log / tag sizes carried over from the first promo). Fixed on the way: log lines overflowing their box (shortened, box 540 px), low-contrast grey labels (#6f → #8f), opening line held longer (s1 4 → 4.5 s). `promo/tools/split_sections.py` cuts the render into one frame-exact clip per scene for AE.

**5.2 done.** `npx hyperframes render --fps 24 -q high` → `promo/videos/surfacing-2d/renders/surfacing-2d.mp4` (1920 × 1080, 24 fps, 864 frames, 36.0 s, 6.3 MB, 13 min 55 s on the laptop). Split with `split_sections.py` (CRF 12) into `promo/assets/video/surfacing-2d/s1-open … s7-outro.mp4`; ffprobe per clip: 108 / 192 / 144 / 108 / 120 / 96 / 96 frames at 24/1, matching the scene lengths.

**Final 3D render started on the laptop before the edit (2026-11-20 ~21:05, Designer: "Запусти зараз… прийду додому, подивлюся").** Deviation from the plan (spec: final render only after the edit is approved; design: on Colab) — the Designer's call; cameras are approved, so the frames stay valid unless a camera changes later (then only that shot is re-rendered). Designer also: **PNG sequences only, no video file**. `promo/tools/render_final.ps1` (keeps Windows from idle-sleep via SetThreadExecutionState, no settings changed) → `render_final.sh` → `render_shots.py` per scene: `promo/renders/surfacing/final/<shot>/frame_####.png` (PNG RGB 8-bit, frame numbers = scene frames: fly1 1–84, fly2 85–168, fly3 169–252, orbit 253–444 in each scene), overwrite off + placeholders, so a rerun resumes; empty placeholders of cut-off frames are deleted at start. Log `promo/renders/surfacing/final/render.log` (SHOT start / done per shot, COUNT per folder at the end). Expected ≈ 5 h (Maserati ≈ 2.7 h, boat ≈ 2.2 h). A closed lid or manual sleep stops it; run `render_final.ps1` again to resume.

Progress 23:03: Maserati fly1/fly2/fly3 done (84 frames each, 35 / 39 / 29 min); orbit renders at ~18 s a frame. The studio softboxes are in view in the orbit frames (top of frame); the Designer decided to keep them as they are (2026-11-20) — no re-render.

Colab in parallel (Designer's yes, 2026-11-20 ~23:20): Colab renders cube_orbit (frames 253–444) while the laptop goes on with its queue. Packed copy of the boat scene (all 38 textures packed) + render_shots.py in `G:\Мій диск\promo-render\`; Colab writes to `MyDrive/promo-render/final/cube_orbit/` with the same frame numbers; a background copy on the laptop moves finished frames into `final/cube_orbit/`, so the laptop skips them when it gets there. Colab must run Blender 5.3.0, the same as the laptop. Started 23:24 in a separate notebook `Colab Notebooks/Untitled3.ipynb` (T4, official blender-5.3.0-linux-x64 from ftp.nluug.nl, OptiX); ~42 s a frame on the T4, so roughly 2 h for the orbit. First frame (253) arrived on the laptop and looks right.

Laptop render stopped at 23:41:40 (frame 432 of maserati_orbit): Blender, render_final.sh and the PowerShell wrapper all gone, no error in the log or the Windows logs; the only event near it is a Google Drive FS warning at 23:41:51 (the project lives on the Drive-streamed G:). Restarted 23:50 with render_final.ps1; it resumed at frame 432. A background watch now reports if Blender disappears again before "render_final end".

**Final 3D render done 2026-11-21 01:29.** All 8 shot folders complete in `promo/renders/surfacing/final/` (1.6 GB): maserati_fly1/fly2/fly3 84 each, maserati_orbit 192, cube_fly1/fly2/fly3 84 each, cube_orbit 192; 0 empty files; frame numbers match the scene timelines (1–84, 85–168, 169–252, 253–444). cube_orbit: 253–409 from Colab, 410–444 from the laptop; the seam shows no jump (frame-to-frame difference at 409→410 equals neighbouring frames). Colab cell stopped and runtime disconnected after the end. Colab copies (`Мій диск/promo-render/`) can be deleted once the Designer has checked the frames. OpenSpec tasks 8.3 and 8.4 checked.

**Edit in After Effects (2026-11-21, Designer approved the plan, music A).** `promo/ae/surfacing-cut.aep`, three comps at 1920 × 1080, 24 fps, 81 s:
- "Surfacing video": back to back s1-open 0–4.5, s2-maserati 4.5–12.5, ZEBRA slot (text placeholder) 12.5–16.5, maserati_fly1/2/3 16.5–20–23.5–27, maserati_orbit 27–35, s3-cube 35–41, ZEBRA slot 41–45, cube_fly1/2/3 45–48.5–52–55.5, cube_orbit 55.5–63.5, s4-cards 63.5–68, s5-sheets 68–73, s6-stats 73–77, s7-outro 77–81. The 3D shots are the final PNG sequences (interpreted at 24 fps), the 2D ones the HyperFrames clips.
- "Surfacing composite": the Spectrum HUD carried over by merging spectrum-cut.aep and duplicating its comp (same fonts, sizes, positions): TL PLASTICITY MCP, TC object name (expression), TR CYCLES · 200 SPP, BL 40 BODIES / 20 SOLIDS (expression), BR 145 TOOLS, timecode `timeToTimecode(time, 24, false)`; eight title + subline pairs (HEADLAMP, WIRE WHEEL, COCKPIT, 360°, MAST, OUTBOARDS, ENGRAVING, 360°) with 10-frame fades by expression on in/out; cross, progress bar (Trim End by expression) and `PART #n / 8` only over the 3D parts. The top HUD row is hidden over the 2D sections (s1 logo, s2/s3/s5 headers collided with it) — a deviation from the plan, which kept labels over 2D too. Labels keep the Spectrum positions (≈80 px from the frame edge), the video is full frame without the loader border.
- "Surfacing cut": composite ×3 with Shift Channels CA, "Post · vignette grain" (CC Vignette + Noise 6 %), music A (`A-darktech-reveal-106s.wav`) from 0 with a fade to −48 dB over 78.5–81 s.
- Gotcha: duplicating the Spectrum comps also copied the Spectrum proxy, so the first frame checks showed the Spectrum cut; proxies cleared with `footage.set_proxy` (no path).
- Maserati iso drawing bug (Designer): 14 stray arcs — circles of r ≈ 212–333 mm in the floor plane around both wheels, from `export_drawing` — removed from `promo/assets/svg/maserati-iso.svg` (original kept in the session scratchpad); 2D sections re-rendering to `renders/surfacing-2d-v2.mp4` → `assets/video/surfacing-2d/v2/`, then `footage.replace` of s2 in AE. Root cause in the exporter (floor-plane circles at the tyres) not investigated — after the promo, with the windscreen gap.

Next: replace s2 with the v2 clip; group 4 (zebra capture) fills the two slots; 6.3 music / SFX mix in Audition; 6.4 review render.

**Fonts, zebra, glow (2026-11-21, Designer):**
- Fonts across the cut: Adhesive Nr. Eight for titles, Owners for everything else. AE: `project.replace_font` CascadiaMono-Roman → Owners-Medium (HUD, labels, timecode, PART), Montserrat-Regular → Owners-Regular (sublines). 2D sources (`promo/src/common.css`, `surfacing/*.html`): JetBrains Mono and Montserrat → "Owners". Owners is an Adobe Fonts family (activated, no file to bundle): Chrome picks it from the system, so `hyperframes check` reports font_family_without_font_face — render on this machine only. 2D re-render `renders/surfacing-2d-v3.mp4` → `assets/video/surfacing-2d/v3/` (also carries the wheel fix); v2 was stopped half-way.
- Zebra (group 4) done in Blender instead of a Plasticity capture (Designer's choice): `promo/tools/render_zebra.py`. The MatCap version (Workbench, check_reflection_horizontal) was rejected as cheap-looking; the approved look is a design-studio light tunnel — longitudinal light lines in the world (camera sees flat #161616), black clearcoat override paint, EEVEE 64 spp — plus `tunnelwire` (same paint with 1 px triangle edges). Camera: the shot's orbit camera start, same radius / height / lens, linear turn of 60° (Maserati) / −35° (boat, so the bow stays in frame), 96 frames. Output `promo/renders/surfacing/zebra/<prefix>_<mode>/`. Plan for each 4 s slot: tunnel 2 s, crossfade to tunnelwire.
- Glow: the Designer's compositor in maserati.blend (Glare Fog Glow → "Bloom" group) copied into cube.blend with `promo/tools/copy_compositor.py` (the pre-glow backup `cube.before-glow.blend` was deleted 2026-11-21 on the Designer's word). The boat's final PNG shots were rendered without it and stay as they are (Designer: "човна не чіпай … та не парся"): the glow goes on the boat zebra only. A post glow in AE was tried (luminance extract + blur, compared with a Cycles reference frame `promo/ae/check/cube_ref_glow_0361.png`) and dropped; the boat shots now sit in a precomp "CUBE shots" inside "Surfacing video" (no effects).

Known bug (Designer, 2026-11-20, for later — render left running): in maserati_fly3 the windscreen floats above the body: a visible gap between the glass's lower edge and the cowl in front of the cockpit. Cause not checked yet (Plasticity model placement vs. the Blender export). Order set by the Designer: finish the promo first with the frames as rendered; only after the promo is done, look into it in Plasticity.

Next: check the finished sequences; group 4 (curvature capture) with the Designer; group 6 (edit in AE + Audition) can use the final frames directly instead of previews.

## Next action

- **Cordless phone from one photo (2026-12-22/23), `examples/phone/`** (sizes, sources and limits in its `README.md`): handset and stand as separate parts, 77 bodies, all valid; `.plasticity`, `.step`, 15 screenshots, 8 SVG drawings and the presentation sheet; merged into `main` with PR https://github.com/ozymandi/PlasticityMCP/pull/36. The build scripts, the brief and the comparisons with the photo stay in the local `examples/cordless-phone/`, not in git (`build/` is ignored; the photo is not ours to publish). Three rules from it are in the skill, 1.5.1: count the openings of letters, walk the reference as a list, level paired signs by number. Rendered in Blender 5.3 (Cycles) with the light and camera of the photo; the 360 turn is accepted by the Designer: `examples/phone/phone-360.mp4`. The Blender scene and scripts are local, in `examples/cordless-phone/render/`, not in git.

- **Edges by meaning, warnings, next step after a refusal, framing a place (2026-12-22), change `smarter-edges-and-replies`.** Taken over from SecondSurface at the Designer's request; merged into `main` (PR https://github.com/ozymandi/PlasticityMCP/pull/34, merge commit `f06a41e`) and archived, 25 of 25 tasks. `get_body_topology`, `fillet` and `chamfer` choose edges by `convexity`, `minLength`, `near`, `run`; `boolean`, `fillet` and `chamfer` check their result (`warnings`) and end a kernel refusal with `Next:`; `set_view` takes `at` + `half`. Skill 1.5.0, guide, README, `docs/coverage.md`. What the trial showed: `docs/edges-and-replies-spike.md`.
  - Tests: offline all pass; live 464 checks in the full run, then `edges`, `feedback`, `place`, `solid` again on the final code.
  - **Open: a Windows modal in the `document` smoke group.** `open_document` with `discardChanges` in a document of 23 bodies stopped on a native dialog that only the person can close; after it was closed the file opened and the group passed. The code of `open_document` was not changed here; what the dialog asks is not known yet. Do not run that group unattended.
  - The trial's findings (task 1.6) were put to the Designer with the question whether he accepts them and wants a PR; he chose Create PR (2026-12-22). None of the conditions for stopping had come up.
  - Done after the merge (2026-12-22): the server is built from `main` in `C:\Projects\PlasticityMCP`, the installed skill is 1.5.0, the G: copy is on `f06a41e`, the specs hold two new capabilities (`edge-selection`, `operation-feedback`). The MCP client has to be restarted to see the new parameters.
  - Next: find out what the Windows dialog above asks; not agreed: distance between two bodies, threads by a standard, the skill and the guide from one source.

- **Latest (2026-11-20, drawings):** CUBE boat drawings through `export_drawing`, all 20 Solids, hidden lines included (no stack overflow at ≈1–2.2 k visible / 3.5–4.3 k hidden lines per view): `examples/cube-boat/drawings/cube-{front,back,left,right,top,bottom,isometric,sheet}.svg`, and `cube-presentation.png` (1600 × 6637) built with `examples/tools/presentation.py` (visible lines only). **Before (skill):** skill 1.4.0 — the general findings from the boat (two-skin loft, tapered loft end, loft out of another body, foil profile and radial parts, enlarging a united part, recess and inlay on curved faces, fillet network order, thin-edge radius limit, narrow-end fillet check, regionIds for closed splines, one-sided imprint/project, undo through deletes, id suffixes, set_view while the user orbits) added to `skills/plasticity-mcp/SKILL.md` and condensed into `modelling_guide` topics (`guide.ts`); `~/.claude/skills/plasticity-mcp/SKILL.md` is byte-identical. Merged as PR #24 (main `f8320a3`); `C:\Projects\PlasticityMCP` pulled to `f8320a3` and built — the new guide topics reach Claude after a client restart. **Before:** boat "CUBE" rebuilt at 6 m with the surfacing skill — see "Boat CUBE, second attempt". Fix pass done (larger coaming/hump and canopy, mast moved behind the canopy, four screenshots). Letter rims chamfered 1 mm; starboard livery added; stern with two electric outboard modules built; spade rudder added. Open: the Designer's review of the stern and rudder; skill candidates: narrow planar stem instead of a G1 bow patch, fillet width vs. stem width check. **Before:** Maserati cockpit done (bucket seat, aluminium dash with gauges, wood-rim three-spoke wheel) — see "Cockpit". **Before:** Maserati third fix pass done (concentric bonnet, fuel cap, windscreen, headlamps v2, intakes) — see "Third fix pass". Open: the Designer's review of the headlamps v2 and the intakes. **Before:** Maserati 300S built (section above). Shaded screenshots retaken after the Designer turned X-ray off. Open: whether the server gets an X-ray / display-mode switch, and correcting the "axis views are X-ray" line in the skill and `set_view`; fender crests, mouth, tail lights, windscreen, tail and spokes (2 × 36) are fixed — the model now matches the brief. Server findings worth a look: patch guides across an opening fail (22094 / 22096), `extend` on a multi-face Sheet's open loop destroys the body, control points of a patch face are not listed by the filtered `get_body_topology`.

0. **Now (2026-11-20):** free-form surfacing is merged into `main` (PR https://github.com/ozymandi/PlasticityMCP/pull/4, merge commit `622048e`); the OpenSpec change is archived and `openspec/specs/` holds its seven capabilities. Both copies are on `main` at `622048e`: `C:\Projects\PlasticityMCP` (Claude's MCP server — rebuilt, tests pass) and this G: copy. Not committed here: the Spectrum portfolio note above and `promo/`. Next: model a real free-form object with the new tools; open PR #3 (te9no, Windows build and drawing bounds) may now conflict with the merged changes. Skill sync (2026-11-20): the user-level copy's "Pitfalls (field-tested)" section is moved into the repository skill (v1.2.0) — PR https://github.com/ozymandi/PlasticityMCP/pull/5, branch `skill-pitfalls`, waits for the Designer's merge; `~/.claude/skills/plasticity-mcp/SKILL.md` is now byte-identical to it. LM Studio on this machine has no Plasticity server registered (only comfy-queue, gen); OpenCode uses `C:\Projects\PlasticityMCP`. PR #5 merged (main `d5387cd`, both copies on it). Guide topic `pitfalls` for local LLMs (the skill's pitfalls without the chess layout) merged as PR #6 (main `973b933`); both copies are on it and `C:\Projects\PlasticityMCP` is rebuilt — restart Claude / LM Studio / OpenCode to get it. Fixes from the Maserati run (2026-11-20, ~1 h): on the local branch `review-fixes-maserati`, not committed — the "axis views are X-ray" claim removed from the skill, the guide topic `drawing` and `set_view` (X-ray follows the window toggle); `sweep_profile` with `thickness` falls back to sweep a Sheet + `thicken` (half each side) when Plasticity's wall fails (`hollow`, 914); three new pitfalls (rail lifts a free section edge, deep-pocket loop fillet 16063, `loft_edges` one edge per end) in the skill and the guide topic `pitfalls`. Build and `npm test` pass; the smoke check for the sweep fallback waits for an empty document — the Plasticity window holds the Maserati session's unsaved work and undo history. Then commit, PR, merge, pull + build in `C:\Projects\PlasticityMCP`, copy the skill to `~/.claude/skills`. Fixes PR https://github.com/ozymandi/PlasticityMCP/pull/7 (branch `review-fixes-maserati`; smoke run + surfacing 207 ok, the sweep fallback reproduced) — waits for the merge; the skill copy in `~/.claude/skills` is already updated. Review of the Maserati result (2026-11-20): 53 bodies all valid, 6 groups as in the brief, no helper curves, silhouettes match the drawing; open: exhaust pipes stand up to 120 mm outboard of the body (Y 884 vs 763 — check against photos), headlamp lenses are Sheets, `examples/maserati-300s/plasticity/` holds 29 MB of autosave / backup copies and v1 / v2 are 4–7 MB each (decide before committing), the example files sit uncommitted in this copy while it is on the `review-fixes-maserati` branch. New server bug: `open_document` hangs (CDP timeout 120 s) on a path with Cyrillic / an apostrophe (`G:Інші комп’ютери…`), while the same file opens at once from an ASCII path and `save_document` to that path works. Merged by me on the Designer's word: PR #7 (`64bce5d`) and PR #8 (`24f7645`) — `set_visibility` rebuilds and redraws the scene, `open_document` refuses non-ASCII paths at once (Cyrillic hung the window), `screenshot` waits for three drawn frames (the stale frame was not reproduced, even on the 461-face body); new smoke group `display`; full smoke 420 ok. Both copies on `main` `24f7645`, `C:\Projects\PlasticityMCP` rebuilt — restart Claude / clients to load it. Still open from the Maserati run: `loft_edges` with several edges per end (needs a probe), a display-mode (X-ray) tool, `unhide_all` error (not reproduced). Maserati example committed (PR https://github.com/ozymandi/PlasticityMCP/pull/9, main `ceb7c17`): brief, final model, source drawing, comparisons, 11 fresh screenshots and SVG drawings (sheet + 7 views, about 40 MB) — autosaves `plasticity/` and v1 / v2 stay uncommitted in this copy. X-ray: the toggle is `viewport.isXRay` / `viewport.toggleXRay()` (also `editor.layers.isXray`); new tool `set_xray` (`on: true|false`, returns `{xray, changed}`; `native_status` reports `xray`) merged as PR https://github.com/ozymandi/PlasticityMCP/pull/10 (main `65d16be`, 146 tools). Found live: the toggle does not mark the document changed, but a saved `.plasticity` keeps it — `open_document` brings back the file's state, `new_document` starts in X-ray. Full smoke 423 ok. Both copies on `65d16be`, `C:\Projects\PlasticityMCP` rebuilt, the skill copy in `~/.claude/skills` synced — restart Claude / clients to load it. Probes (2026-11-20, no code yet): `loft_edges` already takes several edges per end — `CurveLoftFactory` chains connected edges itself (`profileChains`), in any order, even interleaved; square loop → one circle edge, `clamped` + `join` → Solid, loop / curve / loop sections and open two-edge chains all work, so the pitfall "one edge per end" (skill + guide `pitfalls`) is wrong. `factory.guides` works with curve ends (bowed guide followed) but fails with Sheet edges (22000, any trimGuides / trimProfiles; only a straight guide passes) → `curves_from_edges` first. `unhide_all` error reproduced: Plasticity's `UnhideAllCommand` throws an empty Error whenever a Wire is hidden and then unhides nothing (Solids alone work); `db.nodes.allHidden` lists the hidden views. Done and merged as PR https://github.com/ozymandi/PlasticityMCP/pull/11 (main `b3becd6`): pitfall replaced in the skill and guide, `loft_edges` description + `guideIds` (hint to `curves_from_edges` on 22000), `unhide_all` clears the hidden flag of everything in `db.nodes.allHidden` itself (bodies and groups, like the native command; the outliner eye is untouched). Full smoke 428 ok; both copies on `b3becd6`, C: rebuilt, skill copy synced — restart Claude to load it. Maserati exhaust fixed (PR https://github.com/ozymandi/PlasticityMCP/pull/12, main `9055100`): the body side measured with section views at Y ≈ 745 at pipe height, both pipes moved 68 mm inward (≈10 mm off the body, elbows leave the body behind the front wheel), screenshots / front-rear comparison / SVGs redone, overall width 1632 → 1564 mm. Nothing open from the Maserati run. Presentation sheet `examples/maserati-300s/drawings/maserati-presentation.png` (PR https://github.com/ozymandi/PlasticityMCP/pull/14): the original builder script stayed on the big PC, so the layout was re-measured from `bike-presentation.png` (1600 px, margins 60, title #111 / subtitle #666 / rule 2 px #ccc, labels #222 with baseline 13 px above the frame, frames 1 px #ddd around views fitted into 1480 × 1200, 109 px between frames, visible lines only at ≈ 1.6 px, footer #999) and rebuilt with Inkscape + PIL; the builder is now `examples/tools/presentation.py` (PR https://github.com/ozymandi/PlasticityMCP/pull/16) and reproduces the Maserati sheet pixel for pixel. OpenSpec catch-up (2026-11-20): change `sync-specs-after-maserati` (proposal, 6 spec deltas: edge-loft, rail-sweeping, modelling-guidance modified; viewport-display, scene-visibility, document-files new; design skipped as conditional) applied on branch `sync-specs`, 8/8 tasks — new smoke checks: a guide that is also an end is refused; a `document` group (runs last, only on the startup document) for X-ray saved in a file, new document in X-ray, ASCII open; full smoke 433 ok, npm test, validate --strict. Archived as `openspec/changes/archive/2026-11-20-sync-specs-after-maserati` (the thickness fallback became its own requirement "Sweep wall fallback": appended to "Sweep options" it broke the 500-character limit of `validate --strict`); `openspec/specs` now holds 10 capabilities, all strict-valid; merged through a PR. Maserati autosaves (`examples/maserati-300s/plasticity/`) and drafts v1 / v2 (≈ 41 MB, never committed) sent to the Recycle Bin on the Designer's word. Skill bumped to 1.3.0 (PR https://github.com/ozymandi/PlasticityMCP/pull/19, main `f8aac3b`); repo, C: and `~/.claude/skills` copies byte-identical (CRLF). The big PC is in repair: when it is back, `git pull` + `npm run build` in its clone and a claude-sync pull for the skill. te9no fork reviewed (2026-11-20): no way into 26.2.x either (its 26.2.9 note: bridge only, native unverified) — the 2026-10-24 finding stands; from its PR #3 the fallback-bounds fix in `drawing.ts` merged as PR https://github.com/ozymandi/PlasticityMCP/pull/20 (main `4d87a23`), the rest of PR #3 is already on main, PR #3 closed with a thank-you comment (points to #20 and the 26.2.x finding). Its 25.3 branch has ideas worth a later look: IGES through an OCCT converter, a document / two-client write guard, a recovery journal. IGES through OCCT declined by the Designer (2026-11-20): STEP / Parasolid cover the clients, the Python dependency is not worth it; remaining candidates: the write guard, batch creation. Backup of the pinned version on this laptop: `C:\Program Files\Plasticity\app-26.1.3` copied to `D:\Soft\Plasticity\app-26.1.3` (441 files, 573 MB, counts / sizes / exe and renderer .jsc hashes equal); use `PLASTICITY_EXE` with it if the installer removes the original.

1. Designer: close Plasticity and call `native_launch` (or `npm run smoke:native`) once to verify the cold-start path; restart the MCP client so it picks up the new tools.
2. Full command coverage: blocks 0, 0b (split of `index.ts`) and 11 (solids) are in `main` and published — 69 tools. Blocks 0, 0b, 11 and 12 are in `main` and published — 84 tools. Blocks 0, 0b, 11, 12 and 13 are in `main` and published — 105 tools. Blocks 0, 0b and 11–14 are in `main` and published — 108 tools. Blocks 0, 0b and 11–15 are in `main` and published — 111 tools. Blocks 0, 0b and 11–16 are in `main` and published — 116 tools. Blocks 0, 0b and 11–17 are in `main` and published — 131 tools. Blocks 0, 0b and 11–18 are in `main` and published — 139 tools. Full command coverage is complete and in `main`: blocks 0, 0b and 11–19, 143 tools. Checked through the MCP client after its restart on 2026-10-04: `native_connect`, `get_environment`, `list_bodies`, `set_construction_plane` (yz, back to xy), `create_outline` (flat on the active YZ plane, and with `planeNormal` [0, 1, 0]) and `undo` all work; the document was left as it was (one default cube, plane XY). The coverage and the limits are documented in `docs/coverage.md` and both READMEs. The server is also registered in the Designer's LM Studio (`mcp/plasticity`, seen in its list; not yet tried with a local model — the tool list is about 24 thousand tokens, so the model needs a context of 32 thousand or more). Tests on real parts have started with a Nikon F2 from a drawing: stages 1–3 (body, finder, mirror box and mount) are built — see "Tests on real parts". The Designer's two modelling rules (no bare edges; research and a brief before building) are in the skill `plasticity-mcp`, and the edges of stages 1–3 are treated. Stages 4–6 (top controls, front details, bottom) are built on his "go": 22 valid Solids in five groups. **Now (2026-10-05, night):** the second pass on the Nikon by the photos is done (low shutter dial, peaked finder, crank, lever tip, strap rings, memo slot, cover groove, serial number, materials) — see "second pass by the photos"; server work of the day is in `main` (`7c3d8f6`). The pass is in `main` (`8d6bc76`). The one wrong `set_view` direction was the Designer moving the viewport by hand; `set_view` now fails in that case instead of returning another direction (the MCP client has to be restarted to pick it up; in `main` as `7f0b516`). A compact catalog (`--catalog=compact`, 25 tools, about 5 thousand tokens) is built, verified and written into the Designer's LM Studio config — see "Compact catalog"; in `main` as `220ec6e`. **The Designer (2026-10-05, night): this state is taken as the release for now** — 144 tools, compact catalog, modelling rules served by the server, tried with local models in LM Studio (Gemma, Qwen, Nemotron) and with a model in OpenCode. On his word the annotated tag `v0.1.0` was put on `6ce1bca` and pushed; the version in `package.json` was already 0.1.0. Plasticity is now started outside the server's process tree, so LM Studio no longer closes it (`dc07906`). The modelling rules are served by the server (`modelling_guide`, 144 / 26 tools) — built and verified, in `main`. Next: the Designer restarts LM Studio and tries Gemma on the compact catalog. Open: numbers on the shutter speed dial; Gemma in LM Studio not tried. **Before that (2026-10-05, evening):** an EL-Nikkor 50 mm f/2.8 is built beside the camera from Nikon's own drawing, including the aperture scale wrapped onto the cylinder through unwrap / deform; the compact result format is built and verified. Not committed: the output changes (`src/tools/output.ts`, `shared.ts`, `scene.ts`, `profiles.ts`, `solids.ts`), README, skill copy, `task.md`. Next: the Designer restarts the MCP client for the new format; open idea — a way to frame chosen bodies in `set_view`. **Before that:** the fine detail of the Nikon is built (knurling, screws, threads, "MADE IN JAPAN"); the mirror box is a separate part again; the filter, docs and skill are in `main` (`735d565`). Open: the dial numbers through unwrap / deform (not attempted); not committed: `task.md` and the skill copy with the knurling and thread notes. **Earlier (2026-10-05):** the Designer pointed at the knobs: real ones have small ribs (knurling), to be made with booleans or through unwrap; and the smallest details — knurling, decals, the Nikon inscription, screws — are the last step of detailing. Written into the skill as step 4 "Fine detail — the very last". A brief for the fine detail of the Nikon (knurling on the shutter speed dial, the advance hub, the shutter collar and the rewind knob; screws on the mount ring and the bottom; "MADE IN JAPAN"; numbers on the dial through unwrap / deform) waits for his go-ahead, together with the decision on the main junction and on committing. **Before that (2026-10-05):** the merge pass on the Nikon is done except the main junction (mirror box sides ↔ body front), which the kernel refuses because the mirror box runs past the shell — the Designer decides how to split the body (see "merge pass"). Not committed: the filter (`src/native/solids.ts`, `types.ts`, `src/tools/solids.ts`), README / coverage lines about it, the updated skill copy, `task.md`; the skill itself is in `main` (`5be5b34`). Earlier state of this item: the filter in `get_body_topology` is built and verified; the Designer restarts the MCP client, then the merge pass on the Nikon follows with his answers: merge what is one piece in reality (Mirror box into Body shell, tripod boss into Bottom cover), keep what is a separate part (covers, strap lugs, sync terminal, mount ring, Finder, moving parts), chamfer the junctions, rebuild Self-timer and Finder for clean junctions. History of the request — the Designer (2026-10-04): go through the finished model, union the parts that should be one piece and chamfer the edges where they meet. A brief was given with three questions: (1) whether the covers, the shell and the mirror box become one Body (the seams disappear), (2) whether the strap lugs, the sync terminal and the tripod boss join it, (3) how to pick the junction edges — they exist only after the union, on bodies whose topology is too big to read: either a filter in `get_body_topology` (server change, ~1.5 h, client restart) or a temporary read-only helper script. Self-timer and Finder have to be rebuilt for clean junctions. Nothing is changed in the model yet. The Designer then had the order of work written into the skill: first blocking, then refining, the merge pass (union + chamfer on the junctions) as the last step — the three questions are still open. Before that: the Designer looks at the result; open are the wall-to-roof edge of the Finder (needs the Finder rebuilt in the right order, about 20 min) and stage 7 (final check against the drawing).

**Night of 2026-11-21 (Designer asleep, finished autonomously):**
- 2D sections v3 rendered (Owners + wheel fix) → `promo/assets/video/surfacing-2d/v3/`, frame counts 108/192/144/108/120/96/96 checked with ffprobe; all seven AE footage items relinked with `footage.replace`.
- Zebra clips: `promo/renders/surfacing/zebra/{maserati,cube}_{tunnel,tunnelwire}/frame_0001-0096.png`. The first tunnelwire pass (lines at 0.75 grey) read as a white blob; re-rendered with lines at 0.22 so the zebra shows through the mesh. In AE ("Surfacing video", folder "Zebra"): tunnel from the slot start, tunnelwire above it with Opacity `linear(time, mid−0.25, mid+0.25, 0, 100)` — Maserati slot 12.5–16.5, boat 41–45; the text placeholders are gone.
- Check sheet of the whole cut: `promo/ae/check/night_sheet.png` (18 frames). Project saved.
- Open for the Designer: YouTube title (three options offered, my pick: "PlasticityMCP surfacing skill update — an LLM models free-form surfaces in Plasticity (Maserati 300S, CUBE boat)"); 6.3 music / SFX mix in Audition to −16 LUFS; 6.4 review render; 7.1 approval. Colab copies in `Мій диск/promo-render/` can go once the frames are approved.

**Sound (2026-11-21, plan approved "так"):** Audition session `promo/audio/surfacing-mix.sesx` (48 kHz; media converted into `surfacing-mix_media/`), tracks Music (A-darktech-reveal-106s 0–81 s, fade in 0.5 s, out 2.5 s) and SFX (−8 dB, 42 clips from `promo/assets/audio/sfx/`: 10 key presses on the typed prompt 0.43–1.74, "connected" tick 2.6, whoosh into each 2D section and into the first 3D shot of each object, a click per tool-log row (Maserati 11 rows from 5.1 every 0.45 s, CUBE 6 rows from 35.6 every 0.42 s), chime on the drawing flash 10.9 / 39.7 and the outro logo 77.2, impact-bass into each zebra slot 12.5 / 41 and on the "145" count 73.15; nothing over the 3D fly-throughs). Mixdown `surfacing-mix-raw.wav` (−17 LUFS) → `audio.normalize` → `promo/audio/surfacing-mix.wav`: −16.0 LUFS integrated, −1.3 dBTP true peak, LRA 6, 81.0 s (linear +1 dB, limiter 0.7 dB). Impacts sit ~6 LU over the bar before them (11.8 s: −20.7 → 12.5 s: −14.4 LUFS short window). Placed in AE: "Surfacing cut" audio layer renamed "Mix · music A + SFX", source = `surfacing-mix.wav` (folder Audio), level 0 dB, fade expression removed. Gotcha: the layer still carried the Spectrum keys 41.5 s 0 dB → 44 s −48 dB under the old expression — with the expression gone they would have muted the second half; both keys removed, level checked 0 dB at 1 / 43 / 60 / 80 s. Project saved. Next: 6.4 review render (aerender → ffmpeg mux, as for the Spectrum cut), then the Designer's approval (7.1).
- Font gotcha (2026-11-21, Designer saw serif HUD text): Owners is an Adobe Fonts family, served only while Creative Cloud runs. After the restart AE was opened before Creative Cloud had started (CC 12:04), so AE substituted Owners-Regular / Owners-Medium with a serif (`font.list_missing` lists both). The 2D clips are fine — Chrome rendered them in Owners (glyphs match the font file). Fix: start Creative Cloud first, wait for fonts to sync, then open AE; AE does not rescan fonts while running. Same rule before any final render.

**Review render (2026-11-21, 6.4 done):** aerender `-comp "Surfacing cut" -RStemplate "Best Settings" -OMtemplate "TIFF Sequence with Alpha" -s 0 -e 1943 -mfr ON 90` → `promo/renders/surfacing/review/cut_00000-01943.tif` (1944 frames, 17 min 46 s, AE restarted after Creative Cloud so Owners was live, `font.list_missing` empty). ffmpeg mux with `promo/audio/surfacing-mix.wav` → `promo/videos/surfacing/surfacing-review.mp4` (H.264 crf 16 slow, AAC 192 k, 810 MB — the grain costs bitrate) and the delivery copy `surfacing-review-15mbps.mp4` (154 MB). ffprobe: 1920×1080, 24/1, 1944 frames, 81.000 s; EBU R128 on the file: −16.1 LUFS, LRA 5.9, peak −1.3 dBFS. Frame sheet of all sections checked (fonts, zebra, 2D, outro). Gotcha: `ls` / `wc` over the ~2 000 TIFFs on the Drive-streamed G: hung for minutes — read aerender.log instead. The TIFF folder (~12 GB) can go once the cut is approved. **Approved by the Designer 2026-11-21 ("Апрув").** The review render is the final: renamed to `promo/videos/surfacing/surfacing-final.mp4` (master, 810 MB) and `surfacing-final-15mbps.mp4` (delivery, 154 MB). Camera motion and frame ranges are locked. OpenSpec 7.1, 8.5 (n/a), 8.6 checked. YouTube title + description with chapters in `promo/youtube-surfacing.md` (title 98 chars) — approved by the Designer 2026-11-21; the Designer uploads it, the "Previous video" line still needs the first video's link; optional cleanup after the Designer's OK — `promo/renders/surfacing/review/` TIFFs (~12 GB) and the Colab copy `Мій диск/promo-render/`. Not committed (renders/videos are gitignored; the new tools and the change folder are untracked).
- YouTube thumbnail (Designer picked frame 5 = `maserati_fly1/frame_0040.png`): clean version from `promo/tools/make_thumb_surfacing.py` → `promo/assets/img/youtube-thumb-surfacing.png` (1280×720; "PlasticityMCP" + "FREE-FORM SURFACING" in Adhesive Nr. Eight over a bottom gradient, pill "145 MCP TOOLS · PLASTICITY" in Owners-Medium from the Adobe Fonts cache). On the Designer's request the cut's post stack was applied in AE: comp "Thumbnail composite" (the PNG) → "Thumbnail cut" 1280×720 (duplicate of "Surfacing cut": CA red 100.3 % / blue 99.7 % / green, Shift Channels, plus a new 1280×720 adjustment layer with Vignette 1.2 / 70 and Grain 6 % mono — the 1920 one would have put the vignette off-frame). Output `youtube-thumb-surfacing-post.png` (1.85 MB) and `youtube-thumb-surfacing-post.jpg` (q92, 0.29 MB, for upload).
- Thumbnail rendered from AE proper: aerender `-comp "Thumbnail cut" -RStemplate "Best Settings" -s 0 -e 0` → `promo/renders/surfacing/thumb/thumb_00000.tif` → `promo/assets/img/youtube-thumb-surfacing-ae.png` (1.44 MB) / `.jpg` (q92, 0.29 MB, for upload); pixel-identical to the earlier frame capture. Upload to YouTube is the Designer's step: a scripted attach failed (YouTube's CSP blocks fetching the file into the page), and the draft's upload dialog closed during that attempt; the draft itself (title, description) is intact in Studio → Content, status Draft.
- **Published 2026-11-21 by the Designer:** YouTube (public, video id lPXfhR7Ib30 — https://youtu.be/lPXfhR7Ib30; title / description with 5 chapters / 32 tags / Science & Technology / English / AE thumbnail as in `promo/youtube-surfacing.md`) and a short update-only LinkedIn post (text in the same file; the repo has no LICENSE, so the copy says "public on GitHub", not "open source"). Promo surfacing change is complete apart from optional cleanup (review TIFFs ~12 GB, Colab copy in `Мій диск/promo-render/`) and committing the new tools / OpenSpec change — both on the Designer's word.
- Cleanup 2026-11-21 (Designer's word): deleted `promo/renders/surfacing/review/` (1944 review TIFFs, ~12 GB — the final mp4s stay), the Colab copy `Мій диск/promo-render/` (cube_packed.blend, render_shots.py, Colab orbit frames — the laptop copies in `final/` stay; Drive keeps deleted files in its trash for 30 days), the After Effects 27 disk cache (`%TEMP%/Adobe/After Effects/27.0/Disk Cache - HomeLaptop.noindex`, 19 GB) and the Adobe media caches (`%APPDATA%/Adobe/Common/Media Cache Files`, `Media Cache`, `Peak Files`, Audition temp) with AE and Audition closed. C: free 63 → 82 GB. Note: `.gitignore` has no rule for `promo/renders/` / `promo/videos/` — they stay untracked by hand.
- Contra feed post published by the Designer 2026-11-21: https://contra.com/community/NT1qgZi1-plasticity-mcp-adds-llm-driven-free-form-surface-modeling (text 3a from `promo/contra-portfolio.md`, YouTube embed with the AE thumbnail, tags Plasticity / mcp / 3D Modeling; checked in the built-in browser). Still to do by hand: the update block 3b at the end of the existing project https://contra.com/p/OvP7Z27g-plasticity-mcp-is-an-mcp-server (and 144 → 145 tools there).

**First promo rebuilt in AE (2026-11-21, Designer: "переробити 1 відео в ає відповідно до другого", 144 kept, old bed kept):**
- 2D sources `promo/src/16x9/*.html`: JetBrains Mono → Owners (titles stay Adhesive Nr. Eight); the HTML grain layer `px` removed from `src/16x9/index.html`; root `data-fps="30"` added (split_sections needs it). HyperFrames render without the `<audio>` tags (the audio mix failed in the renderer, ffmpeg exit 69; sound is mixed in Audition now) → `videos/plasticity-mcp-16x9/renders/plasticity-mcp-16x9-owners.mp4`, split into `promo/assets/video/plasticity-mcp-16x9/s1-open … s8-outro.mp4` (135/480/360/549/225/180/120 frames at 30 fps). Note: the built `videos/plasticity-mcp-16x9/index.html` had its audio lines stripped by hand; `build.py 16x9` puts them back.
- Sound: Audition session `promo/audio/plasticity-mcp-16x9-mix.sesx` from the old `bed-16x9.mp3` (−5.2 dB, as data-volume 0.55) + the 57 SFX with their original times and volumes → `plasticity-mcp-16x9-mix.wav`: −16.2 LUFS, −1.3 dBTP, LRA 13 (limiter took up to 4.2 dB off the impacts).
- AE `promo/ae/plasticity-mcp-cut.aep` (Save As of surfacing-cut.aep, surfacing comps removed): "PMCP video" (7 sections back to back, 68.3 s, 30 fps) → "PMCP composite" (bottom HUD only: BL object label by section, BR "144 TOOLS", timecode at 30 fps; BL hidden 32.5–58.3 over the gallery caption pill and the white sheets, BR / timecode hidden 50.8–58.3 over the white sheets) → "PMCP cut" (CA ×3, vignette, grain 6 %, the mix at 0 dB).
- Render: aerender TIFF 2049 frames (17 min 30 s) → `promo/videos/plasticity-mcp-ae/plasticity-mcp-ae.mp4` (crf 16, 776 MB) and `plasticity-mcp-ae-15mbps.mp4` (124 MB): 30/1, 2049 frames, 68.300 s, −16.2 LUFS, sample peak −0.9 dBFS after AAC. TIFFs in `promo/renders/pmcp-cut/` can go after review.
- **Approved by the Designer 2026-11-21 ("Апрув").** Deliverables: `promo/videos/plasticity-mcp-ae/plasticity-mcp-ae.mp4` (master) and `plasticity-mcp-ae-15mbps.mp4`. Open: delete the TIFFs in `promo/renders/pmcp-cut/` (on the Designer's word); commit `src/16x9` (Owners, no px, fps) + `plasticity-mcp-cut.aep` + `.sesx`; whether to replace the first video on YouTube / Contra.
- Contra project https://contra.com/p/OvP7Z27g-plasticity-mcp-is-an-mcp-server updated and published by the Designer 2026-11-21: text Part 1 / Part 2, 145 tools, surfacing line, native channel on 26.1.3; the AE-rebuilt first video (68 s); 10 images from `promo/assets/img/contra/` with captions (set as caption + alt text); the surfacing video as a YouTube embed. Gotcha: an uploaded 154 MB / 81 s mp4 played only 2.5 s on the page, twice — Contra transcodes on the first request and its CDN cached the in-progress fragmented MP4 (`max-age=31536000, immutable`), the fresh transform (`?t=…`) was a full 81 s file; the 124 MB / 68 s first video was not affected. Use a YouTube embed (or a smaller file, untested: `surfacing-final-9mbps.mp4`, 92 MB) for long videos on Contra.
- **Skill, 2026-12-13: thirteen rules learned on a mountain bike built in SecondSurface**, chosen with the Designer from that run's thirty ("Так, внось"). Nine as method (an outline made in 2D as one closed spline; a toothed ring as one outline; sector cutters for a thin shell; a part that comes twice; a mechanism's own frame and a chain's path; a seat checked against the later part at once; the material's crude places; reading a drawing sheet; the bodies compared with the list before showing) and four as precautions from another kernel, not tried here (no cut across a rounded rim; no level or tangent faces; a junction inside one face; the landing part twice as wide). In `skills/plasticity-mcp/SKILL.md` only; `guide.ts` is left as it is (its short rules stay under 3000 characters). The installed copy on the laptop (`~/.claude/skills/plasticity-mcp/`) was older than the repository - without the clamp's six rules - and is now the repository's file. Not committed.
