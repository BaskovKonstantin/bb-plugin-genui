// Geometry and readers for Concept: a loop, layers, a pyramid or a hub, each
// a list of titled items. Pure, so every layout is tested without a DOM.
import type { Value } from "../../core/types";
import { isObject, optionalText, text, tone, type Tone } from "../values";

export const CONCEPT_TYPES = ["cycle", "layers", "pyramid", "hub"] as const;
export type ConceptType = (typeof CONCEPT_TYPES)[number];

export interface ConceptItem {
  readonly title: string;
  /** "" when the item has none. */
  readonly detail: string;
  readonly tone: Tone;
}

/** The items in order; a bare string is a title. */
export function readItems(value: Value | undefined): readonly ConceptItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const fields: Readonly<Record<string, unknown>> = isObject(item) ? item : { title: item };
    return { title: text(fields.title), detail: optionalText(fields.detail) ?? "", tone: tone(typeof fields.tone === "string" ? fields.tone : undefined) };
  });
}

/** The layout. One the catalog does not name (the validator reports it) draws as a loop. */
export function readType(value: Value | undefined): ConceptType {
  return typeof value === "string" && (CONCEPT_TYPES as readonly string[]).includes(value) ? (value as ConceptType) : "cycle";
}

/** The ring a loop or a hub is drawn on: its box and radius, in px. */
export const RING = { size: 192, radius: 60 } as const;
export const RING_CENTER = RING.size / 2;
/** Numbered discs sit outside the stroke, this far from the centre. */
export const DISC_RADIUS = RING.radius + 25;
export const DISC_SIZE = 9;
/** The hub's own disc, and how far its parts sit from the centre. */
export const HUB_RADIUS = 34;
export const SPOKE_RADIUS = 70;
export const SPOKE_SIZE = 13;

/** Path numbers at two decimals, so a whole turn ends exactly where it started. */
const n = (value: number): number => Math.round(value * 100) / 100;

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
/** Degrees of arc that `length` px cover on a circle of `radius`. */
const degreesOf = (length: number, radius: number): number => ((length / radius) * 180) / Math.PI;
/** The length of arc, in px, that `degrees` span on a circle of `radius`. */
const arcLength = (degrees: number, radius: number): number => radius * rad(degrees);

/** A point on a circle: `degrees` clockwise from 12 o'clock. */
export function polar(cx: number, cy: number, radius: number, degrees: number): readonly [number, number] {
  const radians = rad(degrees - 90);
  return [n(cx + radius * Math.cos(radians)), n(cy + radius * Math.sin(radians))];
}

/** Degrees left between two neighbouring arcs of a loop, for the arrow that joins them. */
export function loopGap(count: number): number {
  return count <= 1 ? 0 : Math.min(22, Math.max(10, 26 - count * 2));
}

/**
 * Where each arc of a loop starts and ends, clockwise from 12 o'clock, with a
 * gap between neighbours for the arrow that joins them. A single item is a
 * whole turn: two half arcs would read as a pause.
 */
export function arcSpans(count: number): readonly { readonly from: number; readonly to: number }[] {
  const total = Math.max(1, count);
  const step = 360 / total;
  const gap = loopGap(total);
  return Array.from({ length: total }, (_, index) => ({ from: index * step + gap / 2, to: (index + 1) * step - gap / 2 }));
}

/** A clockwise arc from `from` to `to` degrees, in two halves so a full turn closes. */
export function arcPath(cx: number, cy: number, radius: number, from: number, to: number): string {
  const middle = from + (to - from) / 2;
  const [x0, y0] = polar(cx, cy, radius, from);
  const [xm, ym] = polar(cx, cy, radius, middle);
  const [x1, y1] = polar(cx, cy, radius, to);
  const half = `A${radius},${radius} 0 0 1`;
  return `M${x0},${y0} ${half} ${xm},${ym} ${half} ${x1},${y1}`;
}

/** How wide a loop's arcs are drawn: narrower where neighbours sit close. */
export function loopStroke(gap: number): number {
  return gap >= 14 ? 12 : 9;
}

/**
 * How long an arrow on a loop's ring is: its tip stops a tenth of the gap
 * short of the next arc, so the two never touch.
 */
export function loopArrow(radius: number, gap: number): number {
  return Math.min(13, Math.max(5, arcLength(gap * 0.9, radius) - 1));
}

/**
 * A filled triangle whose base is the cut end of an arc at `degrees` and
 * whose tip points clockwise along the ring. Wider than the stroke, so it
 * reads as an arrow and not as the arc's end.
 */
export function arrowHead(cx: number, cy: number, radius: number, degrees: number, length: number, stroke: number): string {
  const half = Math.max(stroke * 0.75, length * 0.45);
  const [tx, ty] = polar(cx, cy, radius, degrees + degreesOf(length, radius));
  const [ox, oy] = polar(cx, cy, radius + half, degrees);
  const [ix, iy] = polar(cx, cy, radius - half, degrees);
  return `M${tx},${ty} L${ox},${oy} L${ix},${iy} Z`;
}

/**
 * Characters a line of the hub's name may hold at its font. The name takes
 * up to three lines there.
 */
export const HUB_LINE = 10;
const HUB_LINES = 3;
/** Each line's baseline, from the centre of the disc, by how many lines there are. */
export const HUB_BASELINES: Readonly<Record<number, readonly number[]>> = { 1: [4], 2: [-1, 10], 3: [-7.5, 3.5, 14.5] };

/**
 * The hub's name broken on its spaces into lines that fit its disc; a line
 * that would run past the disc is cut and marked, since the list beside the
 * drawing has it whole.
 */
export function hubLines(title: string): readonly string[] {
  const fit = (part: string): string => (part.length <= HUB_LINE ? part : `${part.slice(0, HUB_LINE - 1).trimEnd()}…`);
  const lines: string[] = [];
  let line = "";
  for (const word of title.trim().split(/\s+/).filter(Boolean)) {
    if (line !== "" && line.length + 1 + word.length > HUB_LINE) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  if (line !== "") lines.push(line);
  if (lines.length <= HUB_LINES) return lines.map(fit);
  return [...lines.slice(0, HUB_LINES - 1).map(fit), fit(lines.slice(HUB_LINES - 1).join(" "))];
}

/** A pyramid with more tiers than this is drawn as layers: its apex would be too narrow to number. */
export const PYRAMID_LIMIT = 8;
/** The disc that numbers a pyramid tier sits this far above the tier's base. */
const TIER_DISC_RISE = 3;

/** The disc that numbers a pyramid tier; smaller where the tiers are narrow. */
export function tierDisc(count: number): number {
  return count <= 6 ? 8 : 6;
}

/** The pyramid's box: tiers of equal height under an apex, `count` of them. */
export function pyramidSize(count: number): readonly [number, number] {
  const tier = Math.min(34, Math.max(19, 240 / Math.max(1, count)));
  return [136, Math.round(tier * Math.max(1, count))];
}

/**
 * Tier `index` of a pyramid of `count` tiers (0 is the apex): a trapezoid
 * spanning the full width at the base, separated from its neighbours by a hair.
 */
export function tierPoints(count: number, index: number, width: number, height: number): string {
  const tierHeight = height / count;
  const middle = width / 2;
  const inset = (level: number): number => (level / count) * (width / 2);
  const top = index * tierHeight + (index === 0 ? 0 : 1);
  const bottom = (index + 1) * tierHeight - 1;
  return [
    [middle - inset(index), top],
    [middle + inset(index), top],
    [middle + inset(index + 1), bottom],
    [middle - inset(index + 1), bottom],
  ]
    .map(([x, y]) => `${n(x)},${n(y)}`)
    .join(" ");
}

/** Where the disc that numbers tier `index` has its centre. */
export function tierDiscY(count: number, index: number, height: number): number {
  return ((index + 1) * height) / count - tierDisc(count) - TIER_DISC_RISE;
}

/**
 * How solid a neutral tier is drawn: strongest at the apex, so a pyramid
 * reads as one shape that thins toward its base. With one tier it is whole.
 */
export function tierOpacity(index: number, count: number): number {
  return count <= 1 ? 0.9 : 0.9 - 0.45 * (index / (count - 1));
}
