# Trial: edges by meaning, trial runs, checks, framing a place

Plasticity 26.1.3, Windows, 2026-12-22, for the OpenSpec change `smarter-edges-and-replies`. Everything ran in an empty Untitled document on bodies made for the trial.

## 1. The sign of convexity

`edge.EvalFaceNormal(t)` gives `faceNormal1` and `faceNormal2`; `edge.GetPointAndTangent(t)` the tangent. The sign of `(n1 x n2) . tangent`, read at 0.15, 0.5 and 0.85 of the edge:

| Body | Expected | Computed |
|---|---|---|
| Box with a rectangular pocket | 16 convex, 8 concave | 16 positive, 8 negative |
| Plate with a through hole | 14 convex | 14 positive |
| Plate with a round boss | 13 convex, 1 concave | 13 positive, 1 negative |
| The same, one edge filleted | 2 smooth seams | 2 zero, angle 0 |
| Box without its top (Sheet) | 4 open, 8 convex | 4 laminar, 8 positive |
| The box with a pocket, out to STEP and back | 16 convex, 8 concave | 16 positive, 8 negative |

No disagreement, and all three places agreed on every edge. **Positive is convex.** An open edge still returns two normals, so it is told by `IsLaminar()`. After STEP straight edges come back as `curve`, not `line`: `kinds` is no reliable filter on imported bodies, convexity is.

Reading 24 edges took 6 to 13 ms.

## 2. A trial run without a commit

- **`calculate()` alone is not safe.** It changes the body of the document in place, outside the history: after a "trial" union the plate had the bounds of the result, with the undo depth unchanged. A fillet hides this, since it leaves the bounds as they were.
- **`update()` followed by `cancel()` is safe.** This is Plasticity's own preview: it sets a mark in the kernel and `cancel()` goes back to it. Bodies, versions, faces, edges, validity, undo and redo depth, selection and the elements of the page were the same before and after nine runs, passed and refused; redo and a real fillet worked afterwards.
- The result is in `factory.state.state`: `tag` is `updated`, with the preview in `cache.geometries`, or `failed`, with the kernel's `error`. The preview can be checked (`Check()`), measured and counted.
- **No red toast** after a refused trial; the same refusal through the command shows one (two screenshots compared).
- A run takes 4 to 20 ms on small bodies.
- The command itself, when refused, clears the selection. That was so before this change; for `boolean`, `fillet` and `chamfer` the selection is now given back through its memento.

## 3. A shift of the tools

`BooleanFactory` has a `move` of its own for its tools. It has to be changed in place (`factory.move.set(...)`): a new vector assigned to it is ignored. With 1 mm down the top of the result came 1 mm lower and the bodies of the document stayed where they were.

Booleans that Plasticity refuses by a hair exist. Of 144 (cylinder, sphere, blocks with round and with G2 corners, each against its own copy, moved 7 mm up and then moved, scaled or turned by a trifle) six were refused or came out invalid, all on the rounded blocks; each passes with some shift of 0.002 to 0.01 mm:

| Pair | Operation | What came |
|---|---|---|
| G2 block, copy moved 0.001 mm | difference | 21653 |
| G2 block, copy turned 0.01 degree | difference | passed, invalid (13816) |
| Round block, copy turned 0.01 degree | union, difference, intersection | 21653 |
| Round block, copy turned 0.1 degree | difference | passed, one piece invalid (13816) |

Twenty tangent, touching and nearly equal pairs of boxes and cylinders all passed.

## 4. What the check costs

`Check()`, five runs each: 0.4 ms at 10 faces, 3 ms at 106, 10 ms at 306. Not worth an option to turn it off.

## 5. Oversized fillets and invalid results

- On a plate of 60 x 40 x 4 mm the four top edges take a fillet of 5 and of 25 mm: valid, bounds unchanged, six faces - the four side faces are gone. Fewer faces than before is therefore too weak a sign; the warning compares with one new face for every edge treated.
- An invalid blend could not be made: 360 combinations on polygon prisms and 105 on wedges with a narrow end gave none. The pitfalls in the skill (13808, a chamfer round a long polygon rim) come from real models and stay. The live test of `invalid` uses the difference of the table above.

## 6. Framing a place

Target at the point, `zoom` so that the shorter side is twice `half`: measured 20.000 mm for `half` 10, from the front, from the top, isometrically and from a free direction, 50 m away from the origin too. The near side of a 200 x 150 mm plate is drawn whole at that zoom. The camera is orthographic.

Once in the live tests `set_view` reported that the camera had not reached the direction; the 24 turns repeated right after it, and the later runs of the group, all did. That message is older than this change and says to retry.

## 7. One part, two ways

A bracket: a block of 80 x 50 x 12 mm with a pocket, a round boss united to it, a chamfer of 1.5 mm round the foot of the boss, every other outer edge longer than 5 mm rounded by 1 mm. Built through the tools' own handlers; arguments and replies counted together.

| | Calls | Characters |
|---|---|---|
| Edges chosen in the call (`edges`) | 7 | 2 316 |
| Edges read from listings, then `edgeIds` | 9 | 12 781 |

The same body both ways: 39 faces, valid, no warnings. The junction, framed with `at` and `half: 9`:

![The chamfered foot of the boss](edges-and-replies-junction.png)
