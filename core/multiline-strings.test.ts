import { describe, expect, it } from "vitest";
import { compile, compileStreaming, evaluate, initialState } from "./index";
import type { UiNode } from "./types";

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const warnings = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function firstNode(src: string): UiNode {
  const { program, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error"), src).toHaveLength(0);
  const { roots, diagnostics: runtime } = evaluate(program!, initialState(program!));
  expect(runtime.filter((d) => d.severity === "error"), src).toHaveLength(0);
  return roots[0]!;
}

describe("strings in double quotes that span lines or hold quotes", () => {
  it("reads a multi-line Mermaid source written with real line breaks", () => {
    const src = 'Card("Новый маршрут", [Diagram("flowchart LR\n  U[Браузер] -->|HTTPS 443| S[sslh на Betty]\n  S -->|TLS| R{nginx stream, :4444}\n  R -->|gitlab, treck +11| T[туннель 18443]")])';
    const card = firstNode(src);
    const diagram = (card.props.children as UiNode[])[0]!;
    expect(diagram.type).toBe("Diagram");
    expect(diagram.props.mermaid).toBe("flowchart LR\n  U[Браузер] -->|HTTPS 443| S[sslh на Betty]\n  S -->|TLS| R{nginx stream, :4444}\n  R -->|gitlab, treck +11| T[туннель 18443]");
    expect(warnings(src).some((w) => w.includes("spans 3 line breaks") && w.includes("template"))).toBe(true);
  });

  it("reads escaped quotes and line breaks together, as in a diagram the model escaped by the book", () => {
    const src = 'Card("Линия", [\n  Diagram("flowchart LR\n  M[\\"Мука, сырьё\\"] --> TM[\\"Тестомес 140 л<br/>4 сменные дежи\\"]\n  TM --> BP[\\"Бункер-питатель печи\\"]", {\n    M: "Мука и сырьё.",\n  })\n])';
    const card = firstNode(src);
    const diagram = (card.props.children as UiNode[])[0]!;
    expect(diagram.props.mermaid).toBe('flowchart LR\n  M["Мука, сырьё"] --> TM["Тестомес 140 л<br/>4 сменные дежи"]\n  TM --> BP["Бункер-питатель печи"]');
    expect((diagram.props.details as Record<string, unknown>).M).toBe("Мука и сырьё.");
  });

  it("keeps reading a sentence the model closed early with a quote and a full stop", () => {
    const src = 'Callout("Вы решаете «потратить 38 тысяч на проверенную вещь с вероятным исходом «живой монитор + PS5 на 174 дюйма»". Это два разных решения по тяжести.", tone: "info")';
    const callout = firstNode(src);
    expect(callout.props.text).toBe("Вы решаете «потратить 38 тысяч на проверенную вещь с вероятным исходом «живой монитор + PS5 на 174 дюйма»\". Это два разных решения по тяжести.");
    expect(callout.props.tone).toBe("info");
    expect(warnings(src).some((w) => w.includes("a quote inside the string was read as text"))).toBe(true);
  });

  it("reads an apostrophe inside single quotes as text", () => {
    expect(firstNode("Text('It\\'s fine')").props.text).toBe("It's fine");
    expect(firstNode("Text('It's fine')").props.text).toBe("It's fine");
  });

  it("reads a quote followed by a word as text, in single-line prose too", () => {
    expect(firstNode('Text("Он сказал "привет" и ушёл")').props.text).toBe('Он сказал "привет" и ушёл');
  });

  it("closes a string at the end of its line, before the next statement", () => {
    const src = '$plan = "Pro"\nprice = $plan == "Pro" ? 29 : 12\nMetric("Total", "$" + fmt(price))';
    expect(errors(src)).toHaveLength(0);
    expect(warnings(src)).toHaveLength(0);
    expect(firstNode(src).props.value).toBe("$29");
  });

  it("still closes a string before an index, a property, an operator or a ternary", () => {
    for (const src of [
      '$s = "abc"\nText($s[0])',
      '$s = "abc"\nText($s.length)',
      'Text("a" + "b")',
      '$x = "a" ? "b" : "c"\nText($x)',
      'Text("a" , tone: "info")',
      'Table(["a"], [["x"]])',
    ]) {
      expect(errors(src), src).toHaveLength(0);
      expect(warnings(src), src).toHaveLength(0);
    }
  });

  it("still reports a string no quote closes", () => {
    expect(errors('Card("t", [\n  Text("abc\n])').some((e) => e.startsWith("unterminated string"))).toBe(true);
    expect(errors('Text("abc').some((e) => e.startsWith("unterminated string"))).toBe(true);
    expect(errors('Text("abc\\').some((e) => e.startsWith("unterminated string"))).toBe(true);
  });

  it("a string left open before a nested call is reported, not healed", () => {
    const src = 'Card("Title, [\n  Text("a")\n])';
    expect(errors(src).length).toBeGreaterThanOrEqual(1);
  });

  it("never swallows the next statement's string: a quote where a literal starts means the first string was never closed", () => {
    // The regression from review: this used to read as one Text holding `oops\nText("hello`.
    for (const src of [
      'Text("oops\nText("hello")',
      'Card("t", [Text("oops), Callout("x", tone: "info")])',
      '$plan = "Pro\nprice = $plan == "Pro" ? 29 : 12',
      'Text("a\n  "b")',
      'Text(\n  "oops,\n  "hello")',
    ]) {
      expect(errors(src).some((e) => e.startsWith("unterminated string")), src).toBe(true);
    }
    // The statement after the broken one is still read on its own.
    const { program } = compile('Text("oops\nBadge("ok")');
    expect(program).toBeNull();
  });

  it("still reads quoted words in prose across lines", () => {
    const text = firstNode('Text("Строка одна.\nОн сказал "привет" и ушёл.")').props.text;
    expect(text).toBe("Строка одна.\nОн сказал \"привет\" и ушёл.");
  });

  it("keeps the lexer's line numbers for what follows a multi-line string", () => {
    const src = 'Text("one\ntwo")\nBad("x")';
    const first = compile(src).diagnostics.find((d) => d.severity === "error");
    expect(first).toMatchObject({ line: 3, column: 1 });
    expect(first?.message).toMatch(/^`Bad` is not a component/);
  });

  it("renders while streaming: the block stays whole once the multi-line string closes", () => {
    const open = 'Card("t", [Diagram("flowchart LR\n  A --> B';
    const closed = `${open}")])`;
    const streaming = compileStreaming(open);
    expect(streaming.complete).toBe(false);
    const done = compileStreaming(closed);
    expect(done.complete).toBe(true);
    expect(done.program).not.toBeNull();
    const roots = evaluate(done.program!, initialState(done.program!)).roots;
    expect((roots[0]!.props.children as UiNode[])[0]?.type).toBe("Diagram");
  });
});
