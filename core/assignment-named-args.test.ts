import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState } from "./index";
import type { UiNode } from "./types";

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function root(src: string): UiNode {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const { roots, diagnostics: runtime } = evaluate(program!, initialState(program!));
  expect(runtime.filter((d) => d.severity === "error"), src).toHaveLength(0);
  return roots[0]!;
}

describe("a named argument written as an assignment", () => {
  it("Table(columns = […], rows = […])", () => {
    const src = 'Card("Кто может пользоваться ботом", [\n  Table(\n    columns = ["Кто", "Личка"],\n    rows = [["Ты", "да"]]\n  )\n])';
    const table = (root(src).props.children as UiNode[])[0]!;
    expect(table.type).toBe("Table");
    expect(table.props).toMatchObject({ columns: ["Кто", "Личка"], rows: [["Ты", "да"]] });
    expect(warnings(src)[0]).toBe("a named argument is written `name: value`, not `name = value`; read columns = … as columns: …");
    expect(warnings(src)).toHaveLength(2);
    expect(compile(src).diagnostics.find((d) => d.severity === "warning")).toMatchObject({ line: 3, column: 5 });
  });

  it("after positional arguments: Callout(…, \"info\", title=\"…\")", () => {
    const callout = root('Callout("Откат возможен.", "info", title="Бэкапы в БД")');
    expect(callout.props).toMatchObject({ text: "Откат возможен.", tone: "info", title: "Бэкапы в БД" });
  });

  it("as an object key: Steps([{title = \"a\", status = \"done\"}])", () => {
    const steps = root('Steps([{title = "Первый шаг", status = "done"}, {title: "Второй"}])');
    expect(steps.props.items).toEqual([{ title: "Первый шаг", status: "done" }, { title: "Второй" }]);
  });

  it("keeps the errors of what is still missing, and of comparisons and assignments of statements", () => {
    expect(errors('Table(columns = ["a"])').some((e) => e.includes("is missing `rows`"))).toBe(true);
    expect(warnings('Table(columns = ["a"])')).toHaveLength(1);
    expect(errors('$a = 1\n$b = 2\nText("x" + ($a == $b))')).toHaveLength(0);
    expect(warnings('$a = 1\nText("x" + $a)')).toHaveLength(0);
  });
});
