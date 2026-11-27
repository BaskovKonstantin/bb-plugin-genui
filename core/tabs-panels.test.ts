import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState, specToMarkdown } from "./index";
import type { UiNode } from "./types";

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function tabs(src: string): { labels: string[]; panels: UiNode[] } {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const { roots, diagnostics: runtime } = evaluate(program!, initialState(program!));
  expect(runtime.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const find = (value: unknown): UiNode | undefined => {
    if (Array.isArray(value)) return value.map(find).find((node) => node !== undefined);
    if (typeof value === "object" && value !== null && "kind" in value && value.kind === "node") {
      const node = value as UiNode;
      return node.type === "Tabs" ? node : find(node.props.children);
    }
    return undefined;
  };
  const node = find(roots);
  expect(node, src).toBeDefined();
  return { labels: node!.props.labels as string[], panels: node!.props.children as UiNode[] };
}

describe("Tabs given as one list", () => {
  it("of panels: each panel's own title names its tab", () => {
    const src = [
      'Card("Опубликовать тезисы — что делать", [',
      '  Tabs([',
      '    Details("Путь 1 (рекомендую): IV МГУ — бесплатно", [Steps([{title: "Получить ссылку", status: "current"}])]),',
      '    Details("Путь 2: заочная конференция", [Text("Каталоги kon-ferenc.ru.")]),',
      '    Details("Почему не СНО РУДН (пока)", [Text("Даты не опубликованы.")])',
      "  ])",
      "])",
    ].join("\n");
    const { labels, panels } = tabs(src);
    expect(labels).toEqual(["Путь 1 (рекомендую): IV МГУ — бесплатно", "Путь 2: заочная конференция", "Почему не СНО РУДН (пока)"]);
    expect(panels.map((node) => node.type)).toEqual(["Details", "Details", "Details"]);
    expect(warnings(src).some((w) => w.includes("got one list of panels and no labels"))).toBe(true);
  });

  it("of tab cards keyed body instead of children", () => {
    const src = 'Tabs([{title: "Б · Индексный стол", body: [Text("Концепция Б.")]}, {title: "В · Карусель", body: [Text("Концепция В.")]}])';
    const { labels, panels } = tabs(src);
    expect(labels).toEqual(["Б · Индексный стол", "В · Карусель"]);
    expect(panels.map((node) => node.type)).toEqual(["Text", "Text"]);
  });

  it("a panel whose title is computed keeps the renderer's own tab name", () => {
    const { labels } = tabs('$n = 1\nTabs([Card("A", [Text("a")]), Card("Итог " + $n, [Text("b")])])');
    expect(labels).toEqual(["A", ""]);
  });

  it("keeps the errors of labels alone, and of the documented call", () => {
    expect(errors('Tabs(["Опции", "Итог"])')[0]).toContain("is missing `children`");
    expect(warnings('Tabs(["Опции", "Итог"])')).toHaveLength(0);
    expect(warnings('Tabs(["A", "B"], [Text("a"), Text("b")])')).toHaveLength(0);
    expect(errors('Tabs(["A", "B"], [Text("a"), Text("b")])')).toHaveLength(0);
  });

  it("reads as tabs in the plain-markdown form", () => {
    const markdown = specToMarkdown('Tabs([Details("A", [Text("a")]), Details("B", [Text("b")])])', new Map());
    expect(markdown).toContain("A");
    expect(markdown).toContain("B");
  });
});
