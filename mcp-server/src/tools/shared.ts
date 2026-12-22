import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { type EdgeChoice, NativeSession } from "../native.js";
import { formatResult } from "./output.js";

/** Shared by the tool families in this folder: the native session, schema pieces, result helpers. */

export type ToolResult = {
  isError?: boolean;
  content: Array<
    { type: "text"; text: string } | { type: "image"; data: string; mimeType: string }
  >;
};

export type ToolHandler = (rawArgs: unknown) => Promise<ToolResult>;

/** One family of tools: what the client sees and what runs. */
export interface ToolFamily {
  tools: Tool[];
  handlers: Record<string, ToolHandler>;
}

// Native CAD access over CDP (separate channel from the WS bridge).
export const native = new NativeSession();

export const Vec3Mm = z.tuple([z.number(), z.number(), z.number()]);

export const BodyId = z.number().int().nonnegative();

export const BodyIds = z.array(BodyId).min(1);

export const Direction = Vec3Mm.refine((a) => Math.hypot(...a) > 0, "direction must be non-zero");

export const TopologyIds = z.array(z.string().min(1)).min(1);

export const RegionIds = z.array(z.string().min(1)).min(1);

export const VEC3_SCHEMA = {
  type: "array",
  items: { type: "number" },
  minItems: 3,
  maxItems: 3,
  description: "[x, y, z] in millimetres",
};

/** A box that limits a listing to a part of the model. */
export const BoxMm = z
  .object({ min: Vec3Mm, max: Vec3Mm })
  .refine((b) => b.min.every((v, i) => v <= b.max[i]), "box min must not exceed max");

export const BOX_SCHEMA = {
  type: "object",
  required: ["min", "max"],
  description: "Only what lies inside this box, millimetres",
  properties: { min: VEC3_SCHEMA, max: VEC3_SCHEMA },
};

/** Choosing edges by what they are: the same fields in the listing and in the operations. */
export const EDGE_CHOICE_FIELDS = {
  convexity: z.array(z.enum(["convex", "concave", "smooth", "mixed", "open"])).min(1).optional(),
  minLength: z.number().positive().optional(),
  kinds: z.array(z.enum(["line", "circle", "curve"])).min(1).optional(),
  box: BoxMm.optional(),
  near: Vec3Mm.optional(),
  run: z.boolean().optional(),
};

export const EdgeChoiceArgs = z
  .object(EDGE_CHOICE_FIELDS)
  .strict()
  .refine(
    (a) => a.convexity !== undefined || a.minLength !== undefined || a.kinds !== undefined || a.box !== undefined || a.near !== undefined,
    "edges needs a condition: convexity, minLength, kinds, box or near (run only widens what they choose)",
  );

export const toEdgeChoice = (a: z.infer<typeof EdgeChoiceArgs>): EdgeChoice => ({
  convexity: a.convexity,
  minLengthMm: a.minLength,
  kinds: a.kinds,
  boxMm: a.box,
  nearMm: a.near,
  run: a.run,
});

export const EDGE_CHOICE_PROPERTIES = {
  convexity: {
    type: "array",
    minItems: 1,
    items: { type: "string", enum: ["convex", "concave", "smooth", "mixed", "open"] },
    description: "How the two faces meet: convex (outer), concave (inner), smooth (tangent), open (one face)",
  },
  minLength: { type: "number", description: "Only edges at least this long, millimetres" },
  kinds: {
    type: "array",
    minItems: 1,
    items: { type: "string", enum: ["line", "circle", "curve"] },
    description: "Only edges / segments of these kinds",
  },
  box: BOX_SCHEMA,
  near: { ...VEC3_SCHEMA, description: "Only the edge this point lies on (within 0.01 mm) [x, y, z]" },
  run: { type: "boolean", description: "Also the edges that continue the chosen ones tangentially, up to a corner" },
};

export const EDGES_SCHEMA = {
  type: "object",
  minProperties: 1,
  description:
    "Edges by what they are, instead of edgeIds. All conditions together; run then adds the tangent run. " +
    "Smooth and open edges are left out.",
  properties: EDGE_CHOICE_PROPERTIES,
};

export const BODY_IDS_SCHEMA = {
  type: "array",
  items: { type: "number" },
  minItems: 1,
  description: "Stable body ids (from list_bodies)",
};

export const TOPOLOGY_IDS_SCHEMA = {
  type: "array",
  items: { type: "string" },
  minItems: 1,
  description: "Face / edge ids from get_body_topology",
};

export function ok(data: unknown) {
  return {
    content: [{ type: "text" as const, text: formatResult(data) }],
  };
}

export function error(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: `Error: ${message}` }],
  };
}
