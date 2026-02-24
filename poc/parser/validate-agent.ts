import { tokenize } from "./tokenizer.js";
import { parse } from "./parser.js";
import { readFileSync } from "fs";

const files = ["test-agent-chat.atmos", "test-agent-kanban.atmos", "test-agent-settings.atmos"];

for (const file of files) {
  const source = readFileSync(file, "utf-8");
  const lines = source.split("\n").length;
  try {
    const tokens = tokenize(source);
    const result = parse(tokens);
    const defs = result.ast.definitions.length;
    const pages = result.ast.pages.length;
    const errors = result.errors;

    if (errors.length === 0) {
      console.log(`PASS  ${file} (${lines} lines, ${defs} defs, ${pages} pages)`);
    } else {
      console.log(`FAIL  ${file} (${errors.length} errors):`);
      for (const e of errors) {
        console.log(`  line ${e.span.start.line}:${e.span.start.col}: ${e.message}`);
      }
    }
  } catch (e: any) {
    console.log(`CRASH ${file}: ${e.message}`);
  }
}
