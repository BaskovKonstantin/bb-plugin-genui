import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState } from "./index";
import type { UiNode } from "./types";

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function toneOf(src: string): { tone: unknown; runtime: string[] } {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const { roots, diagnostics: runtime } = evaluate(program!, initialState(program!));
  expect(runtime.filter((d) => d.severity === "error"), src).toHaveLength(0);
  return { tone: (roots[0] as UiNode).props.tone, runtime: runtime.map((d) => d.message) };
}

describe("a tone the catalog does not name", () => {
  it("reads as the status colour it plainly means, with a warning", () => {
    const table: Record<string, string> = { success: "good", error: "bad", warning: "warn", note: "info", muted: "neutral", Danger: "bad", failed: "bad" };
    for (const [written, read] of Object.entries(table)) {
      const src = `Badge("статус", tone: "${written}")`;
      expect(toneOf(src).tone, src).toBe(read);
      expect(warnings(src)[0], src).toBe(`\`Badge\` tone "${written}" is not one of neutral, good, warn, bad, info; read as ${read}`);
    }
  });

  it("reads a positional tone too, and keeps the rest of the block", () => {
    const src = 'Card("Модели", [\n  Table({columns: ["Модель"], rows: [["GLM-5.3-flash"]]}),\n  Text("Практика: штурм → Opus; фоновая рутина → GLM-flash.", "muted")\n])';
    const { program, diagnostics } = compile(src);
    expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
    const roots = evaluate(program!, initialState(program!)).roots;
    const kids = roots[0]!.props.children as UiNode[];
    expect(kids.map((node) => node.type)).toEqual(["Table", "Text"]);
    expect(kids[1]?.props.tone).toBe("neutral");
  });

  it("reads a computed tone at evaluation time the same way", () => {
    const { tone, runtime } = toneOf('$t = "success"\nBadge("ok", tone: $t)');
    expect(tone).toBe("good");
    expect(runtime.some((w) => w.includes('tone "success" is not one of') && w.includes("read as good"))).toBe(true);
  });

  it("leaves the five tones alone", () => {
    for (const tone of ["neutral", "good", "warn", "bad", "info"]) {
      expect(warnings(`Badge("x", tone: "${tone}")`)).toHaveLength(0);
      expect(toneOf(`Badge("x", tone: "${tone}")`).tone).toBe(tone);
    }
  });

  it("still fails other enums that are not tones", () => {
    expect(errors('Button("x", variant: "danger")').length).toBeGreaterThanOrEqual(1);
    expect(errors('Chart("bars", ["a"], [1])').length).toBeGreaterThanOrEqual(1);
  });
});
