import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState, specToMarkdown } from "./index";
import type { UiNode } from "./types";

function chart(src: string): { props: Record<string, unknown>; warnings: string[] } {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const { roots, diagnostics: runtime } = evaluate(program!, initialState(program!));
  expect(runtime.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const node = roots[0]!;
  expect(node.type, src).toBe("Chart");
  return { props: node.props as Record<string, unknown>, warnings: runtime.map((d) => d.message) };
}

describe("Chart series written as {name, values} records", () => {
  it("reads a list of records over state the spec maps", () => {
    const src = '$dec = [["6 декабря", 214], ["20 декабря", 52]]\nChart("bar", labels: $dec.map(x => x[0]), series: [{name: "Счетов в день", values: $dec.map(x => x[1])}], unit: "шт")';
    const { props, warnings } = chart(src);
    expect(props.series).toEqual({ "Счетов в день": [214, 52] });
    expect(props.labels).toEqual(["6 декабря", "20 декабря"]);
    expect(warnings.some((w) => w.includes("written as {name, values} records"))).toBe(true);
  });

  it("reads literal records, with a tone and a null tone", () => {
    const { props } = chart('Chart("bar", ["11→13 ноя", "12→14 ноя"], series: [{name: "₽ на двоих", values: [50020, 51032], tone: null}, {name: "₽ на гостя", values: [25010, 25516], tone: "good"}])');
    expect(props.series).toEqual({ "₽ на двоих": [50020, 51032], "₽ на гостя": { values: [25010, 25516], tone: "good" } });
  });

  it("reads a single record, an unnamed one, and tells two of the same name apart", () => {
    expect(chart('Chart("line", ["a", "b"], series: {name: "Visits", values: [1, 2]})').props.series).toEqual({ Visits: [1, 2] });
    expect(chart('Chart("line", ["a", "b"], series: [{values: [1, 2]}, {values: [3, 4]}])').props.series).toEqual({ "": [1, 2], "Series (2)": [3, 4] });
    expect(chart('Chart("line", ["a", "b"], series: [{name: "Visits", values: [1, 2]}, {name: "Visits", values: [3, 4]}])').props.series).toEqual({ Visits: [1, 2], "Visits (2)": [3, 4] });
  });

  it("keeps the documented forms as they are, without a warning", () => {
    const numbers = chart('Chart("bar", ["a", "b"], series: [1, 2])');
    expect(numbers.props.series).toEqual([1, 2]);
    expect(chart('Chart("bar", ["a", "b"], series: [])').props.series).toEqual([]);
    const named = chart('Chart("line", ["a", "b"], series: {"Визиты": [1, 2], "Продажи": {values: [3, 4], tone: "good"}})');
    expect(named.props.series).toEqual({ Визиты: [1, 2], Продажи: { values: [3, 4], tone: "good" } });
    for (const { warnings } of [numbers, named]) expect(warnings.some((w) => w.includes("{name, values}"))).toBe(false);
  });

  it("still reports series that are none of these shapes", () => {
    for (const src of [
      'Chart("bar", ["a", "b"], series: [[1, 2], [3, 4]])',
      'Chart("bar", ["a", "b"], series: [{name: "x"}])',
      'Chart("bar", ["a", "b"], series: [{name: "x", values: ["a", "b"]}])',
      'Chart("bar", ["a", "b"], series: "x")',
    ]) {
      const { program } = compile(src);
      const node = evaluate(program!, initialState(program!)).roots[0]!;
      expect(node.type, src).toBe("Error");
      expect(node.props.message, src).toMatch(/Chart series needs a list of numbers/);
    }
  });

  it("reads the same in the plain-markdown form", () => {
    const markdown = specToMarkdown('Chart("bar", ["a", "b"], series: [{name: "Visits", values: [1, 2]}])', new Map());
    expect(markdown).toContain("Visits");
  });
});
