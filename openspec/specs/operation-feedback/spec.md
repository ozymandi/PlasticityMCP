# operation-feedback Specification

## Purpose
Makes the reply of a modelling operation tell the client what it needs next: that a result is doubtful although the operation passed, or what would pass when it was refused.

## Requirements

### Requirement: Changed bodies are checked
After a `boolean`, `fillet` or `chamfer` that passed, the server SHALL run the kernel's check on every Solid and Sheet it created or changed, and SHALL add a warning with the fault codes for each body that is not valid.

#### Scenario: Fillet that spoils the body
- **WHEN** a fillet passes in Plasticity and leaves a body that `check_bodies` calls invalid
- **THEN** the reply carries a warning that names the body and its fault codes

#### Scenario: Check cannot be run
- **WHEN** the operation passed and the check itself fails
- **THEN** the reply reports the operation as done and warns that the body was not checked

### Requirement: Clean results stay as they were
A reply SHALL carry `warnings` only when there is at least one.

#### Scenario: Ordinary fillet
- **WHEN** one edge of a 40 mm box is filleted with radius 2
- **THEN** the reply has no `warnings` field

### Requirement: Boolean without the effect asked for
After a `boolean` the server SHALL warn when no target changed, when a tool that was to be consumed is still in the document, and when a target came apart into several bodies.

#### Scenario: One tool does not touch
- **WHEN** a union is made with two tools, one of which floats beside the target
- **THEN** the reply warns that the floating tool is still in the document and names it

#### Scenario: No tool touches
- **WHEN** a boolean is made with a tool that floats beside the target, which Plasticity refuses as having no effect
- **THEN** the error names the tool after `Next:` and says that nothing was changed

#### Scenario: Cut right through
- **WHEN** a difference splits a bar into two pieces
- **THEN** the reply warns that the target is now two bodies and names both

### Requirement: Fillet that changed more than the edges
After a `fillet` or `chamfer` of edges the server SHALL warn when the body has fewer faces than it had plus one for each edge treated, since neighbours were then swallowed, and when a treatment of convex edges alone made its bounds larger. The second SHALL NOT be said of a body whose bounds are approximate.

#### Scenario: Swallowed faces
- **WHEN** the four top edges of a plate 4 mm thick are filleted with radius 25, which Plasticity accepts, and the body still has six faces
- **THEN** the reply warns that faces were lost and gives the counts before, after and expected

#### Scenario: Approximate bounds
- **WHEN** a `g2` fillet leaves a body with approximate bounds larger than before
- **THEN** the reply gives no warning about its size

### Requirement: A refused fillet or chamfer names what passes
When the kernel refuses a `fillet` or `chamfer` of edges, the error SHALL keep Plasticity's own words and SHALL add a line beginning `Next:` with a smaller size that passes without a warning, or, when none was found, with the edges that stop the call.

#### Scenario: Radius too large
- **WHEN** a radius is refused on the rim of a thin plate and a smaller one passes the kernel and its check
- **THEN** the error names that smaller radius after `Next:`

#### Scenario: One edge in the way
- **WHEN** no smaller size passes for all the edges and one edge is refused by itself
- **THEN** the error names that edge after `Next:`

### Requirement: A refused boolean names a small shift
When the kernel refuses a `boolean`, the error SHALL name, where one is found, a shift of the tools of at most 0.01 mm along one axis with which it passes, and SHALL say that nothing was moved.

#### Scenario: Refused by a hair
- **WHEN** a union is refused and passes with the tools 0.005 mm lower
- **THEN** the error names the shift `[0, 0, -0.005]` and says that nothing was moved

#### Scenario: No shift passes
- **WHEN** no shift tried passes
- **THEN** the error says that no small shift helps

### Requirement: A refusal leaves no trace
The search after a refusal SHALL leave the bodies, the undo and redo history and the selection as they were before the call, and SHALL show no message of its own in the window.

#### Scenario: State after a refused fillet
- **WHEN** a fillet is refused and a passing radius is named
- **THEN** the bodies, their versions, the undo depth, the redo depth and the selection equal those before the call

### Requirement: The search is limited
The search after a refusal SHALL end within 10 seconds, apart from a candidate already running, and SHALL say when it was cut short. It SHALL NOT run for wrong arguments, unknown bodies or stale ids.

#### Scenario: Heavy body
- **WHEN** the time ends before a passing size is found
- **THEN** the error says that the search was cut short and names what it had learned

#### Scenario: Stale edge id
- **WHEN** a fillet is called with an edge id from before the last change
- **THEN** it is refused at once, without a search
