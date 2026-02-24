import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { tokenize } from "../../parser/tokenizer";
import { parse } from "../../parser/parser";
import { expandTemplates } from "../template";
import type { ComponentNode, StatementNode } from "../../parser/types";

const EXAMPLES_DIR = join(__dirname, "../../../examples");

function parseSource(source: string) {
  const tokens = tokenize(source);
  return parse(tokens);
}

function findComponent(stmts: StatementNode[], name: string): ComponentNode | undefined {
  for (const stmt of stmts) {
    if (stmt.type === "Component") {
      if (stmt.name === name) return stmt;
      const found = findComponent(stmt.children, name);
      if (found) return found;
    }
  }
  return undefined;
}

function collectComponentNames(stmts: StatementNode[]): string[] {
  const names: string[] = [];
  for (const stmt of stmts) {
    if (stmt.type === "Component") {
      names.push(stmt.name);
      names.push(...collectComponentNames(stmt.children));
    }
  }
  return names;
}

// ── Basic Expansion ──────────────────────────

describe("Template expansion", () => {
  it("expands a simple definition with positional args", () => {
    const source = `
Define Greeting(name) {
  Text $name (weight: bold)
}

Page "Test" {
  Greeting("Alice")
  Greeting("Bob")
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    expect(document.definitions).toHaveLength(0); // consumed
    expect(document.pages).toHaveLength(1);

    const page = document.pages[0];
    // Each Greeting should be expanded to a Text component
    expect(page.children).toHaveLength(2);
    expect(page.children[0].type).toBe("Component");
    expect((page.children[0] as ComponentNode).name).toBe("Text");

    // First arg should be substituted
    const text1 = page.children[0] as ComponentNode;
    expect(text1.positionalArgs[0].type).toBe("String");
    expect((text1.positionalArgs[0] as { value: string }).value).toBe("Alice");

    const text2 = page.children[1] as ComponentNode;
    expect((text2.positionalArgs[0] as { value: string }).value).toBe("Bob");
  });

  it("expands with named args", () => {
    const source = `
Define Box(color: primary, size: md) {
  Card(variant: $color, size: $size)
}

Page "Test" {
  Box(color: danger, size: lg)
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    const card = document.pages[0].children[0] as ComponentNode;
    expect(card.name).toBe("Card");
    // Named args should have substituted values
    const variant = card.namedArgs.find((a) => a.name === "variant");
    expect(variant?.value.type).toBe("Enum");
    expect((variant?.value as { value: string }).value).toBe("danger");
  });

  it("applies default values for missing args", () => {
    const source = `
Define Box(color: primary, size: md) {
  Card(variant: $color, size: $size)
}

Page "Test" {
  Box
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    const card = document.pages[0].children[0] as ComponentNode;
    const variant = card.namedArgs.find((a) => a.name === "variant");
    expect((variant?.value as { value: string }).value).toBe("primary");
    const size = card.namedArgs.find((a) => a.name === "size");
    expect((size?.value as { value: string }).value).toBe("md");
  });

  it("handles Slot with children", () => {
    const source = `
Define Wrapper(title) {
  Card {
    Text $title (weight: bold)
    Slot
  }
}

Page "Test" {
  Wrapper("My Title") {
    Text "Child content"
    Button "Click"
  }
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    // Wrapper expands to Card with 3 children: Text, Text, Button
    const card = document.pages[0].children[0] as ComponentNode;
    expect(card.name).toBe("Card");
    expect(card.children).toHaveLength(3);
    expect((card.children[0] as ComponentNode).name).toBe("Text");
    expect((card.children[1] as ComponentNode).name).toBe("Text");
    expect((card.children[2] as ComponentNode).name).toBe("Button");
  });

  it("uses Slot default content when no children provided", () => {
    const source = `
Define Wrapper(title) {
  Card {
    Text $title
    Slot {
      Text "Default content" (color: muted)
    }
  }
}

Page "Test" {
  Wrapper("Title")
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    const card = document.pages[0].children[0] as ComponentNode;
    expect(card.children).toHaveLength(2);
    // Second child should be the default content
    const defaultText = card.children[1] as ComponentNode;
    expect(defaultText.name).toBe("Text");
    expect((defaultText.positionalArgs[0] as { value: string }).value).toBe(
      "Default content"
    );
  });

  it("removes Slot when no children and no default", () => {
    const source = `
Define Wrapper {
  Card {
    Text "Header"
    Slot
    Text "Footer"
  }
}

Page "Test" {
  Wrapper
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    const card = document.pages[0].children[0] as ComponentNode;
    // Slot should disappear, leaving just Header and Footer
    expect(card.children).toHaveLength(2);
    expect((card.children[0] as ComponentNode).name).toBe("Text");
    expect((card.children[1] as ComponentNode).name).toBe("Text");
  });

  it("handles nested expansion (definition using another definition)", () => {
    const source = `
Define Badge(label) {
  Text $label (size: xs, color: accent)
}

Define StatusCard(title, status) {
  Card {
    Row {
      Text $title
      Badge($status)
    }
  }
}

Page "Test" {
  StatusCard("Server", "Online")
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    // StatusCard → Card → Row → [Text, Text (expanded Badge)]
    const card = document.pages[0].children[0] as ComponentNode;
    expect(card.name).toBe("Card");
    const row = card.children[0] as ComponentNode;
    expect(row.name).toBe("Row");
    expect(row.children).toHaveLength(2);
    // Badge should be expanded to Text
    const badge = row.children[1] as ComponentNode;
    expect(badge.name).toBe("Text");
    expect((badge.positionalArgs[0] as { value: string }).value).toBe("Online");
  });

  it("detects recursive expansion and errors", () => {
    const source = `
Define Loop {
  Card {
    Loop
  }
}

Page "Test" {
  Loop
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toContain("Maximum template expansion depth");
  });

  it("leaves non-defined components untouched", () => {
    const source = `
Define MyCard(title) {
  Card {
    Text $title
  }
}

Page "Test" {
  Stack(gap: 16) {
    MyCard("Hello")
    Button "Click me"
    Input(placeholder: "Type...")
  }
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    const stack = document.pages[0].children[0] as ComponentNode;
    expect(stack.name).toBe("Stack");
    expect(stack.children).toHaveLength(3);

    // MyCard expanded to Card
    expect((stack.children[0] as ComponentNode).name).toBe("Card");
    // Button and Input unchanged
    expect((stack.children[1] as ComponentNode).name).toBe("Button");
    expect((stack.children[2] as ComponentNode).name).toBe("Input");
  });

  it("converts unresolved param refs to empty string", () => {
    const source = `
Define Broken(a) {
  Text $b
}

Page "Test" {
  Broken("value")
}
`;
    const { ast } = parseSource(source);
    const { document, errors } = expandTemplates(ast);

    // $b is not a declared param, should become empty string
    const text = document.pages[0].children[0] as ComponentNode;
    expect(text.positionalArgs[0].type).toBe("String");
    expect((text.positionalArgs[0] as { value: string }).value).toBe("");
  });
});

// ── Real Example Files ───────────────────────

describe("Template expansion on example files", () => {
  it("expands 02-dashboard-v2.atmos correctly", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "02-dashboard-v2.atmos"),
      "utf-8"
    );
    const { ast } = parseSource(source);

    // Should have definitions before expansion
    expect(ast.definitions.length).toBeGreaterThan(0);
    const defNames = ast.definitions.map((d) => d.name);
    expect(defNames).toContain("StatCard");
    expect(defNames).toContain("NavLink");
    expect(defNames).toContain("ActivityItem");

    const { document, errors } = expandTemplates(ast);

    expect(errors).toHaveLength(0);
    expect(document.definitions).toHaveLength(0);

    // After expansion, no StatCard/NavLink/ActivityItem component names should remain
    const allNames = collectComponentNames(document.pages[0].children);
    expect(allNames).not.toContain("StatCard");
    expect(allNames).not.toContain("NavLink");
    expect(allNames).not.toContain("ActivityItem");

    // But their expanded content should be present
    expect(allNames).toContain("Card"); // from StatCard
    expect(allNames).toContain("Link"); // from NavLink
    expect(allNames).toContain("Text"); // from ActivityItem
  });

  it("expands 04-ecommerce-v2.atmos correctly", () => {
    const source = readFileSync(
      join(EXAMPLES_DIR, "04-ecommerce-v2.atmos"),
      "utf-8"
    );
    const { ast } = parseSource(source);
    expect(ast.definitions.length).toBeGreaterThan(0);

    const { document, errors } = expandTemplates(ast);
    expect(errors).toHaveLength(0);
    expect(document.definitions).toHaveLength(0);
    expect(document.pages.length).toBeGreaterThan(0);
  });
});
