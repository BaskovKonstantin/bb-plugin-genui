import { describe, expect, it } from "vitest";
import { ACTIONS, COMPONENTS, type CatalogComponentSpec } from "./core/catalog";
import { collectLoads, compile, dataKey, evaluate, formatDiagnostics, initialState, type LoadedData } from "./core";
import {
  AGENT_INSTRUCTIONS,
  AGENT_INSTRUCTIONS_WEB_OFF,
  CODE_WORK_INSTRUCTIONS,
  UI_REFERENCE,
  UI_REFERENCE_MORE,
  UI_REFERENCE_WIDE,
  WIDE_SECTION_MAX_CHARS,
  WEB_LOOKUPS_OFF,
} from "./instructions";

describe("agent instructions", () => {
  // BB refuses a tool whose instructions pass 4096 characters (the plugin then
  // fails to load); a section the plugin configures or contributes it trims
  // at 32,768 (WIDE_SECTION_MAX_CHARS).
  it("fit BB's caps: 4096 characters for a tool's instructions, more for a contributed section", () => {
    expect(UI_REFERENCE.length).toBeLessThanOrEqual(4096);
    expect(UI_REFERENCE_MORE.length).toBeLessThanOrEqual(4096);
    for (const section of [AGENT_INSTRUCTIONS, AGENT_INSTRUCTIONS_WEB_OFF, CODE_WORK_INSTRUCTIONS, UI_REFERENCE_WIDE]) {
      expect(section.length, section.slice(0, 40)).toBeLessThanOrEqual(WIDE_SECTION_MAX_CHARS);
    }
    // Both contributed sections travel as one string, under one cap.
    expect(`${CODE_WORK_INSTRUCTIONS}\n\n${UI_REFERENCE_WIDE}`.length).toBeLessThanOrEqual(WIDE_SECTION_MAX_CHARS);
  });

  // A replace that silently matches nothing would keep teaching Map while lookups are off.
  it("swap the Map example for the off note while web lookups are off", () => {
    expect(AGENT_INSTRUCTIONS_WEB_OFF).toContain(WEB_LOOKUPS_OFF);
    expect(AGENT_INSTRUCTIONS_WEB_OFF).not.toContain("Map(");
  });

  // The Evidence group's signatures ride on the code-work section, which every session that gets the references also gets.
  it("list every component and action the parser accepts", () => {
    const reference = `${UI_REFERENCE}\n${UI_REFERENCE_MORE}\n${UI_REFERENCE_WIDE}\n${CODE_WORK_INSTRUCTIONS}`;
    for (const name of [...Object.keys(COMPONENTS), ...Object.keys(ACTIONS)]) {
      expect(reference, name).toContain(`${name}(`);
    }
  });

  // The wide section teaches by example: each must compile and render without errors.
  it("compile every worked example the wide reference shows", () => {
    for (const name of Object.keys(COMPONENTS) as (keyof typeof COMPONENTS)[]) {
      const spec: CatalogComponentSpec = COMPONENTS[name];
      const example = spec.example;
      if (example === undefined) continue;
      const compiled = compile(example);
      expect(formatDiagnostics(compiled.diagnostics), example).toBe("");
      const { diagnostics } = evaluate(compiled.program!, initialState(compiled.program!), new Map());
      expect(diagnostics, example).toEqual([]);
    }
  });

  it("carry examples that compile and render without errors", () => {
    const examples = [...`${AGENT_INSTRUCTIONS}\n${CODE_WORK_INSTRUCTIONS}`.matchAll(/```ui\n([\s\S]*?)\n```/g)].map((match) => match[1]);
    expect(examples.length).toBeGreaterThan(3);
    for (const example of examples) {
      const compiled = compile(example);
      expect(formatDiagnostics(compiled.diagnostics), example).toBe("");
      const program = compiled.program!;
      // Example paths are illustrative: each Load reads as an empty report.
      const data = new Map<string, LoadedData>(collectLoads(program).map((request) => [dataKey(request), { ok: true, value: [] }]));
      const { diagnostics } = evaluate(program, initialState(program, data), data);
      expect(diagnostics, example).toEqual([]);
    }
  });
});
