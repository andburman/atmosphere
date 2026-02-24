import {
  DocumentNode,
  DefinitionNode,
  PageNode,
  ComponentNode,
  SlotNode,
  NamedArgNode,
  ValueNode,
  StatementNode,
  ParamDeclNode,
  CommentNode,
} from "./types.js";

export function serialize(doc: DocumentNode): string {
  const lines: string[] = [];

  for (let i = 0; i < doc.definitions.length; i++) {
    if (i > 0) lines.push("");
    serializeDefinition(doc.definitions[i], 0, lines);
  }

  if (doc.definitions.length > 0 && doc.pages.length > 0) {
    lines.push("");
  }

  for (let i = 0; i < doc.pages.length; i++) {
    if (i > 0) lines.push("");
    serializePage(doc.pages[i], 0, lines);
  }

  return lines.join("\n") + "\n";
}

function indent(level: number): string {
  return "  ".repeat(level);
}

function serializeDefinition(
  def: DefinitionNode,
  level: number,
  lines: string[]
): void {
  const prefix = indent(level);
  let header = `${prefix}Define ${def.name}`;

  if (def.params.length > 0) {
    header += "(";
    header += def.params.map(serializeParamDecl).join(", ");
    header += ")";
  }

  header += " {";
  lines.push(header);
  serializeStatements(def.body, level + 1, lines);
  lines.push(`${prefix}}`);
}

function serializeParamDecl(param: ParamDeclNode): string {
  if (param.defaultValue !== null) {
    return `${param.name}: ${serializeValue(param.defaultValue)}`;
  }
  return param.name;
}

function serializePage(
  page: PageNode,
  level: number,
  lines: string[]
): void {
  const prefix = indent(level);
  let header = `${prefix}Page`;

  if (page.title !== null) {
    header += ` ${quoteString(page.title)}`;
  }

  if (page.props.length > 0) {
    header += " (";
    header += page.props.map(serializeNamedArg).join(", ");
    header += ")";
  }

  header += " {";
  lines.push(header);
  serializeStatements(page.children, level + 1, lines);
  lines.push(`${prefix}}`);
}

function serializeStatements(
  stmts: StatementNode[],
  level: number,
  lines: string[]
): void {
  for (const stmt of stmts) {
    serializeStatement(stmt, level, lines);
  }
}

function serializeStatement(
  stmt: StatementNode,
  level: number,
  lines: string[]
): void {
  switch (stmt.type) {
    case "Component":
      serializeComponent(stmt, level, lines);
      break;
    case "Slot":
      serializeSlot(stmt, level, lines);
      break;
    case "Comment":
      serializeComment(stmt, level, lines);
      break;
  }
}

function serializeComponent(
  comp: ComponentNode,
  level: number,
  lines: string[]
): void {
  const prefix = indent(level);
  let line = `${prefix}${comp.name}`;

  // First positional arg that's a string or param ref is serialized inline (before parens)
  let inlineValue: ValueNode | null = null;
  let remainingPositional = comp.positionalArgs;

  if (
    comp.positionalArgs.length > 0 &&
    (comp.positionalArgs[0].type === "String" || comp.positionalArgs[0].type === "ParamRef")
  ) {
    inlineValue = comp.positionalArgs[0];
    remainingPositional = comp.positionalArgs.slice(1);
  }

  if (inlineValue !== null) {
    line += ` ${serializeValue(inlineValue)}`;
  }

  // Build args list
  const argParts: string[] = [];
  for (const arg of remainingPositional) {
    argParts.push(serializeValue(arg));
  }
  for (const arg of comp.namedArgs) {
    argParts.push(serializeNamedArg(arg));
  }

  if (argParts.length > 0) {
    // Check if the args would be very long — if so, use multiline
    const argsStr = argParts.join(", ");
    if (argsStr.length > 80) {
      line += "(\n";
      for (let i = 0; i < argParts.length; i++) {
        const sep = i < argParts.length - 1 ? "," : "";
        line += `${indent(level + 1)}${argParts[i]}${sep}\n`;
      }
      line += `${prefix})`;
    } else {
      line += `(${argsStr})`;
    }
  }

  if (comp.children.length > 0) {
    line += " {";
    lines.push(line);
    serializeStatements(comp.children, level + 1, lines);
    lines.push(`${prefix}}`);
  } else {
    lines.push(line);
  }
}

function serializeSlot(
  slot: SlotNode,
  level: number,
  lines: string[]
): void {
  const prefix = indent(level);
  let line = `${prefix}Slot`;

  if (slot.name !== null) {
    line += ` ${quoteString(slot.name)}`;
  }

  if (slot.defaultContent.length > 0) {
    line += " {";
    lines.push(line);
    serializeStatements(slot.defaultContent, level + 1, lines);
    lines.push(`${prefix}}`);
  } else {
    lines.push(line);
  }
}

function serializeComment(
  comment: CommentNode,
  level: number,
  lines: string[]
): void {
  const prefix = indent(level);
  lines.push(`${prefix}// ${comment.text}`);
}

function serializeNamedArg(arg: NamedArgNode): string {
  return `${arg.name}: ${serializeValue(arg.value)}`;
}

function serializeValue(value: ValueNode): string {
  switch (value.type) {
    case "String":
      return quoteString(value.value);
    case "Number":
      return formatNumber(value.value);
    case "Percent":
      return `${formatNumber(value.value)}%`;
    case "Boolean":
      return value.value ? "true" : "false";
    case "Enum":
      return value.value;
    case "ParamRef":
      return `$${value.name}`;
    case "Array":
      return `[${value.elements.map(serializeValue).join(", ")}]`;
  }
}

function quoteString(s: string): string {
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")
    .replace(/\r/g, "\\r");
  return `"${escaped}"`;
}

function formatNumber(n: number): string {
  // Avoid floating point weirdness
  if (Number.isInteger(n)) {
    return n.toString();
  }
  return n.toString();
}
