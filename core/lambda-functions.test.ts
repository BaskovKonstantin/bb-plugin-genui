import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState } from "./index";
import type { UiNode } from "./types";

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function value(src: string): unknown {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const { roots, diagnostics: runtime } = evaluate(program!, initialState(program!));
  expect(runtime.filter((d) => d.severity === "error"), src).toHaveLength(0);
  return roots[0]!.props.text;
}

describe("map(list, f) and its siblings", () => {
  it("read like the methods, with a warning that shows the method spelling", () => {
    expect(value('Text(map([1, 2, 3], x => x * 2).join(","))')).toBe("2,4,6");
    expect(warnings('Text(map([1, 2, 3], x => x * 2).join(","))')).toContain("map(list, f) read; the language spells it list.map(f)");
    expect(value('Text(filter([1, 2, 3, 4], x => x % 2 == 0).join(","))')).toBe("2,4");
    expect(value('$x = find([1, 2, 3], x => x > 1)\nText("" + $x)')).toBe("2");
    expect(value('Text(every([2, 4], x => x % 2 == 0))')).toBe("true");
    expect(value('Text(some([1, 3], x => x % 2 == 0))')).toBe("false");
  });

  it("pass the index as the second parameter, like the methods", () => {
    expect(value('Text(map([10, 20], (x, i) => x + i).join(","))')).toBe("10,21");
  });

  it("work over state and a loaded list, as a Table's rows", () => {
    const src = '$tasks = [{key: "NT-1", title: "Настроить", status: "open"}, {key: "NT-2", title: "Проверить", status: "done"}]\nTable(["Ключ", "Задача", "Статус"], map($tasks, t => [t.key, t.title, t.status ?? "—"]))';
    const { program, diagnostics } = compile(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    const table = evaluate(program!, initialState(program!)).roots[0]!;
    expect(table.props.rows).toEqual([["NT-1", "Настроить", "open"], ["NT-2", "Проверить", "done"]]);
  });

  it("give the components a mapped arrow makes their own keys, as the method does", () => {
    const src = 'Stack(map(["a", "b"], t => Text(t)))';
    const { program } = compile(src);
    const stack = evaluate(program!, initialState(program!)).roots[0]!;
    const keys = (stack.props.children as UiNode[]).map((node) => node.key);
    expect(new Set(keys).size).toBe(2);
  });

  it("keep the errors: a missing function, a wrong arity, a list too long", () => {
    expect(errors('map([1], 3)')[0]).toBe("`map(list, f)` takes a function, as in `x => x.price`");
    expect(errors("map([1])")[0]).toContain("`map` takes 2 arguments: map(list, f)");
    expect(errors('map([1], (a, b, c) => a)')[0]).toBe("`map(list, f)` passes (item, index); use at most 2 parameters");
    const long = `map(range(0, 1200), x => x)`;
    expect(errors(long)).toHaveLength(0);
    const { program } = compile(long);
    expect(evaluate(program!, initialState(program!)).diagnostics.some((d) => d.message.includes("lists are limited to 1000"))).toBe(true);
    expect(evaluate(program!, initialState(program!)).roots[0]?.type).toBe("Error");
  });

  it("leave the method spelling without a warning", () => {
    expect(warnings('Text([1, 2].map(x => x * 2).join(","))')).toHaveLength(0);
  });
});
