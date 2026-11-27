import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState } from "./index";
import type { UiNode, Value } from "./types";

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

/** Every node of a rendered tree, children included. */
function allNodes(value: Value | readonly UiNode[], out: UiNode[] = []): UiNode[] {
  if (Array.isArray(value)) value.forEach((item) => allNodes(item, out));
  else if (typeof value === "object" && value !== null && "kind" in value && value.kind === "node") {
    out.push(value as UiNode);
    for (const prop of Object.values((value as UiNode).props)) allNodes(prop, out);
  }
  return out;
}

/** Compiles and evaluates `src` with no files; every node must render (no Error node, no evaluation error). */
function rendered(src: string): UiNode[] {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const result = evaluate(program!, initialState(program!));
  expect(result.diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const nodes = allNodes(result.roots);
  expect(nodes.filter((node) => node.type === "Error"), src).toHaveLength(0);
  return nodes;
}

describe("options passed as {...} objects among the arguments", () => {
  it("reads a trailing options object: Metric(…, {tone})", () => {
    const src = 'Row([\n  Metric("Ping", "100% потерь", "4/4 пакета — таймаут", {tone: "bad"}),\n  Metric("SSH :22", "Недоступен", "TCP timeout")\n])';
    const nodes = rendered(src);
    expect(nodes.find((node) => node.type === "Metric")?.props).toMatchObject({ label: "Ping", value: "100% потерь", note: "4/4 пакета — таймаут", tone: "bad" });
    expect(warnings(src).some((w) => w.includes("named arguments"))).toBe(true);
  });

  it("reads Callout(…, {tone, title}) and Badge(…, {tone})", () => {
    const src = 'Card("t", [\n  Callout("Проверка прошла.", {tone:"good", title:"Всё проверено"}),\n  Badge("скрыта", {tone: "bad"})\n])';
    const nodes = rendered(src);
    expect(nodes.find((node) => node.type === "Callout")?.props).toMatchObject({ text: "Проверка прошла.", tone: "good", title: "Всё проверено" });
    expect(nodes.find((node) => node.type === "Badge")?.props).toMatchObject({ text: "скрыта", tone: "bad" });
  });

  it("reads one {...} per option: Table({columns}, {rows})", () => {
    const src = 'Table(\n  {columns: ["Группа", "Время"]},\n  {rows: [["2016 Балтика", "15:30"]]}\n)';
    const nodes = rendered(src);
    expect(nodes[0]?.type).toBe("Table");
    expect(nodes[0]?.props).toMatchObject({ columns: ["Группа", "Время"], rows: [["2016 Балтика", "15:30"]] });
  });

  it("reads options where a required parameter was otherwise missing: Changes({paths})", () => {
    const nodes = rendered('Card("Правка", [Changes({paths: ["apps/client/src/lib/event-types.ts"]})])');
    expect(nodes.find((node) => node.type === "Changes")?.props).toMatchObject({ paths: ["apps/client/src/lib/event-types.ts"] });
    expect(nodes.find((node) => node.type === "Changes")?.props.target).toBeUndefined();
  });

  it("keeps the values that stay positional in their own slots, around the options object", () => {
    const a = rendered('Metric({tone: "bad"}, "Ping", "100%", "4/4")')[0]?.props;
    expect(a).toMatchObject({ label: "Ping", value: "100%", note: "4/4", tone: "bad" });
    const b = rendered('Metric("Ping", "100%", {tone: "bad"}, "4/4")')[0]?.props;
    expect(b).toMatchObject({ label: "Ping", value: "100%", note: "4/4", tone: "bad" });
    const c = rendered('Card({title: "t"}, [Text("x")])');
    expect(c[0]).toMatchObject({ type: "Card", props: { title: "t" } });
    expect(c.map((node) => node.type)).toEqual(["Card", "Text"]);
    // The object took a slot, so the list after it is the rows.
    const d = rendered('Table({columns: ["a", "b"]}, [[1, 2]])');
    expect(d[0]?.props).toMatchObject({ columns: ["a", "b"], rows: [[1, 2]] });
  });

  it("works with a state the options bind: Input({value, label})", () => {
    const src = 'Form([Input({value: $addr, label: "Адрес"})])';
    const { program, diagnostics } = compile(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    expect(initialState(program!)).toMatchObject({ addr: "" });
  });

  it("lets a later coercion read the options that remain: Checklist(options, {label})", () => {
    const src = 'Checklist(["CSV", "JSON"], {label: "Formats"})';
    const { program, diagnostics } = compile(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    const nodes = allNodes(evaluate(program!, initialState(program!)).roots);
    const checklist = nodes.find((node) => node.type === "Checklist");
    expect(checklist?.props.label).toBe("Formats");
    expect((checklist?.props.options as string[] | undefined)?.length).toBe(2);
  });

  it("never touches data-shaped objects", () => {
    for (const src of [
      'KeyValue({"Логин": "a", "Пароль": "b"})',
      'Json({name: "x", value: 1})',
      'Chart("bar", ["a", "b"], {"Счетов": [1, 2]})',
      'Card("t", [Details({title: "d", open: true}, [Text("x")])])'.replace('Details({title: "d", open: true}, [Text("x")])', 'Details("d", [Text("x")], {open: true})'),
    ]) {
      const { program, diagnostics } = compile(src);
      expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
      const result = evaluate(program!, initialState(program!));
      expect(allNodes(result.roots).some((node) => node.type === "Error"), src).toBe(false);
    }
    // KeyValue's pairs keep the object: the values are still read from it.
    const pairs = rendered('KeyValue({"Логин": "a"})')[0]?.props.pairs;
    expect(pairs).toEqual({ Логин: "a" });
  });

  it("keeps the errors of an object with a key that is not a parameter", () => {
    const src = 'Table({columns: ["a"], rows: [["x"]], title: "t"})';
    expect(warnings(src).some((w) => w.includes("among its arguments"))).toBe(false);
    expect(errors(src).length).toBeGreaterThanOrEqual(1);
  });

  it("still reports a value that fits nowhere", () => {
    expect(errors('List([{title: "a"}], "Где применяется дизель")').length).toBeGreaterThanOrEqual(1);
    expect(errors('Metric("a", "b", "c", "d", "e", "f")').length).toBeGreaterThanOrEqual(1);
  });

  it("a positionally given parameter is not overridden by the options object", () => {
    const props = rendered('Metric("Ping", "100%", "note", {note: "again", tone: "good"})')[0]?.props;
    expect(props).toMatchObject({ note: "note", tone: "good" });
  });
});
