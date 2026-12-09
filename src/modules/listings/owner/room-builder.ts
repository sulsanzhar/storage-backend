/**
 * Server port of the frontend's src/three/room.js `buildRoom` + src/ml/roomFromAnalysis.js.
 * Keep STYLE and the formulas in sync with the frontend: the browser renders this payload in Three.js.
 */

export const WALLS = ["brick", "metal", "plaster", "concrete", "wood"] as const;
export const FLOORS = ["concrete", "tile", "laminate", "wood", "asphalt"] as const;
export const DOORS = ["roll-up", "swing-gate", "door", "container-doors"] as const;
export const LIGHTS = ["warm", "cold"] as const;

export type RoomKind = "garage" | "box" | "pantry" | "container" | "room" | "basement";

export interface Room {
  kind: RoomKind;
  area: number;
  width: number;
  depth: number;
  height: number;
  wall: string;
  wallColor: string;
  floor: string;
  floorColor: string;
  door: string;
  light: string;
  shelves: boolean;
  window: boolean;
}

export interface Fixture {
  uid: string;
  id: "shelf";
  rot: number;
  x: number;
  z: number;
  y: number;
}

/** Browser computer-vision summary (photoAnalysis.summarize + count). */
export interface CvSummary {
  analyzed: number;
  wallColor: string | null;
  floorColor: string | null;
  metal: boolean;
  rollUp: boolean;
  warm: boolean;
}

/** Normalized Gemini answer (see room-vision.service.ts). */
export interface AiRoom {
  wall_material: string;
  wall_color: string;
  floor_material: string;
  floor_color: string;
  door: string;
  shelves: boolean;
  window: boolean;
  light: string;
  aspect: number;
  ceiling_height_m: number;
  objects: string[];
  summary: string;
}

const STYLE: Record<
  RoomKind,
  Omit<Room, "kind" | "area" | "width" | "depth" | "shelves" | "window"> & { ratio: number }
> = {
  garage: {
    wall: "brick",
    wallColor: "#b9a493",
    floor: "concrete",
    floorColor: "#9a9a96",
    door: "swing-gate",
    light: "cold",
    ratio: 2,
    height: 2.5,
  },
  box: {
    wall: "metal",
    wallColor: "#c9d1dc",
    floor: "concrete",
    floorColor: "#a3a6ab",
    door: "roll-up",
    light: "cold",
    ratio: 1.3,
    height: 2.4,
  },
  pantry: {
    wall: "plaster",
    wallColor: "#e6e1d8",
    floor: "tile",
    floorColor: "#b7b0a6",
    door: "door",
    light: "warm",
    ratio: 1.4,
    height: 2.4,
  },
  container: {
    wall: "metal",
    wallColor: "#b4643c",
    floor: "wood",
    floorColor: "#8a6a48",
    door: "container-doors",
    light: "cold",
    ratio: 0,
    height: 2.39,
  },
  room: {
    wall: "plaster",
    wallColor: "#ece8e1",
    floor: "laminate",
    floorColor: "#b08b62",
    door: "door",
    light: "warm",
    ratio: 1.2,
    height: 2.7,
  },
  basement: {
    wall: "concrete",
    wallColor: "#b5b1aa",
    floor: "concrete",
    floorColor: "#8f8d88",
    door: "door",
    light: "warm",
    ratio: 1.5,
    height: 2.3,
  },
};

export const KIND_BY_WIZARD_TYPE: Record<string, RoomKind> = {
  garage: "garage",
  box: "box",
  pantry: "pantry",
  container: "container",
  room: "room",
};

const HEX = /^#[0-9a-f]{6}$/i;
const round = (v: number, s = 0.05) => +(Math.round(v / s) * s).toFixed(2);

export function roomDims(area: number, kind: RoomKind, ratio?: number) {
  const a = Math.max(1, Number(area) || 6);
  if (kind === "container" && !ratio) {
    const width = 2.35;
    return { width, depth: round(Math.max(1.2, a / width)) };
  }
  const r = ratio || STYLE[kind]?.ratio || 1.3;
  const width = round(Math.max(0.9, Math.sqrt(a / r)));
  return { width, depth: round(a / width) };
}

export function buildRoom(
  opts: { kind: RoomKind; area: number; height?: number; ratio?: number } & Partial<Room>,
): Room {
  const { kind, area, height, ratio, ...overrides } = opts;
  const style = STYLE[kind] ?? STYLE.box;
  const { width, depth } = roomDims(area, kind, ratio);
  const h = Number(height) || style.height;
  const clean = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  return {
    kind,
    area: +(width * depth).toFixed(1),
    width,
    depth,
    height: Math.min(4.5, Math.max(1.6, h)),
    wall: style.wall,
    wallColor: style.wallColor,
    floor: style.floor,
    floorColor: style.floorColor,
    door: style.door,
    light: style.light,
    shelves: false,
    window: false,
    ...clean,
  };
}

/** Brightens dark photo colours so the 3D room stays readable. */
export function lift(hex: string, target = 165): string {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const l = 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]!;
  const k = l < target ? target / Math.max(l, 20) : 1;
  return `#${rgb
    .map((v) =>
      Math.min(255, Math.round(v * k))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Validates the browser's local analysis: anything unexpected is dropped. */
export function sanitizeCv(cv: unknown): CvSummary {
  const o = (cv && typeof cv === "object" ? cv : {}) as Record<string, unknown>;
  return {
    analyzed:
      Number.isInteger(o.analyzed) && (o.analyzed as number) >= 0 && (o.analyzed as number) <= 15
        ? (o.analyzed as number)
        : 0,
    wallColor: typeof o.wallColor === "string" && HEX.test(o.wallColor) ? o.wallColor : null,
    floorColor: typeof o.floorColor === "string" && HEX.test(o.floorColor) ? o.floorColor : null,
    metal: o.metal === true,
    rollUp: o.rollUp === true,
    warm: o.warm === true,
  };
}

let uidSeq = 0;
const newUid = () => `i${Date.now().toString(36)}${(uidSeq++).toString(36)}`;

export function roomFromAnalysis(params: {
  wizardType: string;
  area: number;
  height: number | null;
  cv: CvSummary;
  ai: AiRoom | null;
}): { room: Room; fixtures: Fixture[] } {
  const { cv, ai } = params;
  const kind = KIND_BY_WIZARD_TYPE[params.wizardType] ?? "box";
  const o: Partial<Room> = {};
  if (cv.wallColor) o.wallColor = lift(cv.wallColor);
  if (cv.floorColor) o.floorColor = lift(cv.floorColor, 140);
  if (cv.metal && (kind === "box" || kind === "garage" || kind === "container")) o.wall = "metal";
  if (cv.rollUp && kind !== "container") o.door = "roll-up";
  if (cv.analyzed) o.light = cv.warm ? "warm" : "cold";

  if (ai) {
    Object.assign(o, {
      wall: ai.wall_material,
      floor: ai.floor_material,
      door: ai.door,
      light: ai.light,
      window: ai.window,
      shelves: ai.shelves,
    });
    if (HEX.test(ai.wall_color)) o.wallColor = lift(ai.wall_color);
    if (HEX.test(ai.floor_color)) o.floorColor = lift(ai.floor_color, 140);
  }

  const room = buildRoom({
    kind,
    area: params.area,
    height: params.height ?? (ai && ai.ceiling_height_m > 1.6 ? ai.ceiling_height_m : undefined),
    ratio: ai && ai.aspect > 1 && ai.aspect < 6 ? ai.aspect : undefined,
    ...o,
  });

  const fixtures: Fixture[] = [];
  if (room.shelves && room.width >= 1.2) {
    const n = Math.min(3, Math.floor((room.width - 0.2) / 1.0));
    for (let i = 0; i < n; i++) {
      fixtures.push({
        uid: newUid(),
        id: "shelf",
        rot: 0,
        x: +(-room.width / 2 + 0.5 + i * 1.0).toFixed(3),
        z: +(-room.depth / 2 + 0.2).toFixed(3),
        y: 0,
      });
    }
  }
  return { room, fixtures };
}

/** Final guard before saving: the room must be physically sane and use known materials. */
export function validateRoom(room: Room, fixtures: Fixture[]): boolean {
  return (
    [room.width, room.depth, room.height].every((v) => Number.isFinite(v) && v > 0) &&
    room.width <= 200 &&
    room.depth <= 200 &&
    room.height >= 1.6 &&
    room.height <= 4.5 &&
    (WALLS as readonly string[]).includes(room.wall) &&
    (FLOORS as readonly string[]).includes(room.floor) &&
    (DOORS as readonly string[]).includes(room.door) &&
    (LIGHTS as readonly string[]).includes(room.light) &&
    HEX.test(room.wallColor) &&
    HEX.test(room.floorColor) &&
    fixtures.length <= 20 &&
    fixtures.every(
      (f) => f.id === "shelf" && Math.abs(f.x) <= room.width / 2 && Math.abs(f.z) <= room.depth / 2,
    )
  );
}
