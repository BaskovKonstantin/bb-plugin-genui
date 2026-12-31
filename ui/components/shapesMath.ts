// Readers and layout for the Shapes group: FourBox, Breakdown, WordCloud,
// MindMap, Sankey and Fishbone. Pure, so every layout is tested without a DOM;
// text widths arrive as a function, since only a page can measure them.
import type { Value } from "../../core/types";
import { isObject, optionalText, text, tone, type Tone } from "../values";

/** A list item's fields by key; a bare string stands for its `key` field. */
function fields(item: unknown, key: string): Readonly<Record<string, unknown>> {
  return isObject(item) ? item : { [key]: item };
}

function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// ——— FourBox ———

export interface Cell {
  readonly title: string;
  readonly items: readonly string[];
  readonly tone: Tone;
}

export interface Read<T> {
  readonly items: readonly T[];
  /** Why nothing can be drawn, in the caller's own terms; null when all is well. */
  readonly problem: string | null;
}

/** The four cells of a 2×2 in reading order; an empty list is no problem, just empty. */
export function readCells(value: Value | undefined): Read<Cell> {
  if (!Array.isArray(value)) return { items: [], problem: null };
  const items = value.map((cell, index) => {
    const fields_ = fields(cell, "title");
    return {
      title: optionalText(fields_.title) ?? `Cell ${index + 1}`,
      items: Array.isArray(fields_.items) ? fields_.items.map(text).filter(Boolean) : [],
      tone: tone(typeof fields_.tone === "string" ? fields_.tone : undefined),
    };
  });
  return { items, problem: null };
}

// ——— Breakdown ———

export interface Fall {
  readonly label: string;
  /** Where the bar starts and ends on the value axis. */
  readonly from: number;
  readonly to: number;
  readonly kind: "up" | "down" | "total";
}

/**
 * The bars of a waterfall: each value moves the running level, and an item
 * marked `total` stands for that level instead (its own value, if any, counts).
 */
export function readFalls(value: Value | undefined): Read<Fall> {
  if (!Array.isArray(value)) return { items: [], problem: null };
  const items: Fall[] = [];
  let level = 0;
  for (const [index, item] of value.entries()) {
    const fields_ = fields(item, "label");
    const label = optionalText(fields_.label) ?? `Part ${index + 1}`;
    const amount = numeric(fields_.value);
    if (amount === null) return { items: [], problem: `Breakdown needs a number value on ${label}: got ${String(fields_.value)}` };
    if (fields_.total === true) {
      level += amount;
      items.push({ label, from: 0, to: level, kind: "total" });
    } else {
      items.push({ label, from: level, to: level + amount, kind: amount < 0 ? "down" : "up" });
      level += amount;
    }
  }
  return { items, problem: null };
}

// ——— WordCloud ———

export interface Word {
  readonly word: string;
  readonly value: number;
  readonly tone: Tone;
}

/** The words, heaviest first: [{word, value}] (weight and count read as value), {word: value}, or bare strings of weight 1. */
export function readWords(value: Value | undefined): Read<Word> {
  const words: Word[] = [];
  const add = (word: string, weight: unknown, mark: unknown): void => {
    const weight_ = numeric(weight);
    if (word !== "" && weight_ !== null) words.push({ word, value: weight_, tone: tone(typeof mark === "string" ? mark : undefined) });
  };
  if (Array.isArray(value)) {
    for (const item of value) {
      const fields_ = fields(item, "word");
      add(optionalText(fields_.word) ?? optionalText(fields_.name) ?? optionalText(fields_.text) ?? "", fields_.value ?? fields_.count ?? fields_.weight ?? 1, fields_.tone);
    }
  } else if (isObject(value)) {
    for (const [word, weight] of Object.entries(value)) add(word, weight, undefined);
  }
  const items = words.filter((word) => word.value > 0).sort((a, b) => b.value - a.value || a.word.localeCompare(b.word)).slice(0, 60);
  return { items, problem: null };
}

export interface CloudWord extends Word {
  readonly size: number;
  /** The word's centre. */
  readonly x: number;
  readonly y: number;
}

export interface CloudFont {
  readonly min: number;
  readonly max: number;
}

/** Air kept between neighbours, so words never read as one run of text. */
const CLOUD_AIR = 4;

/**
 * Where each word goes: the heaviest in the middle, the rest on a spiral
 * from it in the first clear place, with air between neighbours. A word that
 * finds none is left out, so a narrow card shows fewer words, never
 * overlapping ones. Deterministic.
 */
export function cloudLayout(
  words: readonly Word[],
  box: { readonly width: number; readonly height: number },
  measure: (word: string, size: number) => number,
  font: CloudFont = { min: 10, max: 46 },
): readonly CloudWord[] {
  if (box.width <= 0 || box.height <= 0 || words.length === 0) return [];
  const heaviest = Math.max(...words.map((word) => word.value));
  const placed: (CloudWord & { readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } })[] = [];
  for (const [index, word] of words.entries()) {
    // Below a square root, so light words stay visibly lighter.
    const size = Math.round((font.min + (font.max - font.min) * (word.value / heaviest) ** 0.75) * 10) / 10;
    const w = measure(word.word, size) + CLOUD_AIR * 2;
    const h = size * 1.15 + CLOUD_AIR;
    const fits = (x: number, y: number): boolean => {
      const rect = { x: x - w / 2, y: y - h / 2, w, h };
      if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > box.width || rect.y + rect.h > box.height) return false;
      return placed.every((other) => !hits(rect, other.box));
    };
    const cx = box.width / 2;
    const cy = box.height / 2;
    let x = cx;
    let y = cy;
    if (index > 0) {
      // Each word starts its spiral elsewhere, so neighbours do not queue on one ray.
      let angle = index * 0.9;
      let radius = 0;
      let found = false;
      for (let step = 0; step < 1100 && !found; step++) {
        x = cx + radius * Math.cos(angle);
        y = cy + radius * Math.sin(angle) * 0.72;
        if (fits(x, y)) found = true;
        angle += 0.32;
        radius += 1.3;
      }
      if (!found) continue;
    } else if (!fits(x, y)) {
      continue;
    }
    placed.push({ ...word, size, x, y, box: { x: x - w / 2, y: y - h / 2, w, h } });
  }
  return placed;
}

function hits(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ——— MindMap ———

export interface MindNode {
  readonly label: string;
  readonly children: readonly MindNode[];
}

/** The tree: {label, children} nested, or paths written "Topic/Branch/Leaf". */
export function readMind(value: Value | undefined): MindNode[] {
  interface Draft {
    label: string;
    children: Draft[];
  }
  const draft = (list: Value | undefined): Draft[] => {
    if (!Array.isArray(list)) return [];
    const roots: Draft[] = [];
    for (const item of list) {
      const fields_ = fields(item, "label");
      const label = optionalText(fields_.label) ?? optionalText(fields_.title) ?? "";
      if (Array.isArray(fields_.children)) {
        // A parent without a name only passes its children through.
        if (label === "") roots.push(...draft(fields_.children));
        else roots.push({ label, children: draft(fields_.children) });
      } else if (label.includes("/")) {
        let cursor: Draft[] = roots;
        for (const part of label.split("/").map((part) => part.trim()).filter(Boolean)) {
          let node = cursor.find((entry) => entry.label === part);
          if (node === undefined) {
            node = { label: part, children: [] };
            cursor.push(node);
          }
          cursor = node.children;
        }
      } else if (label !== "") {
        roots.push({ label, children: [] });
      }
    }
    return roots;
  };
  const freeze = (node: Draft): MindNode => ({ label: node.label, children: node.children.map(freeze) });
  return draft(value).map(freeze);
}

/** How deep and how many: past these a mind map stops reading. */
export const MIND_LIMITS = { depth: 4, nodes: 80 } as const;

/** How many nodes a tree holds and how deep it goes. */
export function mindSize(roots: readonly MindNode[]): { readonly nodes: number; readonly depth: number } {
  const walk = (node: MindNode, depth: number): { nodes: number; depth: number } => {
    const below = node.children.map((child) => walk(child, depth + 1));
    return { nodes: 1 + below.reduce((sum, part) => sum + part.nodes, 0), depth: Math.max(depth, ...below.map((part) => part.depth)) };
  };
  const parts = roots.map((root) => walk(root, 1));
  return { nodes: parts.reduce((sum, part) => sum + part.nodes, 0), depth: Math.max(0, ...parts.map((part) => part.depth)) };
}

export interface MindSpot {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
  /** Which top branch the node is under; -1 for a root. */
  readonly branch: number;
}

export interface MindEdge {
  readonly from: MindSpot;
  readonly to: MindSpot;
}

/**
 * A tree laid out left to right: each leaf on its own row, a parent at the
 * middle of its children, a column per depth as wide as its longest label.
 * Text widths come from `widthOf`, since only a page can measure them.
 */
export function mindLayout(
  roots: readonly MindNode[],
  widthOf: (label: string, depth: number) => number,
  rowHeight = 30,
): { readonly nodes: readonly MindSpot[]; readonly edges: readonly MindEdge[]; readonly width: number; readonly height: number } {
  const nodes: (Omit<MindSpot, "x" | "y"> & { x: number; y: number; row: number })[] = [];
  const edges: [number, number][] = [];
  const columns: number[] = [];
  let rows = 0;
  const walk = (node: MindNode, depth: number, branch: number, parent: number | null): void => {
    const index = nodes.length;
    const width = widthOf(node.label, depth);
    columns[depth] = Math.max(columns[depth] ?? 0, width);
    nodes.push({ label: node.label, width, depth, branch, x: 0, y: 0, row: 0 });
    if (parent !== null) edges.push([parent, index]);
    if (node.children.length === 0) {
      nodes[index]!.row = rows++;
      return;
    }
    for (const child of node.children) walk(child, depth + 1, depth === 0 ? nodes.length : branch, index);
    const first = nodes[index + 1]!.row;
    const last = nodes[nodes.length - 1]!.row;
    nodes[index]!.row = (first + last) / 2;
  };
  for (const root of roots) walk(root, 0, -1, null);
  if (nodes.length === 0) return { nodes: [], edges: [], width: 0, height: 0 };
  const gap = 56;
  const starts: number[] = [];
  for (const [depth, width] of columns.entries()) starts[depth] = depth === 0 ? 0 : starts[depth - 1]! + columns[depth - 1]! + gap;
  const spots: MindSpot[] = nodes.map((node) => ({ ...node, x: starts[node.depth]!, y: node.row * rowHeight + rowHeight / 2 }));
  return {
    nodes: spots,
    edges: edges.map(([from, to]) => ({ from: spots[from]!, to: spots[to]! })),
    width: starts[columns.length - 1]! + columns[columns.length - 1]!,
    height: rows * rowHeight,
  };
}

// ——— Sankey ———

export interface Flow {
  readonly from: string;
  readonly to: string;
  readonly value: number;
}

/** The links with positive values; a value that is not a number is reported against its link. */
export function readFlows(value: Value | undefined): Read<Flow> {
  if (!Array.isArray(value)) return { items: [], problem: null };
  const items: Flow[] = [];
  for (const [index, item] of value.entries()) {
    const fields_ = fields(item, "from");
    const from = optionalText(fields_.from) ?? "";
    const to = optionalText(fields_.to) ?? "";
    const amount = numeric(fields_.value);
    if (from === "" || to === "") return { items: [], problem: `Sankey link ${index + 1} needs a from and a to` };
    if (amount === null || amount <= 0) return { items: [], problem: `Sankey needs a value above 0 on ${from} → ${to}: got ${String(fields_.value)}` };
    items.push({ from, to, value: amount });
  }
  return { items, problem: null };
}

export interface SankeyNode {
  readonly name: string;
  readonly column: number;
  readonly x: number;
  readonly y0: number;
  readonly y1: number;
  /** Its place among all the nodes; picks its colour. */
  readonly index: number;
}

export interface SankeyLink {
  readonly from: string;
  readonly to: string;
  readonly value: number;
  /** A ribbon: thick as the value at its source and at its target, which may differ by a column's scale. */
  readonly path: string;
  /** Its thickness at the source and at the target, in px. */
  readonly thick: readonly [number, number];
  readonly color: number;
}

/**
 * A flow drawn as stacked ribbons: stages go into columns by the length of
 * their longest chain from a source, each column is scaled to the stages it
 * stacks, a
 * node is as tall as the larger of what enters and leaves it, and links leave
 * and arrive in the order of the nodes they connect.
 */
export function sankeyLayout(
  flows: readonly Flow[],
  box: { readonly width: number; readonly height: number },
  nodeWidth = 10,
  pad = 14,
): { readonly nodes: readonly SankeyNode[]; readonly links: readonly SankeyLink[]; readonly columns: number } {
  const names: string[] = [];
  for (const flow of flows) for (const name of [flow.from, flow.to]) if (!names.includes(name)) names.push(name);
  const at = new Map(names.map((name, index) => [name, index]));
  const column = new Array<number>(names.length).fill(0);
  // A stage sits one column past the longest chain that feeds it. The link that
  // closes a loop places nothing further, so a cycle lays out as a line with
  // one ribbon running back.
  {
    const known = new Map<string, number>();
    const visiting = new Set<string>();
    const depthOf = (name: string): number => {
      const done = known.get(name);
      if (done !== undefined) return done;
      if (visiting.has(name)) return 0;
      visiting.add(name);
      let depth = 0;
      for (const flow of flows) {
        if (flow.to !== name || visiting.has(flow.from)) continue;
        depth = Math.max(depth, depthOf(flow.from) + 1);
      }
      visiting.delete(name);
      known.set(name, depth);
      return depth;
    };
    for (const [index, name] of names.entries()) column[index] = depthOf(name);
  }
  const columns = Math.max(1, ...column) + 1;
  const indexes = names.map((_, index) => index);
  // The order within a column follows the order of what feeds it, so links cross less; a stage nothing feeds comes last.
  const place = new Map<number, number>();
  for (let depth = 0; depth < columns; depth++) {
    const fed = (index: number): number => {
      const positions = flows.filter((flow) => flow.to === names[index]).map((flow) => place.get(at.get(flow.from)!) ?? 0);
      return positions.length === 0 ? Number.POSITIVE_INFINITY : positions.reduce((sum, value) => sum + value, 0) / positions.length;
    };
    indexes.filter((index) => column[index] === depth)
      .sort((a, b) => fed(a) - fed(b) || a - b)
      .forEach((index, position) => place.set(index, position));
  }
  // Each column is scaled so its stages, stacked, fit the height: by the sum of what passes through them.
  const enters = new Array<number>(names.length).fill(0);
  const leaves = new Array<number>(names.length).fill(0);
  for (const flow of flows) {
    leaves[at.get(flow.from)!]! += flow.value;
    enters[at.get(flow.to)!]! += flow.value;
  }
  const scale = new Array<number>(columns).fill(1);
  for (let depth = 0; depth < columns; depth++) {
    const members = indexes.filter((index) => column[index] === depth);
    const flow_ = members.reduce((sum, index) => sum + Math.max(enters[index]!, leaves[index]!), 0);
    scale[depth] = flow_ > 0 ? Math.max(1, box.height - pad * Math.max(0, members.length - 1)) / flow_ : 1;
  }
  const y0 = new Array<number>(names.length).fill(0);
  for (let depth = 0; depth < columns; depth++) {
    let y = 0;
    for (const index of indexes.filter((index) => column[index] === depth).sort((a, b) => place.get(a)! - place.get(b)!)) {
      y0[index] = y;
      y += Math.max(enters[index]!, leaves[index]!) * scale[depth]! + pad;
    }
  }
  const nodes: SankeyNode[] = names.map((name, index) => ({
    name,
    column: column[index]!,
    x: columns === 1 ? 0 : (column[index]! * (box.width - nodeWidth)) / (columns - 1),
    y0: y0[index]!,
    y1: y0[index]! + Math.max(enters[index]!, leaves[index]!) * scale[column[index]!]!,
    index,
  }));
  const byName = new Map(nodes.map((node) => [node.name, node]));
  const out = new Map(names.map((name) => [name, 0]));
  const into = new Map(names.map((name) => [name, 0]));
  const links = flows.map((flow) => {
    const source = byName.get(flow.from)!;
    const target = byName.get(flow.to)!;
    const x0 = source.x + nodeWidth;
    const y0 = source.y0 + out.get(flow.from)!;
    const y1 = target.y0 + into.get(flow.to)!;
    const s = flow.value * scale[source.column]!;
    const t = flow.value * scale[target.column]!;
    out.set(flow.from, out.get(flow.from)! + s);
    into.set(flow.to, into.get(flow.to)! + t);
    const middle = (x0 + target.x) / 2;
    const path = `M${n(x0)},${n(y0)} C${n(middle)},${n(y0)} ${n(middle)},${n(y1)} ${n(target.x)},${n(y1)} L${n(target.x)},${n(y1 + t)} C${n(middle)},${n(y1 + t)} ${n(middle)},${n(y0 + s)} ${n(x0)},${n(y0 + s)} Z`;
    return { from: flow.from, to: flow.to, value: flow.value, path, thick: [n(s), n(t)] as const, color: source.index };
  });
  return { nodes, links, columns };
}

/** Labels' centres pushed apart to stand at least `gap` apart; the first stays where it is. */
export function spreadRows(centres: readonly number[], gap: number): number[] {
  const out: number[] = [];
  for (const [index, centre] of centres.entries()) out.push(index === 0 ? centre : Math.max(centre, out[index - 1]! + gap));
  return out;
}

const n = (value: number): number => Math.round(value * 100) / 100;

// ——— Fishbone ———

export interface Bone {
  readonly label: string;
  readonly causes: readonly string[];
  readonly above: boolean;
  /** In hundredths of the drawing, from its top-left corner. */
  readonly footX: number;
  readonly endX: number;
  readonly endY: number;
  readonly ticks: readonly { readonly x: number; readonly y: number }[];
}

/** The drawing's fixed parts, in hundredths: the spine, the head, the far a bone reaches. */
export const FISH = { spineY: 50, spineFrom: 3, headX: 82, headTop: 37, headBottom: 63, boneReach: 13, boneEndY: 10 } as const;

export const BONE_LIMITS = { categories: 6, causes: 4 } as const;

/** The causes on the spine: at most six categories, alternately above and below it, each leaning back toward the tail. */
export function fishbone(value: Value | undefined): Bone[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, BONE_LIMITS.categories).map((item, index, all) => {
    const fields_ = fields(item, "label");
    const above = index % 2 === 0;
    const footX = FISH.spineFrom + 7 + ((index + 0.5) * (FISH.headX - FISH.spineFrom - 14)) / all.length;
    const endX = footX - FISH.boneReach;
    const endY = above ? FISH.boneEndY : 100 - FISH.boneEndY;
    const causes = Array.isArray(fields_.causes) ? fields_.causes.map(text).filter(Boolean).slice(0, BONE_LIMITS.causes) : [];
    return {
      label: optionalText(fields_.label) ?? `Cause ${index + 1}`,
      causes,
      above,
      footX,
      endX,
      endY,
      ticks: causes.map((_, k) => {
        const t = 0.3 + k * 0.17;
        return { x: footX + t * (endX - footX), y: FISH.spineY + t * (endY - FISH.spineY) };
      }),
    };
  });
}
