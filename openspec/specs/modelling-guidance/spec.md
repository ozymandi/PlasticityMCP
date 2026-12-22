# modelling-guidance Specification

## Purpose

Teach a model, through the skill and through `modelling_guide`, how to choose among all the tools and how to build free-form objects with patches, tangents and combined techniques.

## Requirements

### Requirement: Intent to tool map
The skill and `modelling_guide` SHALL contain a map from modelling intent to tool that covers every command of Plasticity's modelling menu, including Curve Array, Join / Unjoin, Hollow, Thicken, Pipe, Patch, Offset Curve, Raise Degree, Rebuild, Project, Imprint, Complete Edge, Draft Face and Match Face.

#### Scenario: Every named tool exists
- **WHEN** the catalog test reads the guide text and its topics
- **THEN** every tool name it mentions is a tool of the server

### Requirement: Free-form surfacing method
The rules SHALL describe building a free-form body from a curve network. They SHALL cover control-polygon splines for tangency, patches with continuity, loft between edges with clamped tangency, sweeps with rails and joining Sheets into a Solid, and say when a loft through sections is still the right choice.

#### Scenario: Topic served to a local model
- **WHEN** `modelling_guide` is called with `topic: "surfacing"`
- **THEN** the answer contains the method and the tool names it uses, and the base guide text names this topic

### Requirement: Combined techniques
The rules SHALL give recipes that combine techniques, each proven on a test object. The recipes SHALL include: revolve plus join for a tangent nose; union then a G2 root blend for fins and wings; three-view intersection for a quick body; removing loft end caps and patching them with continuity.

#### Scenario: Recipe order for blended junctions
- **WHEN** the rules describe a fin or wing junction
- **THEN** they put the union first, the root blend second and the outer edges last

### Requirement: Seam and size checks
The rules SHALL say to check seams with `measure_continuity`, to pick sharp edges by their measured angle before filleting, and to check the size of free-form bodies with a boolean or a section instead of bounds.

#### Scenario: Picking edges to round
- **WHEN** a body has both sharp and already tangent edges
- **THEN** the rules direct filleting only the edges measured G0 above a few degrees

### Requirement: Licence boundary
The rules SHALL NOT recommend Studio-only surfacing commands; they SHALL state that the server targets the Indie licence.

#### Scenario: N-sided opening
- **WHEN** an opening has three or five sides
- **THEN** the rules recommend `patch` with continuity, not an xNURBS command

### Requirement: Pitfalls topic
`modelling_guide` SHALL offer a `pitfalls` topic with the field-tested traps of the server and of Plasticity (silent no-ops, batch failures, parameter names, id lists, rail sweeps, deep-pocket fillets, multi-edge loft ends), and the base guide text SHALL name the topic. It carries the same traps as the skill's "Pitfalls" section, without the skill-only placement rules, so models without the skill get them on demand.

#### Scenario: Topic served
- **WHEN** `modelling_guide` is called with `topic: "pitfalls"`
- **THEN** the answer is its own text, longer than 300 characters, and the base guide names `"pitfalls"`

#### Scenario: Only real tool names
- **WHEN** the catalog test reads the pitfalls text
- **THEN** every tool name it mentions is a tool of the server

### Requirement: Edges by meaning in the rules
The skill and `modelling_guide` SHALL teach choosing edges by convexity, length, place and run before reading a listing, and SHALL keep a full listing as the last resort.

#### Scenario: Rounding a finished body
- **WHEN** the `edges` topic is read
- **THEN** it shows the choice of all convex edges and of a whole rim from one point, and names the case where ids are still needed

### Requirement: Warnings and refusals in the rules
The skill and `modelling_guide` SHALL say that a reply with `warnings` is looked at before the next step, that the value after `Next:` passes the kernel but is still to be judged against the design, and that `check_bodies` is still called after operations that do not check by themselves.

#### Scenario: After a refused fillet
- **WHEN** the rules describe a refused fillet
- **THEN** they direct reading the `Next:` line before trying other sizes by hand

### Requirement: Looking at a place close
The skill and `modelling_guide` SHALL direct looking at junctions and seams with `set_view` framed by `at` and `half`, and not only at whole bodies.

#### Scenario: Checking a junction
- **WHEN** the rules on checking a union are read
- **THEN** they name `at` and `half`
