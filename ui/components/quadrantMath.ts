// The plane a Quadrant draws on: its bounds, its bubbles and where each label
// goes. Pure, so the layout is tested without a DOM.
import type { Value } from "../../core/types";
import { isObject, optionalText, tone, type Tone } from "../values";

export interface Point {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  /** null when no item has a size, so every bubble is drawn alike. */
  readonly size: number | null;
  readonly tone: Tone;
}

export interface ReadPoints {
  readonly points: readonly Point[];
  /** Why the items cannot be drawn, in the item's own terms; null when they can. */
  readonly problem: string | null;
}

/** A coordinate as a number: as written, or as the digits of a quoted one, which is how models write it at times. */
function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * The items. `label` names one (`name` and `title` are read too, since
 * models write them); a coordinate that is not a number is reported against
 * the first item that lacks one, by its label.
 */
export function readPoints(value: Value | undefined): ReadPoints {
  if (!Array.isArray(value)) return { points: [], problem: null };
  const points: Point[] = [];
  for (const [index, item] of value.entries()) {
    const fields: Readonly<Record<string, unknown>> = isObject(item) ? item : {};
    const label =
      optionalText(fields.label) ?? optionalText(fields.name) ?? optionalText(fields.title) ?? `item ${index + 1}`;
    const x = numeric(fields.x);
    const y = numeric(fields.y);
    if (x === null || y === null) {
      const shown = (n: unknown): string => (typeof n === "string" ? `"${n}"` : String(n));
      return {
        points: [],
        problem: `Quadrant needs a numeric x and y on ${label}: got x ${shown(fields.x)}, y ${shown(fields.y)}`,
      };
    }
    const size = typeof fields.size === "number" && Number.isFinite(fields.size) && fields.size > 0 ? fields.size : null;
    points.push({ label, x, y, size, tone: tone(typeof fields.tone === "string" ? fields.tone : undefined) });
  }
  return { points, problem: null };
}

/** A label of an axis as the caller names it, without the arrows it may add: the drawing has its own. */
export function axisName(value: string): string {
  return value.trim().replace(/^[↑→←↓⇧⇩]+\s*|\s*[↑→←↓⇧⇩]+$/g, "").trim();
}

/** The smallest of 1, 2, 5 and 10 times a power of ten that is at or above `max`. */
export function niceBound(max: number): number {
  if (!(max > 0) || !Number.isFinite(max)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const multiple of [1, 2, 5]) {
    const bound = multiple * power;
    if (bound >= max * (1 - 1e-12)) return bound;
  }
  return 10 * power;
}

export interface Domain {
  readonly low: number;
  readonly high: number;
}

/**
 * Each axis runs from 0 to a round bound at or above the data, so its
 * crosshair is the middle of a round range (5 on a 1–5 score, 50 on a
 * percentage). An item below 0 makes the axis symmetric, with the crosshair
 * still at 0.
 */
export function domain(values: readonly number[]): Domain {
  const highest = values.length === 0 ? 0 : Math.max(...values);
  if (values.some((value) => value < 0)) {
    const bound = niceBound(Math.max(highest, ...values.map(Math.abs)));
    return { low: -bound, high: bound };
  }
  return { low: 0, high: niceBound(highest) };
}

export const BUBBLE = { min: 5, max: 17 } as const;
/** A bubble of one size among none: the same as a chart's point, a little larger. */
export const EVEN_BUBBLE = 6.5;

/** A bubble's radius: its area is its share of the largest size. */
export function bubbleRadius(size: number | null, largest: number): number {
  if (size === null || largest <= 0) return EVEN_BUBBLE;
  return Math.min(BUBBLE.max, Math.max(BUBBLE.min, 4 + 11 * Math.sqrt(size / largest)));
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Label extends Box {
  /** Which end of the label its x places. */
  readonly anchor: "start" | "middle" | "end";
}

export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly label: string;
}

export const LABEL_HEIGHT = 14;
/** Space between a bubble's edge and its label. */
const LABEL_GAP = 6;

/** About how wide one character of a label is at 11.5px: CJK double, Greek and Cyrillic a little wider. */
function advance(character: string): number {
  const code = character.codePointAt(0) ?? 0;
  if (code > 0x2e7f) return 11;
  return code >= 0x0370 && code <= 0x052f ? 7.4 : 6.4;
}

/** About how wide a label is at 11.5px. */
export function labelWidth(label: string): number {
  const width = [...label].reduce((sum, character) => sum + advance(character), 0);
  return Math.max(14, width) + 2;
}

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function inside(inner: Box, outer: Box): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

/**
 * Where each label goes, in the order of `items`. Of eight candidates
 * (right of its bubble, left, below, above, then the four diagonals) the
 * first that stays inside `frame` and clear of every bubble and of the
 * labels already placed wins; items at the top are placed first. When
 * nothing is clear, the candidate that covers least wins, and one that
 * would leave the frame is pulled back inside, so no label is ever dropped
 * or cut off.
 */
export function placeLabels(items: readonly Placed[], frame: Box): readonly Label[] {
  const bubbles: Box[] = items.map((item) => ({ x: item.x - item.r, y: item.y - item.r, w: item.r * 2, h: item.r * 2 }));
  const order = items.map((item, index) => ({ item, index })).sort((a, b) => a.item.y - b.item.y || a.item.x - b.item.x);
  const placed: Label[] = new Array(items.length);
  const taken: Box[] = [];
  for (const { item, index } of order) {
    const w = labelWidth(item.label);
    const gap = item.r + LABEL_GAP;
    const left = item.x - gap - w;
    const right = item.x + gap;
    const below = item.y + gap;
    const above = item.y - gap - LABEL_HEIGHT;
    const middle = item.y - LABEL_HEIGHT / 2;
    const candidates: readonly Label[] = [
      { x: right, y: middle, w, h: LABEL_HEIGHT, anchor: "start" },
      { x: left, y: middle, w, h: LABEL_HEIGHT, anchor: "end" },
      { x: item.x - w / 2, y: below, w, h: LABEL_HEIGHT, anchor: "middle" },
      { x: item.x - w / 2, y: above, w, h: LABEL_HEIGHT, anchor: "middle" },
      // The diagonals serve a bubble on an edge or in a corner of the frame.
      { x: right - w, y: below, w, h: LABEL_HEIGHT, anchor: "end" },
      { x: left, y: below, w, h: LABEL_HEIGHT, anchor: "start" },
      { x: right - w, y: above, w, h: LABEL_HEIGHT, anchor: "end" },
      { x: left, y: above, w, h: LABEL_HEIGHT, anchor: "start" },
    ];
    let best: Label = candidates[0]!;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const [rank, candidate] of candidates.entries()) {
      const covered = taken.reduce((sum, box) => sum + overlap(candidate, box), 0) + bubbles.reduce((sum, box, other) => sum + (other === index ? 0 : overlap(candidate, box)), 0);
      const cost = (inside(candidate, frame) ? 0 : 1e6) + covered + rank * 0.01;
      if (cost < bestCost) {
        best = candidate;
        bestCost = cost;
      }
    }
    placed[index] = inside(best, frame) ? best : pullInside(best, frame);
    taken.push(placed[index]!);
  }
  return placed;
}

/** The label moved by the least amount that brings it wholly inside the frame. */
function pullInside(label: Label, frame: Box): Label {
  const shiftX = label.x < frame.x ? frame.x - label.x : Math.min(0, frame.x + frame.w - (label.x + label.w));
  const shiftY = label.y < frame.y ? frame.y - label.y : Math.min(0, frame.y + frame.h - (label.y + label.h));
  return shiftX === 0 && shiftY === 0 ? label : { ...label, x: label.x + shiftX, y: label.y + shiftY };
}
