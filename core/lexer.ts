import type { DiagnosticList, Pos } from "./diagnostics";

export type Token =
  | (Pos & { readonly t: "num"; readonly value: number })
  | (Pos & { readonly t: "str"; readonly value: string })
  /** `quasis` has one more entry than `parts`; each part ends with an `eof` token at its `}`. */
  | (Pos & {
      readonly t: "tpl";
      readonly quasis: readonly string[];
      readonly parts: readonly (readonly Token[])[];
    })
  /** `state` holds the name without `$`. */
  | (Pos & { readonly t: "ident" | "state" | "punct"; readonly value: string })
  /** A statement separator: a newline at bracket depth 0, or `;`. */
  | (Pos & { readonly t: "sep"; readonly value: "\n" | ";" })
  | (Pos & { readonly t: "eof" });

const PUNCTUATION = [
  "===", "!==",
  "==", "!=", "<=", ">=", "&&", "||", "??", "=>", "**",
  "(", ")", "[", "]", "{", "}", ",", ":", ".", "?", "<", ">", "+", "-", "*", "/", "%", "!", "=",
];

/** A newline right after one of these continues the statement on the next line. */
const CONTINUES_AFTER: Record<string, true> = {
  "+": true, "-": true, "*": true, "/": true, "%": true, "**": true,
  "==": true, "!=": true, "===": true, "!==": true,
  "<": true, "<=": true, ">": true, ">=": true,
  "&&": true, "||": true, "??": true, "?": true, ":": true,
  ".": true, "=": true, "=>": true,
};

/** A line starting with one of these continues the previous line (none can start an expression). */
const CONTINUES_BEFORE: Record<string, true> = {
  "+": true, "*": true, "/": true, "%": true, "**": true,
  "==": true, "!=": true, "===": true, "!==": true,
  "<": true, "<=": true, ">": true, ">=": true,
  "&&": true, "||": true, "??": true, "?": true, ":": true,
  ".": true, "=>": true,
};

const NUMBER = /\d(?:_?\d)*(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d+)?/y;
// Letters, digits and underscore per Unicode: state and value names may be
// written in any language ("$имя", "сумма = (a, b) => …"), not just ASCII.
const IDENT = /[\p{L}_][\p{L}\p{Nd}_]*/yu;
const IDENT_CHAR = /[\p{L}\p{Nd}_]/u;
const HEX = /^[0-9a-fA-F]+$/;

const ESCAPES: Record<string, string> = {
  n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'", "`": "`", $: "$",
};

/**
 * What may follow a string in this language: a closer, a separator, an
 * operator, or `[` (an index). A letter, a digit, `(`, `{` or another quote
 * cannot, so a quote followed by one of those is text inside the string.
 */
const AFTER_STRING = new Set([")", "]", "}", ",", ";", "?", ":", "+", "-", "*", "/", "%", "<", ">", "=", "&", "|", "["]);

/**
 * Whether the quote at `at` can close a string there: what comes after
 * it on the line (spaces and tabs aside) may follow a string, and so may the
 * end of the line. A letter, a digit, `(`, `{` or another quote cannot, so a
 * quote followed by one of those is text inside the string. `". Это` ends a
 * sentence of prose, while a property is read without a space after the dot.
 */
export function quoteCloses(source: string, at: number): boolean {
  let j = at + 1;
  while (source[j] === " " || source[j] === "\t" || source[j] === "\r") j++;
  const next = source[j];
  if (next === undefined || next === "\n") return true;
  if (next === ".") return j + 1 < source.length && !/\s/.test(source[j + 1]!);
  return AFTER_STRING.has(next);
}

/**
 * Where a string literal may start in this language: after an opening
 * bracket, a separator, an operator, or at the start of a line. A quote in
 * one of these positions opens a literal of its own, whatever came before.
 */
const STRING_STARTERS = new Set(["(", "[", "{", ",", ":", "=", "?", "+", "-", "*", "/", "%", "<", ">", "&", "|", "!", ";"]);

/** Whether the quote at `at` stands where a string literal starts (spaces and tabs aside). */
function opensLiteral(source: string, at: number): boolean {
  let j = at - 1;
  while (j >= 0 && (source[j] === " " || source[j] === "\t" || source[j] === "\r")) j--;
  return j < 0 || source[j] === "\n" || STRING_STARTERS.has(source[j]!);
}

/**
 * The index just past the quote that closes the string opened at `open`
 * (the quote's own index), or -1 when none does. The text between may span
 * lines and hold quotes of its own: models write a Mermaid source, a letter
 * or a prompt in double quotes with real line breaks and quotes in the prose,
 * and close a sentence early with `". Это…`. A quote is taken as text only
 * when no literal starts there: one after `(`, `,`, `=`, at a line start and
 * the like opens the next statement's string, so the first one was never
 * closed and stays unterminated instead of swallowing what follows. A
 * backslash right before a line break ends nothing (it is a stray one, as
 * before).
 */
export function stringEnd(source: string, open: number, quote: string): number {
  for (let j = open + 1; j < source.length; j++) {
    const c = source[j];
    if (c === "\\") {
      if (source[j + 1] === "\n" || source[j + 1] === "\r") return -1;
      j++;
      continue;
    }
    if (c === quote) {
      if (quoteCloses(source, j)) return j + 1;
      if (opensLiteral(source, j)) return -1;
    }
  }
  return -1;
}

export function tokenize(source: string, diagnostics: DiagnosticList): Token[] {
  return new Lexer(source, diagnostics).run(false);
}

class Lexer {
  private i = 0;
  private line = 1;
  private column = 1;

  constructor(
    private readonly src: string,
    private readonly diagnostics: DiagnosticList,
  ) {}

  private advance(count = 1): void {
    for (let n = 0; n < count; n++) {
      if (this.src[this.i] === "\n") {
        this.line++;
        this.column = 1;
      } else {
        this.column++;
      }
      this.i++;
    }
  }

  private match(re: RegExp): string | null {
    re.lastIndex = this.i;
    const m = re.exec(this.src);
    return m ? m[0] : null;
  }

  /**
   * Top level: tokens until end of input, separators at bracket depth 0.
   * Inside a template `${`: tokens until the matching `}`, no separators.
   */
  run(inTemplate: boolean): Token[] {
    const out: Token[] = [];
    let depth = 0;
    for (;;) {
      this.skipBlank();
      const pos = { line: this.line, column: this.column };
      const c = this.src[this.i];
      if (c === undefined) {
        if (inTemplate) this.diagnostics.report(pos, "unterminated template: `${` is missing its `}`");
        out.push({ ...pos, t: "eof" });
        return inTemplate ? out : joinContinuations(out);
      }
      if (c === "\n") {
        this.advance();
        if (!inTemplate && depth === 0) out.push({ ...pos, t: "sep", value: "\n" });
        continue;
      }
      if (c === ";") {
        this.advance();
        out.push({ ...pos, t: "sep", value: ";" });
        continue;
      }
      if (inTemplate && c === "}" && depth === 0) {
        out.push({ ...pos, t: "eof" });
        this.advance();
        return out;
      }
      const number = this.match(NUMBER);
      if (number !== null) {
        this.advance(number.length);
        if (IDENT_CHAR.test(this.src[this.i] ?? "")) {
          this.diagnostics.report(pos, `invalid number \`${number}${this.src[this.i]}\``);
        }
        out.push({ ...pos, t: "num", value: Number(number.replaceAll("_", "")) });
        continue;
      }
      const ident = this.match(IDENT);
      if (ident !== null) {
        this.advance(ident.length);
        out.push({ ...pos, t: "ident", value: ident });
        continue;
      }
      if (c === "$") {
        this.advance();
        const name = this.match(IDENT);
        if (name === null) {
          this.diagnostics.report(pos, "expected a state name after `$`, as in `$count`");
          continue;
        }
        this.advance(name.length);
        out.push({ ...pos, t: "state", value: name });
        continue;
      }
      if (c === '"' || c === "'") {
        const value = this.string(c, pos);
        if (value !== null) out.push({ ...pos, t: "str", value });
        continue;
      }
      if (c === "`") {
        out.push(this.template(pos));
        continue;
      }
      const punct = PUNCTUATION.find((p) => this.src.startsWith(p, this.i));
      if (punct === undefined) {
        this.diagnostics.report(pos, `unexpected character \`${c}\``);
        this.advance();
        continue;
      }
      if (punct === "(" || punct === "[" || punct === "{") depth++;
      if ((punct === ")" || punct === "]" || punct === "}") && depth > 0) depth--;
      this.advance(punct.length);
      out.push({ ...pos, t: "punct", value: punct });
    }
  }

  private skipBlank(): void {
    for (;;) {
      const c = this.src[this.i];
      if (c === " " || c === "\t" || c === "\r") {
        this.advance();
      } else if (c === "/" && this.src[this.i + 1] === "/") {
        while (this.i < this.src.length && this.src[this.i] !== "\n") this.advance();
      } else {
        return;
      }
    }
  }

  /**
   * Reads one escape after `\` and returns the decoded text. Documented escapes
   * decode (\n \t \r \\ \" \' \` \$ and \u{hex}). Anything else — `\S` in a regex,
   * `\U` in a Windows path, `\Delta` in LaTeX — is kept as literal text with a
   * warning instead of failing the whole block, so prose containing backslashes
   * still renders.
   */
  private escape(): string {
    const pos = { line: this.line, column: this.column };
    this.advance();
    const c = this.src[this.i];
    if (c === undefined) {
      this.diagnostics.report(pos, "trailing `\\` at end of input; kept as literal text", "warning");
      return "\\";
    }
    const known = ESCAPES[c];
    if (known !== undefined) {
      this.advance();
      return known;
    }
    if (c === "u") {
      const braced = this.src[this.i + 1] === "{";
      const end = braced ? this.src.indexOf("}", this.i + 2) : this.i + 5;
      const hex = braced ? this.src.slice(this.i + 2, end) : this.src.slice(this.i + 1, end);
      const code = parseInt(hex, 16);
      if (end > 0 && HEX.test(hex) && (braced || hex.length === 4) && code <= 0x10ffff) {
        this.advance(end - this.i + (braced ? 1 : 0));
        return String.fromCodePoint(code);
      }
      // Not a valid \u escape; fall through and keep the text as written.
    }
    if (c === "\n") {
      // A backslash right before a line break is a stray trailing backslash;
      // keep it and let the newline end the string/template as usual.
      this.diagnostics.report(pos, "stray trailing `\\` before a line break; kept as literal text", "warning");
      return "\\";
    }
    this.advance();
    this.diagnostics.report(
      pos,
      `unknown escape \`\\${c}\`; kept as literal text (decode with \\n \\t \\\\ \\" \\' \\$ or \\u{hex})`,
      "warning",
    );
    return "\\" + c;
  }

  /**
   * Reads a `"…"` or `'…'` string. Its text may span lines and hold quotes
   * (see stringEnd); each is taken as text with a warning, so a multi-line
   * diagram or a sentence closed early still renders. Only a string no quote
   * closes is unterminated: it ends at its line break, as before.
   */
  private string(quote: string, pos: Pos): string | null {
    const end = stringEnd(this.src, this.i, quote);
    this.advance();
    let value = "";
    let spanned = 0;
    let swallowed = 0;
    for (;;) {
      const c = this.src[this.i];
      if (c === undefined || (c === "\n" && end === -1)) {
        this.diagnostics.report(
          pos,
          `unterminated string: close it with ${quote} on the same line (for text with line breaks, use a template: \`${quote}…\`)`,
        );
        return null;
      }
      if (c === quote && (end === -1 || this.i === end - 1)) {
        this.advance();
        if (spanned > 0) {
          this.diagnostics.report(
            pos,
            `this string spans ${spanned === 1 ? "a line break" : `${spanned} line breaks`} and was read as text; for multi-line text use a template in backticks`,
            "warning",
          );
        }
        if (swallowed > 0) {
          this.diagnostics.report(pos, `${swallowed === 1 ? "a quote" : `${swallowed} quotes`} inside the string ${swallowed === 1 ? "was" : "were"} read as text; escape ${swallowed === 1 ? "it" : "them"} as \\${quote}`, "warning");
        }
        return value;
      }
      if (c === quote) {
        swallowed++;
        value += c;
        this.advance();
        continue;
      }
      if (c === "\\") {
        value += this.escape();
        continue;
      }
      // Here a line break is inside the string: a later quote closes it.
      if (c === "\n") spanned++;
      value += c;
      this.advance();
    }
  }

  private template(pos: Pos): Token {
    this.advance();
    const quasis: string[] = [];
    const parts: Token[][] = [];
    let text = "";
    for (;;) {
      const c = this.src[this.i];
      if (c === undefined) {
        this.diagnostics.report(pos, "unterminated template: close it with `");
        quasis.push(text);
        return { ...pos, t: "tpl", quasis, parts };
      }
      if (c === "`") {
        this.advance();
        quasis.push(text);
        return { ...pos, t: "tpl", quasis, parts };
      }
      if (c === "\\") {
        text += this.escape();
      } else if (c === "$" && this.src[this.i + 1] === "{") {
        this.advance(2);
        quasis.push(text);
        text = "";
        parts.push(this.run(true));
      } else {
        text += c;
        this.advance();
      }
    }
  }
}

/**
 * Drops redundant separators, and newlines that sit between an operator and
 * its operand, so `a +⏎ b` and `cond⏎ ? x⏎ : y` stay one statement.
 */
function joinContinuations(tokens: readonly Token[]): Token[] {
  const out: Token[] = [];
  for (const token of tokens) {
    const last = out[out.length - 1];
    if (token.t === "sep") {
      if (last === undefined || last.t === "sep") continue;
      if (token.value === "\n" && last.t === "punct" && CONTINUES_AFTER[last.value]) continue;
    } else if (
      token.t === "punct" &&
      CONTINUES_BEFORE[token.value] &&
      last?.t === "sep" &&
      last.value === "\n"
    ) {
      out.pop();
    }
    out.push(token);
  }
  return out;
}
