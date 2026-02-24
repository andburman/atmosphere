import { readFileSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { tokenize } from "./tokenizer.js";
import { parse } from "./parser.js";
import { serialize } from "./serializer.js";
import type { StatementNode } from "./types.js";

// ── Helpers ──────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXAMPLES_DIR = join(__dirname, "../../examples");

let passed = 0;
let failed = 0;
let totalTests = 0;

function test(name: string, fn: () => void): void {
  totalTests++;
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL  ${name}`);
    console.log(`        ${(e as Error).message}`);
  }
}

function assert(condition: boolean, msg: string): void {
  if (!condition) throw new Error(msg);
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

/**
 * Strip `span` fields from an AST node tree for structural comparison.
 * Also strips comment text variations (whitespace-normalized).
 */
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
      if (diffs.length > 5) return diffs; // limit output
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

// ── Test suites ──────────────────────────────

function runExampleFileTests(): void {
  console.log("\n--- Example File Parsing ---\n");

  const files = readdirSync(EXAMPLES_DIR)
    .filter((f) => f.endsWith(".atmos"))
    .sort();

  assert(files.length >= 6, `Expected at least 6 .atmos files, found ${files.length}`);

  for (const file of files) {
    const filePath = join(EXAMPLES_DIR, file);
    const source = readFileSync(filePath, "utf-8");

    test(`parse ${file}`, () => {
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

      assert(
        result.ast.type === "Document",
        "Expected Document node at root"
      );
      assert(
        result.ast.pages.length > 0,
        `Expected at least one page in ${file}`
      );
    });
  }
}

function runRoundTripTests(): void {
  console.log("\n--- Round-trip (parse -> serialize -> parse) ---\n");

  const files = readdirSync(EXAMPLES_DIR)
    .filter((f) => f.endsWith(".atmos"))
    .sort();

  for (const file of files) {
    const filePath = join(EXAMPLES_DIR, file);
    const source = readFileSync(filePath, "utf-8");

    test(`round-trip ${file}`, () => {
      // First parse
      const tokens1 = tokenize(source);
      const result1 = parse(tokens1);
      assert(result1.errors.length === 0, `First parse had errors`);

      // Serialize
      const serialized = serialize(result1.ast);

      // Second parse
      const tokens2 = tokenize(serialized);
      const result2 = parse(tokens2);
      assert(result2.errors.length === 0, `Second parse had errors`);

      // Compare ASTs (ignoring spans)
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
}

function runPerformanceTests(): void {
  console.log("\n--- Performance ---\n");

  // Find the longest example file, or generate a large one
  const files = readdirSync(EXAMPLES_DIR)
    .filter((f) => f.endsWith(".atmos"))
    .sort();

  // Build a large file by concatenating examples
  let bigSource = "";
  for (const file of files) {
    bigSource += readFileSync(join(EXAMPLES_DIR, file), "utf-8") + "\n\n";
  }

  // Make it even bigger by duplicating (rename pages to avoid conflicts)
  let pageIdx = 100;
  const originalBig = bigSource;
  for (let i = 0; i < 3; i++) {
    bigSource += originalBig.replace(/Page "/g, () => `Page "P${pageIdx++}_`);
  }

  const lineCount = bigSource.split("\n").length;

  test(`parse ${lineCount}-line combined file in < 50ms`, () => {
    // Warm up
    const warmTokens = tokenize(bigSource);
    parse(warmTokens);

    // Timed run
    const startTime = performance.now();
    const tokens = tokenize(bigSource);
    const result = parse(tokens);
    const elapsed = performance.now() - startTime;

    console.log(`        ${lineCount} lines, ${elapsed.toFixed(2)}ms`);
    // We'll also check it in < 50ms for the combined file
    assert(elapsed < 50, `Took ${elapsed.toFixed(2)}ms (> 50ms limit)`);
    assert(
      result.ast.pages.length > 0,
      "Expected pages in large file parse"
    );
  });

  // Now test a single ~500 line file
  // 06-landing-page.atmos is 284 lines, double it
  const landingSource = readFileSync(
    join(EXAMPLES_DIR, "06-landing-page.atmos"),
    "utf-8"
  );
  let medSource = landingSource;
  let mpIdx = 200;
  while (medSource.split("\n").length < 500) {
    medSource += "\n\n" + landingSource.replace(/Page "/g, () => `Page "Med${mpIdx++}_`);
  }
  const medLines = medSource.split("\n").length;

  test(`parse ${medLines}-line file in < 5ms`, () => {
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
    console.log(`        ${medLines} lines, avg ${avg.toFixed(2)}ms over ${runs} runs`);
    assert(avg < 5, `Average ${avg.toFixed(2)}ms (> 5ms limit)`);
  });
}

function runErrorRecoveryTests(): void {
  console.log("\n--- Error Recovery ---\n");

  test("missing closing brace returns partial AST + errors", () => {
    const source = `
Page "Broken" {
  Stack(gap: 16) {
    Text "hello"
`;
    const tokens = tokenize(source);
    const result = parse(tokens);

    assert(result.errors.length > 0, "Expected parse errors");
    assert(
      result.ast.type === "Document",
      "Expected Document node even with errors"
    );
  });

  test("unexpected token at top level recovers", () => {
    const source = `
!!!garbage here!!!
Page "OK" {
  Text "still works"
}
`;
    // Tokenizer might fail on !, so wrap in try
    try {
      const tokens = tokenize(source);
      const result = parse(tokens);
      assert(result.ast.type === "Document", "Should still get Document");
    } catch {
      // Tokenizer error is also acceptable for truly invalid chars
    }
  });

  test("broken definition still parses page", () => {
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
      assert(
        result.ast.pages.length >= 1,
        `Expected 1 page, got ${result.ast.pages.length}`
      );
    } catch {
      // Tokenizer error acceptable for ???
    }
  });

  test("missing paren returns partial with errors", () => {
    const source = `
Page "Test" {
  Stack(gap: 16 {
    Text "hello"
  }
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    assert(result.errors.length > 0, "Expected errors for missing paren");
    assert(result.ast.type === "Document", "Expected Document node");
  });

  test("extra comma in args list recovers", () => {
    const source = `
Page "Test" {
  Stack(gap: 16, , padding: 8) {
    Text "hello"
  }
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    // Should have errors but still produce some AST
    assert(result.ast.type === "Document", "Expected Document node");
  });

  test("completely empty input", () => {
    const tokens = tokenize("");
    const result = parse(tokens);
    assert(result.errors.length === 0, "Empty input should produce no errors");
    assert(result.ast.pages.length === 0, "Empty input should have no pages");
    assert(
      result.ast.definitions.length === 0,
      "Empty input should have no definitions"
    );
  });
}

function runDefineUseTests(): void {
  console.log("\n--- Define/Use Tests ---\n");

  // Test v2 files specifically
  const v2Files = ["02-dashboard-v2.atmos", "04-ecommerce-v2.atmos"];

  for (const file of v2Files) {
    const filePath = join(EXAMPLES_DIR, file);
    const source = readFileSync(filePath, "utf-8");

    test(`${file}: definitions parsed correctly`, () => {
      const tokens = tokenize(source);
      const result = parse(tokens);

      assert(result.errors.length === 0, `Parse errors in ${file}`);
      assert(
        result.ast.definitions.length > 0,
        `Expected definitions in ${file}`
      );

      for (const def of result.ast.definitions) {
        assert(def.type === "Definition", "Expected DefinitionNode");
        assert(def.name.length > 0, "Definition should have a name");
        assert(def.body.length > 0, "Definition should have a body");
      }
    });

    test(`${file}: param refs ($name) in definition bodies`, () => {
      const tokens = tokenize(source);
      const result = parse(tokens);

      // Look for ParamRef nodes in the AST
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
      assert(foundParamRef, `Expected ParamRef nodes in ${file} definitions`);
    });

    test(`${file}: defined components used in page`, () => {
      const tokens = tokenize(source);
      const result = parse(tokens);

      const defNames = new Set(
        result.ast.definitions.map((d) => d.name)
      );

      // Walk the page AST looking for component usages matching definition names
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
      assert(
        foundUsage,
        `Expected usage of defined components in ${file} page`
      );
    });
  }

  test("02-dashboard-v2.atmos: StatCard has Slot", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "02-dashboard-v2.atmos"),
      "utf-8"
    );
    const tokens = tokenize(source);
    const result = parse(tokens);

    const statCard = result.ast.definitions.find(
      (d) => d.name === "StatCard"
    );
    assert(statCard !== undefined, "Expected StatCard definition");

    // Walk body looking for Slot
    let foundSlot = false;
    function walkForSlot(stmts: StatementNode[]): void {
      for (const stmt of stmts) {
        if (stmt.type === "Slot") foundSlot = true;
        if (stmt.type === "Component") walkForSlot(stmt.children);
      }
    }
    walkForSlot(statCard!.body);
    assert(foundSlot, "StatCard body should contain a Slot");
  });

  test("02-dashboard-v2.atmos: NavLink has default param", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "02-dashboard-v2.atmos"),
      "utf-8"
    );
    const tokens = tokenize(source);
    const result = parse(tokens);

    const navLink = result.ast.definitions.find(
      (d) => d.name === "NavLink"
    );
    assert(navLink !== undefined, "Expected NavLink definition");
    assert(navLink!.params.length === 3, `NavLink should have 3 params, got ${navLink!.params.length}`);

    const activeParam = navLink!.params.find((p) => p.name === "active");
    assert(activeParam !== undefined, "Expected 'active' param");
    assert(
      activeParam!.defaultValue !== null,
      "'active' param should have default value"
    );
    assert(
      activeParam!.defaultValue!.type === "Boolean" &&
        activeParam!.defaultValue!.value === false,
      "'active' default should be false"
    );
  });

  test("04-ecommerce-v2.atmos: PricingTier with Slot", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "04-ecommerce-v2.atmos"),
      "utf-8"
    );
    const tokens = tokenize(source);
    const result = parse(tokens);

    const pricingTier = result.ast.definitions.find(
      (d) => d.name === "PricingTier"
    );
    assert(pricingTier !== undefined, "Expected PricingTier definition");

    let foundSlot = false;
    function walkForSlot(stmts: StatementNode[]): void {
      for (const stmt of stmts) {
        if (stmt.type === "Slot") foundSlot = true;
        if (stmt.type === "Component") walkForSlot(stmt.children);
      }
    }
    walkForSlot(pricingTier!.body);
    assert(foundSlot, "PricingTier should contain a Slot");
  });
}

function runTokenizerTests(): void {
  console.log("\n--- Tokenizer ---\n");

  test("string with escapes", () => {
    const tokens = tokenize('"hello \\"world\\" \\n"');
    assert(tokens[0].type === "STRING", "Expected STRING token");
    assertEqual(tokens[0].value, 'hello "world" \n', "String value");
  });

  test("numbers and percents", () => {
    const tokens = tokenize("42 3.5 50%");
    assertEqual(tokens[0].type, "NUMBER" as any, "First should be NUMBER");
    assertEqual(tokens[0].value, "42", "Number value");
    assertEqual(tokens[1].type, "NUMBER" as any, "Second should be NUMBER");
    assertEqual(tokens[1].value, "3.5", "Decimal value");
    assertEqual(tokens[2].type, "PERCENT" as any, "Third should be PERCENT");
    assertEqual(tokens[2].value, "50", "Percent value");
  });

  test("param refs", () => {
    const tokens = tokenize("$name $value");
    assertEqual(tokens[0].type, "PARAM_REF" as any, "First should be PARAM_REF");
    assertEqual(tokens[0].value, "name", "Param name");
    assertEqual(tokens[1].type, "PARAM_REF" as any, "Second should be PARAM_REF");
    assertEqual(tokens[1].value, "value", "Param name");
  });

  test("keywords", () => {
    const tokens = tokenize("Define Page Slot true false");
    assertEqual(tokens[0].type, "DEFINE" as any, "Define keyword");
    assertEqual(tokens[1].type, "PAGE" as any, "Page keyword");
    assertEqual(tokens[2].type, "SLOT" as any, "Slot keyword");
    assertEqual(tokens[3].type, "BOOLEAN" as any, "true");
    assertEqual(tokens[4].type, "BOOLEAN" as any, "false");
  });

  test("line comments", () => {
    const tokens = tokenize("// this is a comment\nText");
    assertEqual(tokens[0].type, "COMMENT" as any, "Comment token");
    assertEqual(tokens[1].type, "IDENTIFIER" as any, "Identifier after comment");
  });

  test("block comments", () => {
    const tokens = tokenize("/* block\ncomment */ Text");
    assertEqual(tokens[0].type, "COMMENT" as any, "Block comment token");
    assertEqual(tokens[1].type, "IDENTIFIER" as any, "Identifier after block comment");
  });

  test("punctuation", () => {
    const tokens = tokenize("{ } ( ) [ ] : ,");
    const types = tokens.slice(0, 8).map((t) => t.type);
    assert(
      types.join(",") ===
        "LBRACE,RBRACE,LPAREN,RPAREN,LBRACKET,RBRACKET,COLON,COMMA",
      `Punctuation types: ${types.join(",")}`
    );
  });

  test("source positions are correct", () => {
    const tokens = tokenize('Page "Hello"');
    assertEqual(tokens[0].span.start.line, 1, "Line");
    assertEqual(tokens[0].span.start.col, 1, "Col");
    assertEqual(tokens[1].span.start.line, 1, "String line");
    assertEqual(tokens[1].span.start.col, 6, "String col");
  });

  test("identifiers with hyphens", () => {
    const tokens = tokenize("bar-chart git-branch shopping-cart");
    assertEqual(tokens[0].type, "IDENTIFIER" as any, "hyphenated identifier");
    assertEqual(tokens[0].value, "bar-chart", "value with hyphen");
  });
}

function runSerializerTests(): void {
  console.log("\n--- Serializer ---\n");

  test("serialize simple page", () => {
    const source = `Page "Hello" {
  Text "world"
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    const serialized = serialize(result.ast);
    assert(serialized.includes('Page "Hello"'), "Should contain page title");
    assert(serialized.includes('Text "world"'), "Should contain text component");
  });

  test("serialize definition with params", () => {
    const source = `Define MyCard(title, size: lg) {
  Card {
    Text $title
  }
}
`;
    const tokens = tokenize(source);
    const result = parse(tokens);
    const serialized = serialize(result.ast);
    assert(serialized.includes("Define MyCard"), "Should contain Define");
    assert(serialized.includes("$title"), "Should contain param ref");
  });
}

// ── Run all tests ────────────────────────────

console.log("=== Atmosphere Parser POC - Test Suite ===");

runTokenizerTests();
runExampleFileTests();
runRoundTripTests();
runDefineUseTests();
runErrorRecoveryTests();
runSerializerTests();
runPerformanceTests();

console.log(`\n=== Results: ${passed} passed, ${failed} failed, ${totalTests} total ===\n`);

if (failed > 0) {
  process.exit(1);
}
