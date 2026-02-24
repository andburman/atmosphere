// ── Source positions ────────────────────────────────

export interface SourcePos {
  line: number;   // 1-based
  col: number;    // 1-based
  offset: number; // 0-based byte offset
}

export interface SourceSpan {
  start: SourcePos;
  end: SourcePos;
}

// ── Token types ────────────────────────────────────

export enum TokenType {
  // Literals
  STRING = "STRING",
  NUMBER = "NUMBER",
  PERCENT = "PERCENT",
  BOOLEAN = "BOOLEAN",
  IDENTIFIER = "IDENTIFIER",
  PARAM_REF = "PARAM_REF",

  // Keywords
  DEFINE = "DEFINE",
  PAGE = "PAGE",
  SLOT = "SLOT",

  // Punctuation
  LBRACE = "LBRACE",       // {
  RBRACE = "RBRACE",       // }
  LPAREN = "LPAREN",       // (
  RPAREN = "RPAREN",       // )
  LBRACKET = "LBRACKET",   // [
  RBRACKET = "RBRACKET",   // ]
  COLON = "COLON",         // :
  COMMA = "COMMA",         // ,

  // Comments
  COMMENT = "COMMENT",

  // End of file
  EOF = "EOF",
}

export interface Token {
  type: TokenType;
  value: string;
  span: SourceSpan;
}

// ── AST node types ─────────────────────────────────

export type ASTNode =
  | DocumentNode
  | DefinitionNode
  | ParamDeclNode
  | PageNode
  | ComponentNode
  | SlotNode
  | NamedArgNode
  | StringNode
  | NumberNode
  | PercentNode
  | BooleanNode
  | EnumNode
  | ArrayNode
  | ParamRefNode
  | CommentNode;

export interface DocumentNode {
  type: "Document";
  definitions: DefinitionNode[];
  pages: PageNode[];
  span: SourceSpan;
}

export interface DefinitionNode {
  type: "Definition";
  name: string;
  params: ParamDeclNode[];
  body: StatementNode[];
  span: SourceSpan;
}

export interface ParamDeclNode {
  type: "ParamDecl";
  name: string;
  defaultValue: ValueNode | null;
  span: SourceSpan;
}

export interface PageNode {
  type: "Page";
  title: string | null;
  props: NamedArgNode[];
  children: StatementNode[];
  span: SourceSpan;
}

export interface ComponentNode {
  type: "Component";
  name: string;
  positionalArgs: ValueNode[];
  namedArgs: NamedArgNode[];
  children: StatementNode[];
  span: SourceSpan;
}

export interface SlotNode {
  type: "Slot";
  name: string | null;
  defaultContent: StatementNode[];
  span: SourceSpan;
}

export interface NamedArgNode {
  type: "NamedArg";
  name: string;
  value: ValueNode;
  span: SourceSpan;
}

// ── Value types ────────────────────────────────────

export type ValueNode =
  | StringNode
  | NumberNode
  | PercentNode
  | BooleanNode
  | EnumNode
  | ArrayNode
  | ParamRefNode;

export interface StringNode {
  type: "String";
  value: string;
  span: SourceSpan;
}

export interface NumberNode {
  type: "Number";
  value: number;
  span: SourceSpan;
}

export interface PercentNode {
  type: "Percent";
  value: number;
  span: SourceSpan;
}

export interface BooleanNode {
  type: "Boolean";
  value: boolean;
  span: SourceSpan;
}

export interface EnumNode {
  type: "Enum";
  value: string;
  span: SourceSpan;
}

export interface ArrayNode {
  type: "Array";
  elements: ValueNode[];
  span: SourceSpan;
}

export interface ParamRefNode {
  type: "ParamRef";
  name: string;
  span: SourceSpan;
}

export interface CommentNode {
  type: "Comment";
  text: string;
  span: SourceSpan;
}

// Statements inside blocks
export type StatementNode = ComponentNode | SlotNode | CommentNode;

// ── Parse result ───────────────────────────────────

export interface ParseError {
  message: string;
  span: SourceSpan;
}

export interface ParseResult {
  ast: DocumentNode;
  errors: ParseError[];
}
