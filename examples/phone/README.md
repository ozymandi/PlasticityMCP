# Cordless phone with a charging stand

Built in Plasticity 26.1.3 through the MCP server on 2026-12-22/23, from one photograph of a red
Motorola cordless phone. The sides the photograph does not show were first drawn as views in
Google Flow; those views are a guess at the form, not a source of sizes. The handset and the stand
are separate parts. 77 solid bodies in three groups: Handset (7), Handset print (65), Stand (5).
The handset is 170 mm long, the stand 82 x 80 x 74 mm.

Files: `phone.plasticity`, `phone.step`, `view-*.png` (six axis views and four isometrics),
`detail-*.png` (keypad, head, earpiece, rear speaker, empty stand), `drawings/` (hidden-line SVG
drawings `phone-{front,back,left,right,top,bottom,isometric,sheet}.svg` from `export_drawing`,
1 unit = 1 mm, and `phone-presentation.png`, all eight in one column), `phone-360.mp4` (one full
turn, a loop of 8 s, 1080 x 1920, rendered in Blender 5.3 Cycles from `export_mesh` files; the
contents of the display are a texture there, not part of the model).

## Dimensions and where they come from

No drawing or specification was used. The camera of the photograph was found from the outlines of
the two black windows (median error 2 px, about 0.5 mm), and the outlines of the parts were fitted
to it. The silhouettes of the model and the photograph overlap by 94 %.

| Item | Value | Source |
|------|-------|--------|
| Handset length | 170 mm | estimate; sets the scale of everything else |
| Handset width, head and grip / waist | 51 / 43 mm | fitted to the photo |
| Handset thickness, head / waist / grip | 20 / 28 / 17 mm | fitted to the photo |
| Bend between head and grip | 16.3 degrees | fitted to the photo |
| Head window, keypad window | 44 x 66 mm, 45 x 68 mm | outlines agree with the photo |
| Stand, width x depth x height | 82 x 80 x 74 mm | fitted to the photo |
| Grip from the vertical, seated | 20.4 degrees | fitted to the photo |
| Stand wall, liner | 3.2 mm, 1.6 mm | design choice |
| Earpiece slot | 14.4 x 2 mm | from a generated view |
| Rear of the handset, speaker holes, cable socket, charging contacts | | not in the photo; from the generated views |

## Details

- Digits, letters and signs are bodies of their own, 0.12 mm deep, seated in pockets of the glass,
  so that each can have its own material.
- The strokes of Plasticity's built-in font lap over one another: `list_regions` cuts a letter
  such as `4` or `R` into pieces that all report no holes. The inner openings have to be picked
  out by hand, or they are filled when the letter is extruded.
- Call and hang-up signs are level with each other and with the middle of the navigation pad.
- Earpiece slot with a perforated mesh behind it, a microphone hole, raised dots beside the 5.

## Known limits

- The handset sits 1.5-2 mm further back in the stand than in the photo.
- The notch between the two windows is shorter and steeper than in the photo.
- The digits are Inter, a little thinner than the original lettering.
- The logo and the contents of the display are not modelled.
