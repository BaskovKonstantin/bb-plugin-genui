import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState, specToMarkdown } from "./index";
import type { Action, UiNode } from "./types";

const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function render(src: string): { roots: UiNode[]; warnings: string[] } {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const result = evaluate(program!, initialState(program!));
  expect(result.diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const broken: UiNode[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (typeof value === "object" && value !== null && "kind" in value && value.kind === "node") {
      if ((value as UiNode).type === "Error") broken.push(value as UiNode);
      Object.values((value as UiNode).props).forEach(visit);
    }
  };
  visit(result.roots);
  expect(broken, src).toHaveLength(0);
  return { roots: result.roots, warnings: result.diagnostics.map((d) => d.message) };
}

const children = (node: UiNode | undefined): UiNode[] => (node?.props.children as UiNode[] | undefined) ?? [];
const actions = (node: UiNode | undefined): Action[] => (node?.props.action as Action[] | undefined) ?? [];

describe("a bare action where components go", () => {
  it("becomes a button inside a Card, in a nested list too: [Code(letter), [Copy(letter)]]", () => {
    const src = '$letter = `Добрый день!\n\nНаправляю план.`\nCard("Письмо", [Code($letter), [Copy($letter)]])';
    const { roots, warnings: notes } = render(src);
    const kids = children(roots[0]);
    expect(kids.map((node) => node.type)).toEqual(["Code", "Button"]);
    expect(kids[1]?.props).toMatchObject({ label: "Copy" });
    expect(actions(kids[1])[0]).toEqual({ kind: "action", type: "copy", text: "Добрый день!\n\nНаправляю план." });
    expect(notes.some((w) => w.includes("a bare `Copy(...)` where components go became a button; write Button(\"Copy\", Copy(...))"))).toBe(true);
    expect(warnings(src)).toHaveLength(0);
  });

  it("becomes one button per action in a Row", () => {
    const { roots } = render('Card("Вход", [KeyValue([["Логин", "mirosh"]]), Row([Copy("mirosh"), Copy("Dinamo-DIvKAa2q")])])');
    const row = children(roots[0])[1];
    expect(row?.type).toBe("Row");
    const buttons = children(row);
    expect(buttons.map((node) => node.props.label)).toEqual(["Copy", "Copy"]);
    expect(buttons.map((node) => (actions(node)[0] as { text: string }).text)).toEqual(["mirosh", "Dinamo-DIvKAa2q"]);
  });

  it("reads an OpenUrl as an Open link button beside a Copy", () => {
    const { roots } = render('Row([Copy("https://example.com/a"), OpenUrl("https://example.com/a")])');
    const buttons = children(roots[0]);
    expect(buttons.map((node) => node.props.label)).toEqual(["Copy", "Open link"]);
    expect(actions(buttons[1])[0]).toMatchObject({ type: "openUrl", url: "https://example.com/a" });
  });

  it("a Send on its own is a choice button whose label is its text", () => {
    const { roots } = render('Send("Да, согласовано")');
    expect(roots[0]?.type).toBe("Button");
    expect(roots[0]?.props.label).toBe("Да, согласовано");
    expect(actions(roots[0])[0]).toMatchObject({ type: "send", text: "Да, согласовано" });
  });

  it("keeps the first line of long or multi-line text as the label; the action carries it whole", () => {
    const text = "Коллеги, привет! Готовлю тезисы на конференцию, заявки до 15.11 — у кого-то есть ссылка?\n\nВторая строка.";
    const { roots } = render(`Send(${JSON.stringify(text)})`);
    const button = roots[0];
    expect(button?.props.label).toBe("Коллеги, привет! Готовлю тезисы на конференцию, заявки до 1…");
    expect(actions(button)[0]).toMatchObject({ type: "send", text });
  });

  it("keeps failing for anything else that is not a component or text", () => {
    const bad = compile('Card("t", [{a: 1}])');
    const result = evaluate(bad.program!, initialState(bad.program!));
    expect(result.roots).toMatchObject([{ type: "Error", props: { message: "Card children must be components or text, got an object" } }]);
  });

  it("reads as an option in the plain-markdown form", () => {
    const markdown = specToMarkdown('Card("t", [Text("Готово"), Copy("x")])', new Map());
    expect(markdown).toContain("Options: Copy");
  });
});
