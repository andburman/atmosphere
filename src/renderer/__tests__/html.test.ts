import { describe, it, expect } from "vitest";
import { tokenize } from "../../parser/tokenizer";
import { parse } from "../../parser/parser";
import { expandTemplates } from "../template";
import { renderPage } from "../html";

function render(source: string): string {
  const tokens = tokenize(source);
  const { ast } = parse(tokens);
  const { document } = expandTemplates(ast);
  return renderPage(document.pages[0]);
}

describe("HTML renderer", () => {
  it("renders basic components", () => {
    const html = render(`
Page "Test" {
  Stack(gap: 16) {
    Heading "Hello" (level: 2)
    Text "World" (color: muted)
    Button "Click" (variant: primary)
  }
}
`);
    expect(html).toContain("atmos-stack");
    expect(html).toContain("atmos-heading--2");
    expect(html).toContain("Hello");
    expect(html).toContain("atmos-text--muted");
    expect(html).toContain("atmos-button");
    expect(html).toContain("Click");
  });

  it("renders device frames", () => {
    const phone = render(`Page "Mobile" (frame: phone) { Text "hi" }`);
    expect(phone).toContain("atmos-frame-phone");

    const browser = render(`Page "Desktop" (frame: browser) { Text "hi" }`);
    expect(browser).toContain("atmos-frame-browser");
  });

  it("adds data-navigate-to attribute", () => {
    const html = render(`
Page "Home" {
  Button "Go to Login" (navigateTo: "Login")
  Link "Settings" (navigateTo: "Settings")
  Card(navigateTo: "Detail") {
    Text "Click me"
  }
}
`);
    expect(html).toContain('data-navigate-to="Login"');
    expect(html).toContain('data-navigate-to="Settings"');
    expect(html).toContain('data-navigate-to="Detail"');
  });

  it("does not add data-navigate-to when absent", () => {
    const html = render(`
Page "Test" {
  Button "Plain"
  Text "No nav"
}
`);
    expect(html).not.toContain("data-navigate-to");
  });

  it("renders table with columns", () => {
    const html = render(`
Page "Test" {
  Table(columns: ["Name", "Email"], rows: 3)
}
`);
    expect(html).toContain("atmos-table");
    expect(html).toContain("<th>Name</th>");
    expect(html).toContain("<th>Email</th>");
  });

  it("renders progress bar", () => {
    const html = render(`
Page "Test" {
  Progress(value: 75, max: 100)
}
`);
    expect(html).toContain("atmos-progress");
    expect(html).toContain('width: 75%');
  });

  it("renders expanded templates", () => {
    const html = render(`
Define MyCard(title) {
  Card {
    Heading $title (level: 3)
  }
}

Page "Test" {
  MyCard("Hello")
}
`);
    expect(html).toContain("atmos-card");
    expect(html).toContain("atmos-heading--3");
    expect(html).toContain("Hello");
    // Should not contain MyCard as a component
    expect(html).not.toContain("MyCard");
  });
});
