import { describe, expect, it } from "vitest";
import {
  BONE_LIMITS,
  FISH,
  MIND_LIMITS,
  cloudLayout,
  fishbone,
  mindLayout,
  readCells,
  readFalls,
  readFlows,
  readMind,
  readWords,
  sankeyLayout,
  type Word,
} from "./shapesMath";

/** A stand-in for a page's text measurement: about 0.55 em a letter. */
const measure = (word: string, size: number): number => word.length * size * 0.55;
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe("FourBox: reading its cells", () => {
  it("reads titles, items and tones, and names a cell that has no title", () => {
    expect(readCells([{ title: "Do", items: ["Ship", "Test"], tone: "good" }, { items: ["Later"] }, "Just a title"]).items).toEqual([
      { title: "Do", items: ["Ship", "Test"], tone: "good" },
      { title: "Cell 2", items: ["Later"], tone: "neutral" },
      { title: "Just a title", items: [], tone: "neutral" },
    ]);
    expect(readCells(undefined).items).toEqual([]);
  });
});

describe("Breakdown: its bars", () => {
  it("moves the running level with each value and stands a total at that level", () => {
    expect(readFalls([{ label: "Plan", value: 100, total: true }, { label: "Ads", value: 40 }, { label: "Refunds", value: -25 }, { label: "Actual", value: 0, total: true }]).items).toEqual([
      { label: "Plan", from: 0, to: 100, kind: "total" },
      { label: "Ads", from: 100, to: 140, kind: "up" },
      { label: "Refunds", from: 140, to: 115, kind: "down" },
      { label: "Actual", from: 0, to: 115, kind: "total" },
    ]);
  });

  it("takes a quoted number and reports one that is not a number, by its label", () => {
    expect(readFalls([{ label: "A", value: "6" }]).items[0]).toMatchObject({ from: 0, to: 6 });
    expect(readFalls([{ label: "A", value: 1 }, { label: "B", value: "lots" }]).problem).toBe("Breakdown needs a number value on B: got lots");
  });
});

describe("WordCloud: words and where they go", () => {
  it("reads the three ways of writing words, heaviest first, and keeps 60", () => {
    expect(readWords([{ word: "b", value: 2 }, { word: "a", value: 9 }, { name: "c", count: 5 }]).items.map((word) => [word.word, word.value])).toEqual([
      ["a", 9],
      ["c", 5],
      ["b", 2],
    ]);
    expect(readWords({ x: 3, y: 8 }).items.map((word) => word.word)).toEqual(["y", "x"]);
    expect(readWords(["p", "q"]).items.map((word) => word.value)).toEqual([1, 1]);
    expect(readWords([{ word: "z", value: 0 }, { word: "ok", value: 1 }]).items.map((word) => word.word)).toEqual(["ok"]);
    expect(readWords(Array.from({ length: 80 }, (_, i) => ({ word: `w${i}`, value: i + 1 }))).items).toHaveLength(60);
  });

  const words: readonly Word[] = Array.from({ length: 24 }, (_, i) => ({ word: `word${i}`, value: 60 - i * 2, tone: "neutral" }));

  it("sizes words by their weight, the heaviest largest, keeps air between them and never leaves the box", () => {
    const box = { width: 640, height: 260 };
    const placed = cloudLayout(words, box, measure);
    expect(placed[0]!.size).toBeGreaterThan(placed[placed.length - 1]!.size);
    expect(placed[0]!.word).toBe("word0");
    for (const [i, a] of placed.entries()) {
      const wa = measure(a.word, a.size);
      const ha = a.size * 1.15;
      expect(a.x - wa / 2, `${a.word} left`).toBeGreaterThanOrEqual(0);
      expect(a.x + wa / 2, `${a.word} right`).toBeLessThanOrEqual(box.width);
      expect(a.y - ha / 2, `${a.word} top`).toBeGreaterThanOrEqual(0);
      expect(a.y + ha / 2, `${a.word} bottom`).toBeLessThanOrEqual(box.height);
      for (const [j, b] of placed.entries()) {
        if (i === j) continue;
        const wb = measure(b.word, b.size);
        // A little air, not just no overlap: neighbours never read as one word.
        expect(
          overlap({ x: a.x - wa / 2 - 2, y: a.y - ha / 2 - 1, w: wa + 4, h: ha + 2 }, { x: b.x - wb / 2 - 2, y: b.y - (b.size * 1.15) / 2 - 1, w: wb + 4, h: b.size * 1.15 + 2 }),
          `${a.word} over ${b.word}`,
        ).toBe(false);
      }
    }
  });

  it("is the same every time, and shows fewer words rather than overlapping ones on a narrow card", () => {
    const wide = cloudLayout(words, { width: 640, height: 260 }, measure);
    expect(cloudLayout(words, { width: 640, height: 260 }, measure)).toEqual(wide);
    const narrow = cloudLayout(words, { width: 160, height: 120 }, measure);
    expect(narrow.length).toBeLessThan(wide.length);
    expect(narrow.length).toBeGreaterThan(0);
    expect(cloudLayout(words, { width: 0, height: 260 }, measure)).toEqual([]);
  });
});

describe("MindMap: the tree and its layout", () => {
  it("reads nested items and paths that share a prefix as one tree", () => {
    expect(readMind([{ label: "Release", children: [{ label: "Build" }, { title: "Test" }] }])).toEqual([
      { label: "Release", children: [{ label: "Build", children: [] }, { label: "Test", children: [] }] },
    ]);
    expect(readMind(["Release/Build/Merge", "Release/Build/Tag", "Release/Test"])).toEqual([
      {
        label: "Release",
        children: [
          { label: "Build", children: [{ label: "Merge", children: [] }, { label: "Tag", children: [] }] },
          { label: "Test", children: [] },
        ],
      },
    ]);
    // A parent with no name only passes its children up.
    expect(readMind([{ children: [{ label: "A" }] }, "B"]).map((node) => node.label)).toEqual(["A", "B"]);
  });

  const tree = readMind(["Root/One/a", "Root/One/b", "Root/One/c", "Root/Two/d"]);

  it("gives each leaf its own row and a parent the middle of its children", () => {
    const { nodes, edges, width, height } = mindLayout(tree, (label) => label.length * 6, 30);
    const byLabel = Object.fromEntries(nodes.map((node) => [node.label, node]));
    expect([byLabel.a!.y, byLabel.b!.y, byLabel.c!.y, byLabel.d!.y]).toEqual([15, 45, 75, 105]);
    expect(byLabel.One!.y).toBe(45);
    expect(byLabel.Root!.y).toBe(75);
    expect(height).toBe(120);
    // A column per depth, as wide as its longest label, with a gap between.
    expect(byLabel.Root!.x).toBe(0);
    expect(byLabel.One!.x).toBe(24 + 56);
    expect(byLabel.a!.x).toBe(24 + 56 + 18 + 56);
    expect(width).toBe(24 + 56 + 18 + 56 + 6);
    expect(edges.map((edge) => `${edge.from.label}>${edge.to.label}`)).toEqual(["Root>One", "One>a", "One>b", "One>c", "Root>Two", "Two>d"]);
    // Each child of the root is its own branch, named by its own place; everything under it carries that number.
    expect(nodes.map((node) => node.branch)).toEqual([-1, 1, 1, 1, 1, 5, 5]);
  });

  it("lays several roots out one under another", () => {
    const { nodes, height } = mindLayout(readMind(["A/x", "A/y", "B/z"]), (label) => label.length * 6, 10);
    expect(nodes.find((node) => node.label === "B")!.y).toBeGreaterThan(nodes.find((node) => node.label === "y")!.y);
    expect(height).toBe(30);
  });

  it("says how deep and how large a mind map may be", () => {
    expect(MIND_LIMITS).toEqual({ depth: 4, nodes: 80 });
    expect(mindLayout([], (label) => label.length).width).toBe(0);
  });
});

describe("Sankey: the flow", () => {
  const flows = [
    { from: "Budget", to: "Team A", value: 60 },
    { from: "Budget", to: "Team B", value: 40 },
    { from: "Team A", to: "Infra", value: 20 },
    { from: "Team A", to: "People", value: 40 },
    { from: "Team B", to: "Infra", value: 30 },
    { from: "Team B", to: "Research", value: 10 },
  ];

  it("reads links and refuses a value that is not a positive number", () => {
    expect(readFlows([{ from: "A", to: "B", value: "3" }]).items).toEqual([{ from: "A", to: "B", value: 3 }]);
    expect(readFlows([{ from: "A", to: "B", value: 0 }]).problem).toBe("Sankey needs a value above 0 on A → B: got 0");
    expect(readFlows([{ to: "B", value: 1 }]).problem).toBe("Sankey link 1 needs a from and a to");
  });

  it("puts each stage a column past whatever feeds it", () => {
    const { nodes, columns } = sankeyLayout(readFlows(flows).items, { width: 600, height: 260 });
    const column = Object.fromEntries(nodes.map((node) => [node.name, node.column]));
    expect(columns).toBe(3);
    expect(column).toEqual({ Budget: 0, "Team A": 1, "Team B": 1, Infra: 2, People: 2, Research: 2 });
    // The leftmost column starts at 0 and the last ends at the right edge.
    expect(Math.min(...nodes.map((node) => node.x))).toBe(0);
    expect(Math.max(...nodes.map((node) => node.x))).toBe(590);
  });

  it("keeps the flow whole: what enters or leaves a stage fills its height exactly", () => {
    const { nodes, links } = sankeyLayout(readFlows(flows).items, { width: 600, height: 260 });
    for (const node of nodes) {
      const out = links.filter((link) => link.from === node.name).reduce((sum, link) => sum + link.thick[0], 0);
      const into = links.filter((link) => link.to === node.name).reduce((sum, link) => sum + link.thick[1], 0);
      expect(Math.max(out, into)).toBeCloseTo(node.y1 - node.y0, 1);
      // Links stack without gaps along each side.
      const outs = links.filter((link) => link.from === node.name);
      if (outs.length > 0) {
        const starts = outs.map((link) => Number(link.path.match(/^M[\d.]+,([\d.]+)/)![1]));
        expect(starts[0]).toBeCloseTo(node.y0, 1);
        expect(starts[starts.length - 1]! + outs[outs.length - 1]!.thick[0]).toBeCloseTo(node.y0 + out, 1);
      }
    }
    // A column's stages stack within the height, not just without overlapping.
    for (const node of nodes) {
      expect(node.y1, `${node.name} inside the height`).toBeLessThanOrEqual(260);
    }
    for (const node of nodes) {
      for (const other of nodes) {
        if (other === node || other.column !== node.column) continue;
        expect(node.y1 <= other.y0 || other.y1 <= node.y0, `${node.name} over ${other.name}`).toBe(true);
      }
    }
    // A stage fed only by the first feeder comes above one both feed, and one fed only by the second comes last: fewer crossings.
    const infra = nodes.find((node) => node.name === "Infra")!;
    const people = nodes.find((node) => node.name === "People")!;
    const research = nodes.find((node) => node.name === "Research")!;
    expect(people.y0).toBeLessThan(infra.y0);
    expect(infra.y0).toBeLessThan(research.y0);
  });

  it("lays a loop out as a line with one ribbon running back, not as stages running off", () => {
    const loop = [
      { from: "A", to: "B", value: 10 },
      { from: "B", to: "C", value: 7 },
      { from: "C", to: "A", value: 2 },
      { from: "A", to: "D", value: 1 },
    ];
    const { nodes, links, columns } = sankeyLayout(readFlows(loop).items, { width: 600, height: 234 });
    const column = Object.fromEntries(nodes.map((node) => [node.name, node.column]));
    expect(columns).toBeLessThanOrEqual(4);
    expect(column).toEqual({ A: 2, B: 0, C: 1, D: 3 });
    for (const node of nodes) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(590);
      expect(node.y1).toBeLessThanOrEqual(234);
    }
    // The closing link runs right to left; the others left to right.
    const back = links.find((link) => link.from === "A" && link.to === "B")!;
    expect(Number(back.path.match(/^M([\d.]+),/)![1])).toBeGreaterThan(Number(back.path.match(/ ([\d.]+),[\d.]+ L/)?.[1] ?? 0));
  });

  it("writes each ribbon as a closed band of two curves and stays whole on a tiny box", () => {
    const { links } = sankeyLayout(readFlows(flows).items, { width: 600, height: 260 });
    expect(links[0]!.path.match(/^M[\d.]+,[\d.]+ C[\d.]+,[\d.]+ [\d.]+,[\d.]+ [\d.]+,[\d.]+ L[\d.]+,[\d.]+ C[\d.]+,[\d.]+ [\d.]+,[\d.]+ [\d.]+,[\d.]+ Z$/)).not.toBeNull();
    const tiny = sankeyLayout(readFlows(flows.slice(0, 2)).items, { width: 120, height: 40 });
    expect(tiny.nodes.every((node) => node.y1 - node.y0 > 0)).toBe(true);
  });
});

describe("Fishbone: the bones", () => {
  it("spreads at most six categories along the spine, alternately above and below it, leaning toward the tail", () => {
    const bones = fishbone(Array.from({ length: 8 }, (_, i) => ({ label: `C${i}`, causes: ["a", "b", "c", "d", "e"] })));
    expect(bones).toHaveLength(BONE_LIMITS.categories);
    expect(bones.map((bone) => bone.above)).toEqual([true, false, true, false, true, false]);
    for (const bone of bones) {
      expect(bone.causes).toHaveLength(BONE_LIMITS.causes);
      expect(bone.footX).toBeGreaterThan(FISH.spineFrom);
      expect(bone.footX).toBeLessThan(FISH.headX);
      expect(bone.endX).toBeGreaterThanOrEqual(0);
      expect(bone.endX).toBeLessThan(bone.footX);
      expect(bone.endY).toBe(bone.above ? FISH.boneEndY : 100 - FISH.boneEndY);
      expect(bone.ticks).toHaveLength(4);
      // Ticks sit on the bone, between its foot and its end.
      for (const tick of bone.ticks) {
        expect(tick.x).toBeGreaterThan(bone.endX);
        expect(tick.x).toBeLessThan(bone.footX);
        expect(tick.y).not.toBe(FISH.spineY);
      }
    }
    const [first, second] = bones;
    expect(second!.footX).toBeGreaterThan(first!.footX);
    expect(fishbone([{ label: "Network", causes: ["No CDN"] }])[0]!.ticks).toHaveLength(1);
    expect(fishbone(undefined)).toEqual([]);
  });
});
