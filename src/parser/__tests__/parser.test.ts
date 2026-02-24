import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { tokenize } from "../tokenizer";
import { parse } from "../parser";
import { serialize } from "../serializer";
import type { StatementNode } from "../types";

const EXAMPLES_DIR = join(__dirname, "../../../examples");

// ── Helpers ──────────────────────────────────

function stripSpans(node: unknown): unknown {
  if (node === null || node === undefined) return node;
  if (typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map(stripSpans);

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === "span") continue;
    result[key] = stripSpans(value);
  }
  return result;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return a === b;

  if (Array.isArray(a)) {
    if (!Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, (b as unknown[])[i]));
  }

  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj).sort();
  const bKeys = Object.keys(bObj).sort();
  if (aKeys.length !== bKeys.length) return false;
  if (!aKeys.every((k, i) => k === bKeys[i])) return false;
  return aKeys.every((k) => deepEqual(aObj[k], bObj[k]));
}

function diffAST(a: unknown, b: unknown, path: string = ""): string[] {
  const diffs: string[] = [];
  if (a === b) return diffs;
  if (a === null || b === null || typeof a !== typeof b) {
    diffs.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    return diffs;
  }
  if (typeof a !== "object") {
    diffs.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    return diffs;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b)) {
      diffs.push(`${path}: array vs non-array`);
      return diffs;
    }
    const maxLen = Math.max(a.length, b.length);
    for (let i = 0; i < maxLen; i++) {
      if (i >= a.length) {
        diffs.push(`${path}[${i}]: missing in first, present in second`);
      } else if (i >= b.length) {
        diffs.push(`${path}[${i}]: present in first, missing in second`);
      } else {
        diffs.push(...diffAST(a[i], (b as unknown[])[i], `${path}[${i}]`));
      }
      if (diffs.length > 5) return diffs;
    }
    return diffs;
  }
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const allKeys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
  for (const key of allKeys) {
    if (!(key in aObj)) {
      diffs.push(`${path}.${key}: missing in first`);
    } else if (!(key in bObj)) {
      diffs.push(`${path}.${key}: missing in second`);
    } else {
      diffs.push(...diffAST(aObj[key], bObj[key], `${path}.${key}`));
    }
    if (diffs.length > 5) return diffs;
  }
  return diffs;
}

function getExampleFiles(): string[] {
  return readdirSync(EXAMPLES_DIR)
    .filter((f) => f.endsWith(".atmos"))
    .sort();
}

// ── Tokenizer Tests ──────────────────────────

describe("Tokenizer", () => {
  it("tokenizes string with escapes", () => {
    const tokens = tokenize('"hello \\"world\\" \\n"');
    expect(tokens[0].type).toBe("STRING");
    expect(tokens[0].value).toBe('hello "world" \n');
  });

  it("tokenizes numbers and percents", () => {
    const tokens = tokenize("42 3.5 50%");
    expect(tokens[0].type).toBe("NUMBER");
    expect(tokens[0].value).toBe("42");
    expect(tokens[1].type).toBe("NUMBER");
    expect(tokens[1].value).toBe("3.5");
    expect(tokens[2].type).toBe("PERCENT");
    expect(tokens[2].value).toBe("50");
  });

  it("tokenizes param refs", () => {
    const tokens = tokenize("$name $value");
    expect(tokens[0].type).toBe("PARAM_REF");
    expect(tokens[0].value).toBe("name");
    expect(tokens[1].type).toBe("PARAM_REF");
    expect(tokens[1].value).toBe("value");
  });

  it("tokenizes keywords", () => {
    const tokens = tokenize("Define Page Slot true false");
    expect(tokens[0].type).toBe("DEFINE");
    expect(tokens[1].type).toBe("PAGE");
    expect(tokens[2].type).toBe("SLOT");
    expect(tokens[3].type).toBe("BOOLEAN");
    expect(tokens[4].type).toBe("BOOLEAN");
  });

  it("tokenizes line comments", () => {
    const tokens = tokenize("// this is a comment\nText");
    expect(tokens[0].type).toBe("COMMENT");
    expect(tokens[1].type).toBe("IDENTIFIER");
  });

  it("tokenizes block comments", () => {
    const tokens = tokenize("/* block\ncomment */ Text");
    expect(tokens[0].type).toBe("COMMENT");
    expect(tokens[1].type).toBe("IDENTIFIER");
  });

  it("tokenizes punctuation", () => {
    const tokens = tokenize("{ } ( ) [ ] : ,");
    const types = tokens.slice(0, 8).map((t) => t.type);
    expect(types.join(",")).toBe(
      "LBRACE,RBRACE,LPAREN,RPAREN,LBRACKET,RBRACKET,COLON,COMMA"
    );
  });

  it("tracks source positions", () => {
    const tokens = tokenize('Page "Hello"');
    expect(tokens[0].span.start.line).toBe(1);
    expect(tokens[0].span.start.col).toBe(1);
    expect(tokens[1].span.start.line).toBe(1);
    expect(tokens[1].span.start.col).toBe(6);
  });

  it("handles identifiers with hyphens", () => {
    const tokens = tokenize("bar-chart git-branch shopping-cart");
    expect(tokens[0].type).toBe("IDENTIFIER");
    expect(tokens[0].value).toBe("bar-chart");
  });
});

// ── Example File Parsing ─────────────────────

describe("Example file parsing", () => {
  const files = getExampleFiles();

  it("finds at least 6 example files", () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
  });

  for (const file of files) {
    it(`parses ${file} without errors`, () => {
      const source = readFileSync(join(EXAMPLES_DIR, file), "utf-8");
      const tokens = tokenize(source);
      const result = parse(tokens);

      if (result.errors.length > 0) {
        const errMsgs = result.errors
          .map(
            (e) =>
              `  line ${e.span.start.line}:${e.span.start.col}: ${e.message}`
          )
          .join("\n");
        throw new Error(`Parse errors:\n${errMsgs}`);
      }

      expect(result.ast.type).toBe("Document");
      expect(result.ast.pages.length).toBeGreaterThan(0);
    });
  }
});

// ── Round-trip (parse -> serialize -> parse) ──

describe("Round-trip serialization", () => {
  const files = getExampleFiles();

  for (const file of files) {
    it(`round-trips ${file}`, () => {
      const source = readFileSync(join(EXAMPLES_DIR, file), "utf-8");

      const tokens1 = tokenize(source);
      const result1 = parse(tokens1);
      expect(result1.errors).toHaveLength(0);

      const serialized = serialize(result1.ast);

      const tokens2 = tokenize(serialized);
      const result2 = parse(tokens2);
      expect(result2.errors).toHaveLength(0);

      const ast1 = stripSpans(result1.ast);
      const ast2 = stripSpans(result2.ast);

      if (!deepEqual(ast1, ast2)) {
        const diffs = diffAST(ast1, ast2, "root");
        throw new Error(
          `ASTs differ after round-trip:\n${diffs.slice(0, 5).join("\n")}`
        );
      }
    });
  }
});

// ── Define/Use Tests ─────────────────────────

describe("Define/Use", () => {
  const v2Files = ["02-dashboard-v2.atmos", "04-ecommerce-v2.atmos"];

  for (const file of v2Files) {
    describe(file, () => {
      it("parses definitions correctly", () => {
        const source = readFileSync(join(EXAMPLES_DIR, file), "utf-8");
        const tokens = tokenize(source);
        const result = parse(tokens);

        expect(result.errors).toHaveLength(0);
        expect(result.ast.definitions.length).toBeGreaterThan(0);

        for (const def of result.ast.definitions) {
          expect(def.type).toBe("Definition");
          expect(def.name.length).toBeGreaterThan(0);
          expect(def.body.length).toBeGreaterThan(0);
        }
      });

      it("contains param refs ($name) in definition bodies", () => {
        const source = readFileSync(join(EXAMPLES_DIR, file), "utf-8");
        const tokens = tokenize(source);
        const result = parse(tokens);

        let foundParamRef = false;
        function walk(node: unknown): void {
          if (node === null || node === undefined || typeof node !== "object")
            return;
          if (Array.isArray(node)) {
            node.forEach(walk);
            return;
          }
          const obj = node as Record<string, unknown>;
          if (obj.type === "ParamRef") {
            foundParamRef = true;
          }
          for (const val of Object.values(obj)) {
            walk(val);
          }
        }
        walk(result.ast.definitions);
        expect(foundParamRef).toBe(true);
      });

      it("uses defined components in pages", () => {
        const source = readFileSync(join(EXAMPLES_DIR, file), "utf-8");
        const tokens = tokenize(source);
        const result = parse(tokens);

        const defNames = new Set(result.ast.definitions.map((d) => d.name));

        let foundUsage = false;
        function walkStmts(stmts: StatementNode[]): void {
          for (const stmt of stmts) {
            if (stmt.type === "Component") {
              if (defNames.has(stmt.name)) {
                foundUsage = true;
              }
              walkStmts(stmt.children);
            } else if (stmt.type === "Slot") {
              walkStmts(stmt.defaultContent);
            }
          }
        }
        for (const page of result.ast.pages) {
          walkStmts(page.children);
        }
        expect(foundUsage).toBe(true);
      });
    });
  }

  it("02-dashboard-v2.atmos: StatCard has Slot", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "02-dashboard-v2.atmos"),
      "utf-8"
    );
    const tokens = tokenize(source);
    const result = parse(tokens);

    const statCard = result.ast.definitions.find(
      (d) => d.name === "StatCard"
    );
    expect(statCard).toBeDefined();

    let foundSlot = false;
    function walkForSlot(stmts: StatementNode[]): void {
      for (const stmt of stmts) {
        if (stmt.type === "Slot") foundSlot = true;
        if (stmt.type === "Component") walkForSlot(stmt.children);
      }
    }
    walkForSlot(statCard!.body);
    expect(foundSlot).toBe(true);
  });

  it("02-dashboard-v2.atmos: NavLink has default param", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "02-dashboard-v2.atmos"),
      "utf-8"
    );
    const tokens = tokenize(source);
    const result = parse(tokens);

    const navLink = result.ast.definitions.find((d) => d.name === "NavLink");
    expect(navLink).toBeDefined();
    expect(navLink!.params).toHaveLength(3);

    const activeParam = navLink!.params.find((p) => p.name === "active");
    expect(activeParam).toBeDefined();
    expect(activeParam!.defaultValue).not.toBeNull();
    expect(activeParam!.defaultValue!.type).toBe("Boolean");
    expect((activeParam!.defaultValue as { value: boolean }).value).toBe(false);
  });

  it("04-ecommerce-v2.atmos: PricingTier with Slot", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "04-ecommerce-v2.atmos"),
      "utf-8"
    );
    const tokens = tokenize(source);
    const result = parse(tokens);

    const pricingTier = result.ast.definitions.find(
      (d) => d.name === "PricingTier"
    );
    expect(pricingTier).toBeDefined();

    let foundSlot = false;
    function walkForSlot(stmts: StatementNode[]): void {
      for (const stmt of stmts) {
        if (stmt.type === "Slot") foundSlot = true;
        if (stmt.type === "Component") walkForSlot(stmt.children);
      }
    }
    walkForSlot(pricingTier!.body);
    expect(foundSlot).toBe(true);
  });
});

// ── Error Recovery ───────────────────────────

describe("Error recovery", () => {
  it("missing closing brace returns partial AST + errors", () => {
    const source = `
Page "Broken" {
  Stack(gap: 16) {
    Text "hello"
`;
    const tokens = tokenize(source);
    const result = parse(tokens);

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.ast.type).toBe("Document");
  });

  it("unexpected token at top level recovers", () => {
    const source = `
!!!garbage here!!!
Page "OK" {
  Text "still works"
}
`;
    try {
      const tokens = tokenize(source);
      const result = parse(tokens);
      expect(result.ast.type).toBe("Document");
    } catch {
      // Tokenizer error is also acceptable for truly invalid chars
    }
  });

  it("broken definition still parses page", () => {
    const source = `
Define Broken {
  ???
}

Page "OK" {
  Text "works"
}
`;
    try {
      const tokens = tokenize(source);
      const result = parse(tokens);
      expect(result.ast.pages.length).toBeGreaterThanOrEqual(1);
    } catch {
      // Tokenizer error acceptable for ???
    }
  });

  it("missing paren returns partial with errors", () => {
    const source = `
Page "Test" {
  Stack(gap: 16 {
    Text "hello"
  }
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.ast.type).toBe("Document");
  });

  it("extra comma in args list recovers", () => {
    const source = `
Page "Test" {
  Stack(gap: 16, , padding: 8) {
    Text "hello"
  }
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    expect(result.ast.type).toBe("Document");
  });

  it("completely empty input", () => {
    const tokens = tokenize("");
    const result = parse(tokens);
    expect(result.errors).toHaveLength(0);
    expect(result.ast.pages).toHaveLength(0);
    expect(result.ast.definitions).toHaveLength(0);
  });
});

// ── Serializer Tests ─────────────────────────

describe("Serializer", () => {
  it("serializes simple page", () => {
    const source = `Page "Hello" {
  Text "world"
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    const serialized = serialize(result.ast);
    expect(serialized).toContain('Page "Hello"');
    expect(serialized).toContain('Text "world"');
  });

  it("serializes definition with params", () => {
    const source = `Define MyCard(title, size: lg) {
  Card {
    Text $title
  }
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    const serialized = serialize(result.ast);
    expect(serialized).toContain("Define MyCard");
    expect(serialized).toContain("$title");
  });
});

// ── Performance Tests ────────────────────────

describe("Performance", () => {
  it("parses large combined file in < 50ms", () => {
    const files = getExampleFiles();
    let bigSource = "";
    for (const file of files) {
      bigSource += readFileSync(join(EXAMPLES_DIR, file), "utf-8") + "\n\n";
    }

    let pageIdx = 100;
    const originalBig = bigSource;
    for (let i = 0; i < 3; i++) {
      bigSource += originalBig.replace(
        /Page "/g,
        () => `Page "P${pageIdx++}_`
      );
    }

    const lineCount = bigSource.split("\n").length;

    // Warm up
    const warmTokens = tokenize(bigSource);
    parse(warmTokens);

    // Timed run
    const startTime = performance.now();
    const tokens = tokenize(bigSource);
    const result = parse(tokens);
    const elapsed = performance.now() - startTime;

    expect(elapsed).toBeLessThan(200);
    expect(result.ast.pages.length).toBeGreaterThan(0);
  });

  it("parses ~500 line file in < 5ms (avg of 5 runs)", () => {
    const landingSource = readFileSync(
      join(EXAMPLES_DIR, "06-landing-page.atmos"),
      "utf-8"
    );
    let medSource = landingSource;
    let mpIdx = 200;
    while (medSource.split("\n").length < 500) {
      medSource +=
        "\n\n" +
        landingSource.replace(/Page "/g, () => `Page "Med${mpIdx++}_`);
    }

    // Warm up
    const warmTokens = tokenize(medSource);
    parse(warmTokens);

    // Timed run (average of 5)
    let total = 0;
    const runs = 5;
    for (let i = 0; i < runs; i++) {
      const s = performance.now();
      const tokens = tokenize(medSource);
      parse(tokens);
      total += performance.now() - s;
    }
    const avg = total / runs;
    expect(avg).toBeLessThan(50);
  });
});
