import type {
  DocumentNode,
  PageNode,
  ComponentNode,
  StatementNode,
  NamedArgNode,
  ValueNode,
} from "../parser/types";

/**
 * Render an expanded AST page to an HTML string.
 * Each component maps to HTML elements with atmos-* CSS classes.
 */
export function renderPage(page: PageNode): string {
  const frame = getNamedArg(page.props, "frame");
  const frameType = frame ? valueToString(frame) : null;

  const inner = renderStatements(page.children);

  if (frameType === "phone") {
    return `<div class="atmos-frame-phone"><div class="atmos-frame-content">${inner}</div></div>`;
  }
  if (frameType === "browser") {
    return `<div class="atmos-frame-browser"><div class="atmos-frame-content">${inner}</div></div>`;
  }
  if (frameType === "tablet") {
    return `<div class="atmos-frame-tablet"><div class="atmos-frame-content">${inner}</div></div>`;
  }

  // No frame — render as plain content
  return `<div class="atmos-page">${inner}</div>`;
}

function renderStatements(stmts: StatementNode[]): string {
  return stmts
    .map((stmt) => {
      if (stmt.type === "Comment") return "";
      if (stmt.type === "Slot") return ""; // Slots should be resolved by template expansion
      if (stmt.type === "Component") return renderComponent(stmt);
      return "";
    })
    .join("");
}

function renderComponent(comp: ComponentNode): string {
  const renderer = COMPONENT_RENDERERS[comp.name];
  let html: string;
  if (renderer) {
    html = renderer(comp);
  } else {
    html = renderGenericComponent(comp);
  }

  // Add navigateTo data attribute if present
  const navigateTo = getNamedArg(comp.namedArgs, "navigateTo");
  if (navigateTo) {
    const target = valueToString(navigateTo);
    // Insert data attribute into the first opening tag
    html = html.replace(/^(<\w+)/, `$1 data-navigate-to="${escapeHtml(target)}"`);
  }

  return html;
}

// ── Helpers ──────────────────────────────────

function getNamedArg(args: NamedArgNode[], name: string): ValueNode | undefined {
  return args.find((a) => a.name === name)?.value;
}

function valueToString(value: ValueNode): string {
  switch (value.type) {
    case "String": return value.value;
    case "Number": return String(value.value);
    case "Percent": return `${value.value}%`;
    case "Boolean": return String(value.value);
    case "Enum": return value.value;
    case "ParamRef": return `$${value.name}`;
    case "Array": return "";
  }
}

function valueToNumber(value: ValueNode): number | undefined {
  if (value.type === "Number") return value.value;
  if (value.type === "Percent") return value.value;
  return undefined;
}

function getPositionalString(comp: ComponentNode, index: number): string {
  const arg = comp.positionalArgs[index];
  if (!arg) return "";
  return valueToString(arg);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildStyle(comp: ComponentNode): string {
  const parts: string[] = [];

  const padding = getNamedArg(comp.namedArgs, "padding");
  if (padding) parts.push(`padding: ${valueToString(padding)}px`);

  const gap = getNamedArg(comp.namedArgs, "gap");
  if (gap) parts.push(`gap: ${valueToString(gap)}px`);

  const width = getNamedArg(comp.namedArgs, "width");
  if (width) {
    const ws = valueToString(width);
    if (ws === "fill") {
      parts.push("flex: 1; min-width: 0");
    } else if (ws.endsWith("%")) {
      parts.push(`width: ${ws}`);
    } else {
      parts.push(`width: ${ws}px`);
    }
  }

  const height = getNamedArg(comp.namedArgs, "height");
  if (height) {
    const hs = valueToString(height);
    if (hs === "fill") {
      parts.push("flex: 1; min-height: 0");
    } else if (hs.endsWith("%")) {
      parts.push(`height: ${hs}`);
    } else {
      parts.push(`height: ${hs}px`);
    }
  }

  const align = getNamedArg(comp.namedArgs, "align");
  if (align) {
    const a = valueToString(align);
    if (a === "center") parts.push("align-items: center");
    else if (a === "end") parts.push("align-items: flex-end");
    else if (a === "start") parts.push("align-items: flex-start");
    else if (a === "stretch") parts.push("align-items: stretch");
  }

  const justify = getNamedArg(comp.namedArgs, "justify");
  if (justify) {
    const j = valueToString(justify);
    if (j === "center") parts.push("justify-content: center");
    else if (j === "end") parts.push("justify-content: flex-end");
    else if (j === "between") parts.push("justify-content: space-between");
    else if (j === "around") parts.push("justify-content: space-around");
  }

  return parts.length > 0 ? ` style="${parts.join("; ")}"` : "";
}

// ── Component Renderers ──────────────────────

type ComponentRenderer = (comp: ComponentNode) => string;

const COMPONENT_RENDERERS: Record<string, ComponentRenderer> = {
  // Layout
  Stack: (comp) => {
    const style = buildStyle(comp);
    const children = renderStatements(comp.children);
    return `<div class="atmos-stack"${style}>${children}</div>`;
  },

  Row: (comp) => {
    const style = buildStyle(comp);
    const children = renderStatements(comp.children);
    return `<div class="atmos-row"${style}>${children}</div>`;
  },

  Center: (comp) => {
    const style = buildStyle(comp);
    const children = renderStatements(comp.children);
    return `<div class="atmos-center"${style}>${children}</div>`;
  },

  Grid: (comp) => {
    const cols = getNamedArg(comp.namedArgs, "cols");
    const colCount = cols ? valueToNumber(cols.type === "Number" ? cols : cols) ?? 2 : 2;
    const style = buildStyle(comp);
    const colStyle = `grid-template-columns: repeat(${colCount}, 1fr)`;
    const fullStyle = style
      ? style.replace('style="', `style="${colStyle}; `)
      : ` style="${colStyle}"`;
    const children = renderStatements(comp.children);
    return `<div class="atmos-grid"${fullStyle}>${children}</div>`;
  },

  Spacer: (comp) => {
    const h = getNamedArg(comp.namedArgs, "height");
    const w = getNamedArg(comp.namedArgs, "width");
    if (h && valueToString(h) === "fill") {
      return `<div class="atmos-spacer atmos-spacer--fill"></div>`;
    }
    if (w && valueToString(w) === "fill") {
      return `<div class="atmos-spacer atmos-spacer--fill"></div>`;
    }
    const height = h ? valueToString(h) : "16";
    const width = w ? valueToString(w) : undefined;
    let style = `height: ${height}px`;
    if (width) style += `; width: ${width}px`;
    return `<div class="atmos-spacer" style="${style}"></div>`;
  },

  Divider: () => `<div class="atmos-divider"></div>`,

  // Typography
  Heading: (comp) => {
    const text = getPositionalString(comp, 0);
    const level = getNamedArg(comp.namedArgs, "level");
    const lvl = level ? valueToNumber(level) ?? 2 : 2;
    const tag = `h${Math.min(Math.max(lvl, 1), 4)}`;
    return `<${tag} class="atmos-heading atmos-heading--${lvl}">${escapeHtml(text)}</${tag}>`;
  },

  Text: (comp) => {
    const text = getPositionalString(comp, 0);
    const classes = ["atmos-text"];

    const size = getNamedArg(comp.namedArgs, "size");
    if (size) classes.push(`atmos-text--${valueToString(size)}`);

    const weight = getNamedArg(comp.namedArgs, "weight");
    if (weight) classes.push(`atmos-text--${valueToString(weight)}`);

    const color = getNamedArg(comp.namedArgs, "color");
    if (color) classes.push(`atmos-text--${valueToString(color)}`);

    return `<span class="${classes.join(" ")}">${escapeHtml(text)}</span>`;
  },

  Link: (comp) => {
    const text = getPositionalString(comp, 0);
    const active = getNamedArg(comp.namedArgs, "active");
    const isActive = active && valueToString(active) === "true";
    const classes = ["atmos-sidebar-link"];
    if (isActive) classes.push("atmos-sidebar-link--active");

    const icon = getNamedArg(comp.namedArgs, "icon");
    const iconHtml = icon
      ? `<div class="atmos-icon atmos-icon--sm"></div>`
      : "";

    return `<a class="${classes.join(" ")}">${iconHtml}${escapeHtml(text)}</a>`;
  },

  // Buttons
  Button: (comp) => {
    const text = getPositionalString(comp, 0);
    const classes = ["atmos-button"];

    const variant = getNamedArg(comp.namedArgs, "variant");
    if (variant) classes.push(`atmos-button--${valueToString(variant)}`);

    const size = getNamedArg(comp.namedArgs, "size");
    if (size) classes.push(`atmos-button--${valueToString(size)}`);

    const width = getNamedArg(comp.namedArgs, "width");
    if (width && valueToString(width) === "fill") classes.push("atmos-button--fill");

    return `<button class="${classes.join(" ")}">${escapeHtml(text)}</button>`;
  },

  IconButton: (comp) => {
    const classes = ["atmos-icon-button"];
    const variant = getNamedArg(comp.namedArgs, "variant");
    if (variant) classes.push(`atmos-icon-button--${valueToString(variant)}`);
    return `<div class="${classes.join(" ")}"><div class="atmos-icon atmos-icon--sm"></div></div>`;
  },

  // Inputs
  Input: (comp) => {
    const label = getNamedArg(comp.namedArgs, "label");
    const placeholder = getNamedArg(comp.namedArgs, "placeholder");
    const ph = placeholder ? valueToString(placeholder) : "";
    const style = buildStyle(comp);

    let html = "";
    if (label) {
      html += `<div class="atmos-input-group">`;
      html += `<span class="atmos-input-label">${escapeHtml(valueToString(label))}</span>`;
    }
    html += `<div class="atmos-input"${style}>${escapeHtml(ph)}</div>`;
    if (label) {
      html += `</div>`;
    }
    return html;
  },

  Textarea: (comp) => {
    const placeholder = getNamedArg(comp.namedArgs, "placeholder");
    const ph = placeholder ? valueToString(placeholder) : "";
    return `<div class="atmos-textarea">${escapeHtml(ph)}</div>`;
  },

  Select: (comp) => {
    const placeholder = getNamedArg(comp.namedArgs, "placeholder");
    const ph = placeholder ? valueToString(placeholder) : "Select...";
    return `<div class="atmos-select">${escapeHtml(ph)}</div>`;
  },

  Toggle: (comp) => {
    const on = getNamedArg(comp.namedArgs, "value");
    const isOn = on && valueToString(on) === "true";
    const cls = isOn ? "atmos-toggle atmos-toggle--on" : "atmos-toggle";
    return `<div class="${cls}"></div>`;
  },

  Checkbox: (comp) => {
    const text = getPositionalString(comp, 0);
    const checked = getNamedArg(comp.namedArgs, "checked");
    const cls = checked && valueToString(checked) === "true"
      ? "atmos-checkbox atmos-checkbox--checked"
      : "atmos-checkbox";
    return `<div class="${cls}">${escapeHtml(text)}</div>`;
  },

  Radio: (comp) => {
    const text = getPositionalString(comp, 0);
    const selected = getNamedArg(comp.namedArgs, "selected");
    const cls = selected && valueToString(selected) === "true"
      ? "atmos-radio atmos-radio--selected"
      : "atmos-radio";
    return `<div class="${cls}">${escapeHtml(text)}</div>`;
  },

  // Containers
  Card: (comp) => {
    const style = buildStyle(comp);
    const title = getNamedArg(comp.namedArgs, "title");
    let html = `<div class="atmos-card"${style}>`;
    if (title) {
      html += `<div class="atmos-card-title">${escapeHtml(valueToString(title))}</div>`;
    }
    html += renderStatements(comp.children);
    html += `</div>`;
    return html;
  },

  Modal: (comp) => {
    const title = getNamedArg(comp.namedArgs, "title");
    let html = `<div class="atmos-modal">`;
    if (title) {
      html += `<div class="atmos-heading atmos-heading--3" style="margin-bottom: 16px">${escapeHtml(valueToString(title))}</div>`;
    }
    html += renderStatements(comp.children);
    html += `</div>`;
    return html;
  },

  // Navigation
  Navbar: (comp) => {
    const style = buildStyle(comp);
    return `<div class="atmos-navbar"${style}>${renderStatements(comp.children)}</div>`;
  },

  Sidebar: (comp) => {
    const style = buildStyle(comp);
    return `<div class="atmos-sidebar"${style}>${renderStatements(comp.children)}</div>`;
  },

  Tabs: (comp) => {
    const children = renderStatements(comp.children);
    return `<div class="atmos-tabs">${children}</div>`;
  },

  Tab: (comp) => {
    const text = getPositionalString(comp, 0);
    const active = getNamedArg(comp.namedArgs, "active");
    const cls = active && valueToString(active) === "true"
      ? "atmos-tab atmos-tab--active"
      : "atmos-tab";
    return `<div class="${cls}">${escapeHtml(text)}</div>`;
  },

  TabBar: (comp) => {
    return `<div class="atmos-tabbar">${renderStatements(comp.children)}</div>`;
  },

  TabBarItem: (comp) => {
    const text = getPositionalString(comp, 0);
    const active = getNamedArg(comp.namedArgs, "active");
    const cls = active && valueToString(active) === "true"
      ? "atmos-tabbar-item atmos-tabbar-item--active"
      : "atmos-tabbar-item";
    return `<div class="${cls}">${escapeHtml(text)}</div>`;
  },

  Breadcrumbs: (comp) => {
    const text = getPositionalString(comp, 0);
    return `<div class="atmos-breadcrumbs">${escapeHtml(text)}</div>`;
  },

  // Data Display
  Avatar: (comp) => {
    const name = getNamedArg(comp.namedArgs, "name");
    const size = getNamedArg(comp.namedArgs, "size");
    const sizeVal = size ? valueToNumber(size) : 32;
    let sizeClass = "atmos-avatar--md";
    if (sizeVal && sizeVal <= 24) sizeClass = "atmos-avatar--sm";
    else if (sizeVal && sizeVal >= 40 && sizeVal < 60) sizeClass = "atmos-avatar--lg";
    else if (sizeVal && sizeVal >= 60) sizeClass = "atmos-avatar--xl";

    const initials = name
      ? valueToString(name).split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2)
      : "";

    return `<div class="atmos-avatar ${sizeClass}">${escapeHtml(initials)}</div>`;
  },

  Badge: (comp) => {
    const text = getPositionalString(comp, 0);
    const variant = getNamedArg(comp.namedArgs, "variant");
    const cls = variant
      ? `atmos-badge atmos-badge--${valueToString(variant)}`
      : "atmos-badge";
    return `<span class="${cls}">${escapeHtml(text)}</span>`;
  },

  Icon: (comp) => {
    const size = getNamedArg(comp.namedArgs, "size");
    const sizeClass = size ? `atmos-icon--${valueToString(size)}` : "";
    return `<div class="atmos-icon ${sizeClass}"></div>`;
  },

  Progress: (comp) => {
    const value = getNamedArg(comp.namedArgs, "value");
    const max = getNamedArg(comp.namedArgs, "max");
    const v = value ? valueToNumber(value) ?? 0 : 0;
    const m = max ? valueToNumber(max) ?? 100 : 100;
    const pct = Math.min(100, Math.max(0, (v / m) * 100));
    return `<div class="atmos-progress"><div class="atmos-progress__bar" style="width: ${pct}%"></div></div>`;
  },

  Image: (comp) => {
    const alt = getNamedArg(comp.namedArgs, "alt");
    const text = alt ? valueToString(alt) : "Image";
    const style = buildStyle(comp);
    return `<div class="atmos-image"${style}>${escapeHtml(text)}</div>`;
  },

  Table: (comp) => {
    const columns = getNamedArg(comp.namedArgs, "columns");
    const rows = getNamedArg(comp.namedArgs, "rows");
    const rowCount = rows ? valueToNumber(rows) ?? 5 : 5;

    let html = `<table class="atmos-table">`;

    if (columns && columns.type === "Array") {
      html += `<thead><tr>`;
      for (const col of columns.elements) {
        html += `<th>${escapeHtml(valueToString(col))}</th>`;
      }
      html += `</tr></thead>`;

      html += `<tbody>`;
      for (let r = 0; r < rowCount; r++) {
        html += `<tr>`;
        for (let c = 0; c < columns.elements.length; c++) {
          html += `<td>---</td>`;
        }
        html += `</tr>`;
      }
      html += `</tbody>`;
    }

    html += `</table>`;
    return html;
  },
};

function renderGenericComponent(comp: ComponentNode): string {
  const style = buildStyle(comp);
  const text = getPositionalString(comp, 0);
  const children = renderStatements(comp.children);
  const content = text ? escapeHtml(text) : "";

  if (comp.children.length > 0) {
    return `<div class="atmos-stack"${style}>${content}${children}</div>`;
  }
  if (content) {
    return `<span class="atmos-text">${content}</span>`;
  }
  return `<div${style}></div>`;
}
