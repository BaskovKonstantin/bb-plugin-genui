import { describe, expect, it } from "vitest";
import {
  DISC_RADIUS,
  HUB_BASELINES,
  HUB_RADIUS,
  HUB_LINE,
  RING,
  RING_CENTER,
  SPOKE_RADIUS,
  SPOKE_SIZE,
  arcPath,
  arcSpans,
  arrowHead,
  hubLines,
  loopArrow,
  loopGap,
  loopStroke,
  polar,
  pyramidSize,
  readItems,
  readType,
  tierDisc,
  tierDiscY,
  tierOpacity,
  tierPoints,
} from "./conceptMath";

const degreesOf = (px: number): number => ((px / RING.radius) * 180) / Math.PI;

describe("Concept: the loop's ring", () => {
  it("gives each arc an equal clockwise span from 12 o'clock, with a gap between neighbours", () => {
    expect(arcSpans(4)).toEqual([
      { from: 9, to: 81 },
      { from: 99, to: 171 },
      { from: 189, to: 261 },
      { from: 279, to: 351 },
    ]);
    expect(loopGap(4)).toBe(18);
  });

  it("closes a single item into a whole turn", () => {
    expect(arcSpans(1)).toEqual([{ from: 0, to: 360 }]);
    expect(loopGap(1)).toBe(0);
    expect(arcSpans(0)).toEqual([{ from: 0, to: 360 }]);
  });

  it("keeps the gap between 10 and 22 degrees however many items there are, and narrows the arcs where it is tight", () => {
    expect(loopGap(2)).toBe(22);
    expect(loopGap(20)).toBe(10);
    expect(loopStroke(18)).toBe(12);
    expect(loopStroke(10)).toBe(9);
  });

  it("draws an arc from its first point, clockwise, in halves that end where a full turn started", () => {
    expect(arcPath(96, 96, 60, 0, 90)).toBe("M96,36 A60,60 0 0 1 138.43,53.57 A60,60 0 0 1 156,96");
    const turn = arcPath(96, 96, 60, 0, 360);
    expect(turn.startsWith("M96,36 A60,60 0 0 1 96,156 A60,60 0 0 1 ")).toBe(true);
    expect(turn.endsWith("96,36")).toBe(true);
  });

  it("places 12 o'clock on top and goes clockwise", () => {
    expect(polar(0, 0, 10, 0)).toEqual([0, -10]);
    expect(polar(0, 0, 10, 90)).toEqual([10, 0]);
    expect(polar(0, 0, 10, 180)).toEqual([0, 10]);
  });

  it("draws an arrow whose tip stops short of the next arc, for every count", () => {
    for (let count = 2; count <= 24; count++) {
      const gap = loopGap(count);
      const arrow = loopArrow(RING.radius, gap);
      expect(arrow, `${count} items`).toBeGreaterThanOrEqual(5);
      expect(arrow, `${count} items`).toBeLessThanOrEqual(13);
      expect(degreesOf(arrow), `${count} items`).toBeLessThan(gap);
    }
  });

  it("writes an arrowhead wider than its stroke, pointing clockwise", () => {
    const [tipX, tipY] = polar(RING_CENTER, RING_CENTER, RING.radius, 90 + degreesOf(10));
    expect(tipY).toBeGreaterThan(RING_CENTER);
    expect(arrowHead(RING_CENTER, RING_CENTER, RING.radius, 90, 10, 12)).toBe(`M${tipX},${tipY} L165,96 L147,96 Z`);
    // A thin stroke still gets a head it can read as one.
    expect(arrowHead(RING_CENTER, RING_CENTER, RING.radius, 90, 5, 9)).toBe(`M${polar(96, 96, 60, 90 + degreesOf(5)).join(",")} L162.75,96 L149.25,96 Z`);
  });

  it("keeps every disc and part inside the ring's box, and the spokes clear of the hub", () => {
    expect(RING_CENTER - DISC_RADIUS - 9).toBeGreaterThanOrEqual(0);
    expect(RING_CENTER + DISC_RADIUS + 9).toBeLessThanOrEqual(RING.size);
    expect(RING_CENTER + SPOKE_RADIUS + SPOKE_SIZE).toBeLessThanOrEqual(RING.size);
    expect(HUB_RADIUS + 3).toBeLessThan(SPOKE_RADIUS - SPOKE_SIZE);
  });
});

describe("Concept: the pyramid", () => {
  it("numbers its tiers on discs that fit inside the narrowest part they sit in", () => {
    for (let count = 2; count <= 8; count++) {
      const [width, height] = pyramidSize(count);
      const disc = tierDisc(count);
      const apexHeight = height / count;
      // The apex tier is a triangle: its width grows linearly from its point.
      const widthAtDisc = (width / count) * (tierDiscY(count, 0, height) / apexHeight);
      expect(disc * 2, `${count} tiers`).toBeLessThanOrEqual(widthAtDisc + 1);
    }
  });

  it("draws the apex as a point at the top middle and the base across the full width", () => {
    expect(tierPoints(3, 0, 120, 90)).toBe("60,0 60,0 80,29 40,29");
    expect(tierPoints(3, 2, 120, 90)).toBe("20,61 100,61 120,89 0,89");
  });

  it("thins toward the base unless there is only one tier", () => {
    expect(tierOpacity(0, 4)).toBeGreaterThan(tierOpacity(3, 4));
    expect(tierOpacity(0, 1)).toBe(0.9);
  });
});

describe("Concept: reading its arguments", () => {
  it("reads items, taking a bare string as a title and no detail as none", () => {
    expect(readItems([{ title: "Build", detail: "On merge" }, "Ship", { title: "Learn", tone: "info" }, { title: "X", tone: "bogus" }])).toEqual([
      { title: "Build", detail: "On merge", tone: "neutral" },
      { title: "Ship", detail: "", tone: "neutral" },
      { title: "Learn", detail: "", tone: "info" },
      { title: "X", detail: "", tone: "neutral" },
    ]);
    expect(readItems("Build")).toEqual([]);
    expect(readItems(undefined)).toEqual([]);
  });

  it("falls back to a loop for a type the catalog does not name", () => {
    expect(readType("layers")).toBe("layers");
    expect(readType("wheel")).toBe("cycle");
    expect(readType(undefined)).toBe("cycle");
  });
});

describe("Concept: the hub's name", () => {
  it("breaks on its spaces into lines that fit the disc", () => {
    expect(hubLines("BB gateway")).toEqual(["BB gateway"]);
    expect(hubLines("Customer Data Platform")).toEqual(["Customer", "Data", "Platform"]);
    expect(hubLines("   ")).toEqual([]);
  });

  it("keeps at most three lines, each inside the disc, and marks what it had to cut", () => {
    for (const title of ["Supercalifragilistic", "One two three four five six seven eight", "Платформа непрерывной поставки"]) {
      const lines = hubLines(title);
      expect(lines.length, title).toBeLessThanOrEqual(3);
      for (const line of lines) expect(line.length, title).toBeLessThanOrEqual(HUB_LINE);
    }
    expect(hubLines("Supercalifragilistic")).toEqual(["Supercali…"]);
    expect(hubLines("One two three four five six seven eight")).toEqual(["One two", "three four", "five six…"]);
    expect(hubLines("Платформа непрерывной поставки")).toEqual(["Платформа", "непрерывн…", "поставки"]);
  });

  it("has a baseline for every line it can draw", () => {
    for (const count of [1, 2, 3]) expect(HUB_BASELINES[count]).toHaveLength(count);
  });
});
