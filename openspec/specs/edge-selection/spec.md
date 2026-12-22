# edge-selection Specification

## Purpose
Lets a client choose the edges of a body by what they are - convex or concave, long enough, at a place, along a tangent run - instead of reading long listings and copying ids.

## Requirements

### Requirement: Convexity of an edge
`get_body_topology` SHALL report for every edge of a Solid or Sheet it lists a `convexity`: `convex`, `concave`, `smooth` (its faces meet tangentially), `mixed` (it changes along the edge) or `open` (it has one face).

#### Scenario: Box with a pocket
- **WHEN** the edges of a box with a rectangular pocket cut into its top are listed
- **THEN** the outer edges and the pocket's rim are `convex`, and the edges of the pocket's floor and its upright corners are `concave`

#### Scenario: Rounded edge
- **WHEN** one edge of a box is filleted and the edges are listed
- **THEN** the two long seams of the fillet are `smooth`

#### Scenario: Open Sheet
- **WHEN** the edges of a Sheet with an opening are listed
- **THEN** the edges of the opening are `open`

### Requirement: Edge filters in the listing
`get_body_topology` SHALL accept `convexity` (one or several of its values) and `minLength` in millimetres, beside `box` and `kinds`, and SHALL list only the edges that meet all the conditions given.

#### Scenario: Long outer edges only
- **WHEN** a body is listed with `convexity: ["convex"]` and `minLength: 5`
- **THEN** every listed edge is convex and at least 5 mm long, and `matched` gives their number

#### Scenario: No new filter
- **WHEN** a body is listed with the arguments known before this change
- **THEN** the same faces and edges are listed with the same fields as before, and `convexity` is the only addition

### Requirement: Edge at a point
`get_body_topology` SHALL accept `near`, a point in millimetres, and SHALL list the edges the point lies on within 0.01 mm. It SHALL NOT take the nearest edge in place of one the point does not lie on.

#### Scenario: Point on a rim
- **WHEN** `near` is a point on the circular rim of a hole
- **THEN** that rim is the only edge listed

#### Scenario: Point beside an edge
- **WHEN** `near` is 1 mm away from every edge
- **THEN** no edge is listed

### Requirement: Tangent run
With `run: true` a choice of edges SHALL be widened by the edges of the same body that continue each chosen edge tangentially, end to end, up to a corner or to a place where more than one edge continues.

#### Scenario: Rim of a rounded plate
- **WHEN** a plate with rounded upright corners is listed with `near` on one straight edge of its top and `run: true`
- **THEN** the whole top loop of lines and arcs is listed

#### Scenario: Stops at a corner
- **WHEN** the same is asked on a plain box
- **THEN** only the one edge is listed

### Requirement: Choice of edges in fillet and chamfer
`fillet` and `chamfer` SHALL accept `edges`, a choice made of `convexity`, `minLength`, `kinds`, `box`, `near` and `run` with at least one of them given, in place of `edgeIds` or `vertexIds`, and SHALL name the edges taken in the reply.

#### Scenario: All outer edges without a listing
- **WHEN** a box is filleted with `edges: { convexity: ["convex"] }`
- **THEN** all twelve edges are rounded in one undo step and the reply names twelve edges

#### Scenario: Two ways at once
- **WHEN** both `edges` and `edgeIds` are passed
- **THEN** the call is refused and nothing changes

#### Scenario: Curve
- **WHEN** `edges` is passed for a curve
- **THEN** the call is refused and says that corners of a curve are chosen with `vertexIds`

### Requirement: Smooth edges left out of an operation
`fillet` and `chamfer` SHALL leave smooth edges out of what `edges` chooses, and SHALL say in the reply how many were left out.

#### Scenario: Box round an already rounded rim
- **WHEN** a thin `box` in `edges` holds two sharp edges and one smooth seam
- **THEN** the two sharp edges are treated and the reply says that one smooth edge was left out

### Requirement: A choice that finds nothing is refused
When `edges` leaves no edge to work on, `fillet` and `chamfer` SHALL refuse the call without changing the body and SHALL say how many edges each condition left.

#### Scenario: Too long a least length
- **WHEN** a 40 mm box is chamfered with `edges: { convexity: ["convex"], minLength: 100 }`
- **THEN** the call is refused, says that twelve edges are convex and none is that long, and the undo depth is unchanged
