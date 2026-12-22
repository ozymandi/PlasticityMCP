# Spec Delta

## ADDED Requirements

### Requirement: Framing a place
`set_view` SHALL accept `at`, a point in millimetres, together with `half`, a length in millimetres: the point is then at the middle of the viewport and its shorter side shows twice `half`, with any `view` or `direction` and whatever bodies are in the scene.

#### Scenario: Junction close
- **WHEN** `set_view` is called with `view: "front"`, `at` on a junction and `half: 10` in a scene 500 mm wide
- **THEN** the junction is at the middle of the next screenshot and about 20 mm of the model fill its shorter side

#### Scenario: Nothing cut away
- **WHEN** the place framed lies on the near side of a large body, seen isometrically
- **THEN** the body's surface at that place is drawn and not cut by the camera

### Requirement: A place is given whole
`set_view` SHALL refuse `at` without `half`, `half` without `at`, a `half` that is not positive, and either of them together with `ids`.

#### Scenario: Point without a size
- **WHEN** `set_view` is called with `at` and no `half`
- **THEN** the call is refused, says that the two go together, and the camera does not move
