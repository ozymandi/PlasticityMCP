/** Shapes of the data the native tools return. */

import { Drawing } from "../drawing.js";
import type { Continuity as PatchContinuity, FillPreference, FillSmoothness, FillTopology } from "./enums.js";

export type Vec3 = [number, number, number];

export interface BodyInfo {
  id: number;
  type: string;
  name: string | null;
  boundsMm: { min: Vec3; max: Vec3 } | null;
  /**
   * True when the body has spline (or other free-form) faces: their bounds come from the
   * control polygon and can be larger than the surface. Check sizes with a boolean or a section.
   */
  boundsApproximate?: boolean;
  /** Topology counts; 0 for a Wire. */
  faceCount: number;
  edgeCount: number;
  visible: boolean;
  locked: boolean;
  selected: boolean;
  /** Material of the document given to the body, if any. */
  materialId: number | null;
}

export interface GroupInfo {
  /** 0 is the scene itself, the root of the tree. */
  id: number;
  name: string | null;
  parentId: number | null;
  /** Direct members. */
  groupIds: number[];
  bodyIds: number[];
  instanceIds: number[];
  referenceMeshIds: number[];
  visible: boolean;
  locked: boolean;
}

export interface GroupsState {
  /** The group new objects are created in. */
  activeGroupId: number;
  groups: GroupInfo[];
}

export interface GroupMutation {
  created: GroupInfo[];
  removedIds: number[];
  groups: GroupInfo[];
  undoDepth: number;
  redoDepth: number;
}

export interface MaterialSpec {
  name: string;
  /** "#rrggbb" */
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
}

export interface MaterialInfo {
  id: number;
  name: string;
  color: string | null;
  roughness: number | null;
  metalness: number | null;
  opacity: number | null;
}

/** What is selected in the window. Face and edge ids are the ones of get_body_topology. */
export interface SelectionDetail {
  bodyIds: number[];
  faces: Array<{ id: number; faceId: string }>;
  edges: Array<{ id: number; edgeId: string }>;
  regionIds: string[];
  groupIds: number[];
}

export interface NativeState {
  busy: boolean;
  /**
   * True when the window is minimized or completely covered by other windows. Chromium then
   * stops drawing it, so set_view and screenshot cannot work; modelling tools still do.
   */
  windowHidden: boolean;
  /** The first viewport draws in X-ray (the window's X-ray toggle, Alt+Z). */
  xray: boolean;
  undoDepth: number;
  redoDepth: number;
  bodies: BodyInfo[];
  /**
   * Internal version of each body by id. It moves on with every change of the geometry, also
   * with those that leave bounds and counts as they were (a reversed Sheet, a new fillet radius).
   */
  versions: Record<number, string>;
}

export interface FaceInfo {
  id: string;
  /** Native surface class, e.g. "Plane", "Cylinder". */
  surface: string;
  planar: boolean;
  centerMm: Vec3;
  /** Outward normal at the face centre. */
  normal: Vec3;
  radiusMm?: number;
  edgeIds: string[];
}

/**
 * How the two faces of an edge meet. `smooth`: tangentially; `mixed`: differently in different
 * places along the edge; `open`: the edge has one face only.
 */
export type Convexity = "convex" | "concave" | "smooth" | "mixed" | "open";

export interface EdgeInfo {
  id: string;
  kind: "line" | "circle" | "curve";
  lengthMm: number;
  startMm: Vec3;
  midMm: Vec3;
  endMm: Vec3;
  radiusMm?: number;
  convexity: Convexity;
  faceIds: string[];
}

/** A stretch of a curve between two of its vertices. */
export interface SegmentInfo {
  id: string;
  kind: "line" | "circle" | "curve";
  lengthMm: number;
  startMm: Vec3;
  midMm: Vec3;
  endMm: Vec3;
}

/** A vertex or a control point of a curve. */
export interface CurvePointInfo {
  id: string;
  positionMm: Vec3;
}

/**
 * Limits what a topology read lists. `boxMm`: only what lies inside the box — edges and
 * segments with start, middle and end inside, faces by their centre, points by position.
 * `kinds`: only edges and segments of these kinds. The rest is for the edges of a Solid / Sheet:
 * `nearMm`: only edges the point lies on. Conditions are joined by "and"; `run` then adds the
 * edges that continue the chosen ones tangentially.
 */
export interface EdgeChoice {
  boxMm?: { min: Vec3; max: Vec3 };
  kinds?: Array<EdgeInfo["kind"]>;
  convexity?: Convexity[];
  minLengthMm?: number;
  nearMm?: Vec3;
  run?: boolean;
}

export interface BodyTopology {
  id: number;
  type: string;
  /** Totals of the body, whatever the filter. */
  faceCount: number;
  edgeCount: number;
  /** With a filter: how many of each list passed it. */
  matched?: Partial<Record<"faces" | "edges" | "segments" | "vertices" | "controlPoints", number>>;
  /** Solids and Sheets. */
  faces?: FaceInfo[];
  edges?: EdgeInfo[];
  /** Curves (Wires). */
  closed?: boolean;
  segments?: SegmentInfo[];
  /** Points where segments meet or the curve ends; a full circle has none. */
  vertices?: CurvePointInfo[];
  /** Control points of spline and arc segments. */
  controlPoints?: CurvePointInfo[];
}

export type BooleanOperation = "union" | "difference" | "intersection";

/** A profile for extrude / revolve / sweep: a curve id, or region ids from list_regions. */
export type ProfileRef = number | string[];

export interface RegionInfo {
  id: string;
  /** From the display mesh: accurate to about 0.01 mm. */
  boundsMm: { min: Vec3; max: Vec3 };
  normal?: Vec3;
  /** Edges of the boundary, holes included. */
  edgeCount?: number;
  /** Total length of the boundary, holes included. */
  boundaryLengthMm?: number;
  /** Number of holes: 1 for the ring left around a nested closed curve. */
  holes?: number;
}

/** A rectangle: from a corner or centre with its sizes in a plane, or through three points. */
export type RectangleSpec =
  | {
      originMm: Vec3;
      widthMm: number;
      heightMm: number;
      centered?: boolean;
      normal?: Vec3;
      xDirection?: Vec3;
    }
  | { pointsMm: [Vec3, Vec3, Vec3] };

/** What `project` projects: curves (onto a body, or two of them onto each other), or bodies onto each other. */
export type ProjectionSource =
  | { curveIds: number[]; targetId?: number; direction?: Vec3 }
  | { bodyIds: number[] };

/** One face of a body, by the ids from get_body_topology. */
export interface FaceRef {
  id: number;
  faceId: string;
}

/** Vertices and control points of one curve, by the ids from get_body_topology. */
export interface CurvePoints {
  vertexIds?: string[];
  controlPointIds?: string[];
}

export type Continuity = "G0" | "G1" | "G2" | "G3";

/** Along the control polygon (U), across a surface's other direction (V), or along the normal. */
export type SlideDirection = "forward" | "backward" | "forward_v" | "backward_v" | "normal";

export type BlendShape = "g2" | "conic" | "chamfer";

/** How `rebuild` refits a curve. */
export type CurveRebuild =
  | { toleranceMm: number }
  | { pointCount: number }
  | { degree: number; spans: number };

/** One segment of a curve, by the ids from get_body_topology. */
export interface SegmentRef {
  id: number;
  segmentId: string;
}

/** What cuts in `cut`: curves, or faces of another body. */
export type Cutter = { curveIds: number[] } | { id: number; faceIds: string[] };

/** What `patch` closes: closed curves, regions, or holes of a body (all of them, or one by its edges). */
export type PatchSource =
  | { curveIds: number[] }
  | { regionIds: string[] }
  | { id: number; edgeIds?: string[] };

/**
 * How a patch fills its opening. Without a field the native default applies (a flat-tangent
 * G0 fill of an opening in a Sheet, as before these options existed).
 */
export interface PatchOptions {
  continuity?: PatchContinuity;
  topology?: FillTopology;
  smoothness?: FillSmoothness;
  fill?: FillPreference;
  guideIds?: number[];
}

export type FilletConvexity = "any" | "convex" | "concave";

/** What `offset` works on: faces (moved, or with `loops` their outline), or edges. */
export type OffsetTarget = { faceIds: string[]; loops?: boolean } | { edgeIds: string[] };

/** How the corners of an offset outline are closed. */
export type GapFill = "round" | "linear" | "natural";

/** Options of the offsets that draw new edges on the surface (loops and edges). */
export interface OffsetOptions {
  bothSides?: boolean;
  gapFill?: GapFill;
}

export type ExtensionShape = "linear" | "soft" | "reflective" | "natural";

/** How far imprinted edges are continued: as drawn, to the next edges, or around the body. */
export type ImprintCompletion = "none" | "edge" | "boundary";

/** What `imprint` draws on a body: curves (projected along `direction`), or other bodies. */
export type ImprintSource =
  | { curveIds: number[]; direction?: Vec3 }
  | { toolIds: number[]; imprintTools?: boolean };

/** The state of the window that is not geometry. */
export interface Environment {
  document: {
    title: string;
    /** File the document is saved in; null for an unsaved one. */
    path: string | null;
    unsavedChanges: boolean;
  };
  /** Units the window displays. This server always works in millimetres and degrees. */
  units: { length: string; angle: string };
  grid: { size: number; every: number };
  constructionPlane: { name: string | null; originMm: Vec3; normal: Vec3; xDirection: Vec3 } | null;
}

export type ConstructionPlaneSpec =
  | { preset: "xy" | "yz" | "xz" }
  | { originMm: Vec3; normal: Vec3; xDirection?: Vec3 }
  | { id: number; faceId: string };

export interface BodyCheck {
  id: number;
  type: string;
  valid: boolean;
  /** Fault codes of the kernel; empty for a valid body. */
  faultCodes: number[];
}

export interface BoundaryEdges {
  id: number;
  type: string;
  count: number;
  edgeIds: string[];
}

/** A measurement kept in the document. It has an id of its own. */
export interface MeasurementInfo {
  id: number;
  kind: "distance" | "radius";
  name: string | null;
  bodyIds: number[];
  /** Null when the points it is attached to cannot be resolved. */
  valueMm: number | null;
  pointsMm: Vec3[];
  /** Present when the distance is taken along a direction rather than straight. */
  axis?: Vec3;
}

export interface MeasurementMutation {
  created: MeasurementInfo[];
  removedIds: number[];
  measurementCount: number;
  undoDepth: number;
  redoDepth: number;
}

export interface ContinuityReport {
  edgeId: string;
  /** Null when the edge does not lie between two faces. */
  continuity: "G2" | "G1" | "G0" | "none" | null;
  gapMm?: number;
  angleDeg?: number;
  curvatureChange?: number;
  /** Why a value is missing (curvature on an edge Plasticity samples inconsistently). */
  note?: string;
}

export interface SectionView {
  active: boolean;
}

/** A linked copy of a body. It has an id of its own and is not in the list of bodies. */
export interface InstanceInfo {
  id: number;
  name: string | null;
  /** Stable id of the body it is an instance of. */
  sourceId: number | null;
  boundsMm: { min: Vec3; max: Vec3 } | null;
  visible: boolean;
}

export interface InstanceMutation {
  created: InstanceInfo[];
  removedIds: number[];
  instanceCount: number;
  undoDepth: number;
  redoDepth: number;
}

/** How items of an array along a curve are turned as they follow it. */
export type CurveArrayAlignment = "normal" | "parallel" | "transport";

export interface MutationResult {
  created: BodyInfo[];
  /** Bodies that kept their id but changed (bounds, name, topology, visibility, lock). */
  changed: BodyInfo[];
  /** Instances made instead of bodies, by the tools that can make them. */
  createdInstances?: InstanceInfo[];
  removedIds: number[];
  bodyCount: number;
  undoDepth: number;
  redoDepth: number;
  /** Only when there is something to say about the result. */
  warnings?: Warning[];
  /** The edges a choice came to, by their ids before the operation. */
  treatedEdgeIds?: string[];
  /** Edges a choice held that cannot be rounded or bevelled: smooth ones, and open ones. */
  leftOutEdges?: number;
}

/** Something doubtful about a result that passed. */
export interface Warning {
  code: "invalid" | "not_checked" | "no_effect" | "tool_left" | "split" | "faces_lost" | "bounds_grown";
  bodyIds: number[];
  message: string;
}

export type ViewName = "front" | "back" | "left" | "right" | "top" | "bottom" | "isometric";

export interface FileResult {
  path: string;
  bytes: number;
}

/** Length unit a file without units of its own is read in. */
export type ImportUnit = "millimeter" | "centimeter" | "meter" | "inch";

/**
 * An imported mesh. Plasticity keeps it as a reference object, not as a body: it is drawn and
 * can be modelled around, but it has no B-Rep and is invisible to the body tools. Its id lives
 * in a number space of its own.
 */
export interface ReferenceMeshInfo {
  id: number;
  name: string | null;
  sourcePath: string;
  boundsMm: { min: Vec3; max: Vec3 } | null;
  triangles: number;
  visible: boolean;
}

export interface ReferenceMutation {
  created: ReferenceMeshInfo[];
  removedIds: number[];
  referenceCount: number;
  undoDepth: number;
  redoDepth: number;
}

export interface MeshResult extends FileResult {
  format: "stl" | "obj" | "3mf";
  ids: number[];
  /** Triangle count; not available for 3MF (a zip archive). */
  triangles?: number;
}

export interface DrawingResult extends FileResult, Omit<Drawing, "svg"> {
  ids: number[];
}

export interface Screenshot {
  png: Buffer;
  width: number;
  height: number;
}

export interface CameraInfo {
  /** "custom" when the camera was pointed with a direction of its own. */
  view: ViewName | "custom";
  /** Unit vector from the look-at target towards the camera. */
  direction: Vec3;
  targetMm: Vec3;
  mode: string;
  /** True for the six axis views: Plasticity shows them in X-ray with a view label. */
  aligned: boolean;
}

/** One end of a loft between edges: a curve id, or a boundary edge of a Sheet. */
export type LoftEnd = number | { id: number; edgeId: string };

/** Rails and options of sweep_profile. */
export interface SweepOptions {
  guideIds?: number[];
  alignment?: import("./enums.js").SweepAlignment;
  corners?: import("./enums.js").SweepCorners;
  thicknessMm?: number;
}

/** Options of deform: scale and offset in the target face's U / V directions and along its
 * normal (offsetNormalMm in millimetres; U / V offsets in the face's own parameter units). */
export interface DeformOptions {
  scaleU?: number;
  scaleV?: number;
  scaleNormal?: number;
  offsetU?: number;
  offsetV?: number;
  offsetNormalMm?: number;
  flipUV?: boolean;
  flipNormal?: boolean;
  mirror?: boolean;
}
