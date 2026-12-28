import { describe, expect, it } from "vitest";
import {
  BUBBLE,
  EVEN_BUBBLE,
  LABEL_HEIGHT,
  axisName,
  bubbleRadius,
  domain,
  labelWidth,
  niceBound,
  placeLabels,
  readPoints,
  type Placed,
  type Box,
} from "./quadrantMath";

describe("Quadrant: reading its items", () => {
  it("reads a label with its two numbers, its size only when it has one, and its tone", () => {
    expect(
      readPoints([
        { label: "Slow cold start", x: 6, y: 9, size: 40 },
        { name: "Typo", x: 1, y: 1, size: 0, tone: "bad" },
        { title: "Flaky test", x: 2, y: 8, tone: "bogus" },
      ]),
    ).toEqual({
      problem: null,
      points: [
        { label: "Slow cold start", x: 6, y: 9, size: 40, tone: "neutral" },
        { label: "Typo", x: 1, y: 1, size: null, tone: "bad" },
        { label: "Flaky test", x: 2, y: 8, size: null, tone: "neutral" },
      ],
    });
  });

  it("names an item that carries no label", () => {
    expect(readPoints([{ x: 1, y: 2 }, { x: 3, y: 4 }]).points.map((point) => point.label)).toEqual(["item 1", "item 2"]);
  });

  it("reads a quoted coordinate as the number it holds", () => {
    expect(readPoints([{ label: "A", x: "6", y: " 9 " }, { label: "B", x: "2.5", y: "1e2" }]).points.map((point) => [point.x, point.y])).toEqual([
      [6, 9],
      [2.5, 100],
    ]);
  });

  it("reports the first item whose x or y is not a number, by its label and in its own terms", () => {
    expect(readPoints([{ label: "A", x: 1, y: 2 }, { label: "B", x: "high", y: 4 }]).problem).toBe(
      'Quadrant needs a numeric x and y on B: got x "high", y 4',
    );
    expect(readPoints([{ label: "C", x: 1 }]).problem).toBe("Quadrant needs a numeric x and y on C: got x 1, y undefined");
    expect(readPoints([{ label: "D", x: NaN, y: Infinity }]).problem).toBe("Quadrant needs a numeric x and y on D: got x NaN, y Infinity");
  });

  it("reads nothing as nothing, not as a problem", () => {
    expect(readPoints(undefined)).toEqual({ points: [], problem: null });
    expect(readPoints("A, B")).toEqual({ points: [], problem: null });
  });
});

describe("Quadrant: its axes", () => {
  it("takes an axis name without the arrows a caller adds, since the drawing has its own", () => {
    // As a model wrote it the first time it used the component unprompted.
    expect(axisName("Усилие →")).toBe("Усилие");
    expect(axisName("  ↑ Влияние ↓")).toBe("Влияние");
    expect(axisName("→")).toBe("");
    // Angle brackets are not arrows: a name keeps them.
    expect(axisName("A < B > C")).toBe("A < B > C");
  });

  it("ends each axis at the round number at or above the data", () => {
    expect([0.3, 1, 3, 5, 7, 80, 100, 600, 1000, 2500].map(niceBound)).toEqual([0.5, 1, 5, 5, 10, 100, 100, 1000, 1000, 5000]);
    expect(niceBound(0)).toBe(1);
    expect(niceBound(Number.NaN)).toBe(1);
  });

  it("runs from 0, so the crosshair is the middle of a round range", () => {
    expect(domain([1, 2, 3, 4, 5])).toEqual({ low: 0, high: 5 });
    expect(domain([10, 40, 95])).toEqual({ low: 0, high: 100 });
    expect(domain([])).toEqual({ low: 0, high: 1 });
  });

  it("runs the same distance below 0 once an item is negative", () => {
    expect(domain([-3, 2, 8])).toEqual({ low: -10, high: 10 });
    expect(domain([-80, 30])).toEqual({ low: -100, high: 100 });
  });

  it("draws alike bubbles of one size, and others by their share of the largest", () => {
    expect(bubbleRadius(null, 0)).toBe(EVEN_BUBBLE);
    expect(bubbleRadius(40, 40)).toBe(15);
    expect(bubbleRadius(10, 40)).toBeCloseTo(4 + 11 * 0.5);
    expect(bubbleRadius(4000, 40)).toBe(BUBBLE.max);
    expect(bubbleRadius(0.0001, 40)).toBe(BUBBLE.min);
  });
});

describe("Quadrant: where the labels go", () => {
  const frame = { x: 36, y: 24, w: 400, h: 236 };
  const at = (x: number, y: number, label = "Item"): Placed => ({ x, y, r: EVEN_BUBBLE, label });

  it("puts a label to the right of its bubble, clear of it", () => {
    const [label] = placeLabels([at(100, 100)], frame);
    expect(label!.anchor).toBe("start");
    expect(label!.x).toBeGreaterThan(100 + EVEN_BUBBLE);
    expect(label!.y + LABEL_HEIGHT / 2).toBeCloseTo(100);
  });

  it("puts it on the left when the right would leave the frame", () => {
    const [label] = placeLabels([at(frame.x + frame.w - 30, 100, "A rather long label")], frame);
    expect(label!.anchor).toBe("end");
    expect(label!.x).toBeLessThan(frame.x + frame.w - 30);
    expect(label!.x + label!.w).toBeLessThanOrEqual(frame.x + frame.w);
  });

  it("keeps labels off each other and off the other bubbles", () => {
    const items = [
      at(100, 80, "First"),
      at(100, 86, "Second"),
      at(112, 83, "Third"),
      at(300, 200, "Fourth"),
      at(290, 190, "Fifth"),
    ];
    const labels = placeLabels(items, frame);
    const boxes = labels.map((label) => label!);
    const overlaps = (a: Box, b: Box): boolean =>
      Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) + 0.5 && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y) + 0.5;
    for (const [i, a] of boxes.entries()) {
      expect(a.x, `label ${i} inside on the left`).toBeGreaterThanOrEqual(frame.x);
      expect(a.x + a.w, `label ${i} inside on the right`).toBeLessThanOrEqual(frame.x + frame.w);
      for (const [j, b] of boxes.entries()) {
        if (i !== j) expect(overlaps(a, b), `labels ${i} and ${j}`).toBe(false);
      }
      // Clear of every bubble but its own.
      for (const [j, item] of items.entries()) {
        if (i === j) continue;
        const bubble = { x: item.x - item.r, y: item.y - item.r, w: item.r * 2, h: item.r * 2 };
        expect(overlaps(a, bubble), `label ${i} over bubble ${j}`).toBe(false);
      }
    }
  });

  it("keeps a label whole for a bubble in a corner of the frame, clear of the bubble", () => {
    const corners = [
      [frame.x, frame.y],
      [frame.x + frame.w, frame.y],
      [frame.x, frame.y + frame.h],
      [frame.x + frame.w, frame.y + frame.h],
    ] as const;
    for (const [x, y] of corners) {
      const label = placeLabels([at(x, y, "Corner")], frame)[0]!;
      expect(label.x, `${x},${y} left`).toBeGreaterThanOrEqual(frame.x);
      expect(label.y, `${x},${y} top`).toBeGreaterThanOrEqual(frame.y);
      expect(label.x + label.w, `${x},${y} right`).toBeLessThanOrEqual(frame.x + frame.w);
      expect(label.y + label.h, `${x},${y} bottom`).toBeLessThanOrEqual(frame.y + frame.h);
      const overBubble =
        Math.min(label.x + label.w, x + EVEN_BUBBLE) > Math.max(label.x, x - EVEN_BUBBLE) &&
        Math.min(label.y + label.h, y + EVEN_BUBBLE) > Math.max(label.y, y - EVEN_BUBBLE);
      expect(overBubble, `${x},${y} clear of its bubble`).toBe(false);
    }
  });

  it("still places a label when nothing is clear, rather than dropping it", () => {
    const crowded = Array.from({ length: 12 }, (_, index) => at(frame.x + 20 + index * 2, frame.y + 20 + index, `Item ${index + 1}`));
    const labels = placeLabels(crowded, frame);
    expect(labels).toHaveLength(12);
    expect(labels.every((label) => label !== undefined)).toBe(true);
  });

  it("measures a label wider for wide characters", () => {
    expect(labelWidth("Effort")).toBeGreaterThan(14);
    expect(labelWidth(" Effort")).toBe(labelWidth("Effort") + 6.4);
    expect(labelWidth("Усилия")).toBe(46.4);
    expect(labelWidth("努力")).toBe(24);
    expect(labelWidth("Ef")).toBe(16);
  });
});
