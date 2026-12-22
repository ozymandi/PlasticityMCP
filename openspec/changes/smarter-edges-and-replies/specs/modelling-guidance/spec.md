# Spec Delta

## ADDED Requirements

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
