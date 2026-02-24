import {
  Token,
  TokenType,
  SourceSpan,
  SourcePos,
  DocumentNode,
  DefinitionNode,
  ParamDeclNode,
  PageNode,
  ComponentNode,
  SlotNode,
  NamedArgNode,
  ValueNode,
  StringNode,
  NumberNode,
  PercentNode,
  BooleanNode,
  EnumNode,
  ArrayNode,
  ParamRefNode,
  CommentNode,
  StatementNode,
  ParseError,
  ParseResult,
} from "./types.js";

export class Parser {
  private tokens: Token[];
  private pos: number = 0;
  private errors: ParseError[] = [];

  constructor(tokens: Token[]) {
    // Filter out comments for the main parse, but we'll track them separately
    // Actually, we want to preserve comments as statement nodes. Let's keep them.
    this.tokens = tokens;
  }

  // ── Helpers ──────────────────────────────────

  private current(): Token {
    return this.tokens[this.pos];
  }

  private peek(offset: number = 0): Token {
    const idx = this.pos + offset;
    return idx < this.tokens.length
      ? this.tokens[idx]
      : this.tokens[this.tokens.length - 1]; // EOF
  }

  private at(type: TokenType): boolean {
    return this.current().type === type;
  }

  private atAny(...types: TokenType[]): boolean {
    return types.includes(this.current().type);
  }

  private advance(): Token {
    const tok = this.current();
    if (this.pos < this.tokens.length - 1) {
      this.pos++;
    }
    return tok;
  }

  private expect(type: TokenType, context?: string): Token {
    if (this.at(type)) {
      return this.advance();
    }
    const tok = this.current();
    const msg = context
      ? `Expected ${type} ${context}, got ${tok.type} '${tok.value}'`
      : `Expected ${type}, got ${tok.type} '${tok.value}'`;
    this.addError(msg, tok.span);
    // Return a synthetic token so parsing can continue
    return {
      type,
      value: "",
      span: tok.span,
    };
  }

  private skipComments(): CommentNode[] {
    const comments: CommentNode[] = [];
    while (this.at(TokenType.COMMENT)) {
      const tok = this.advance();
      comments.push({
        type: "Comment",
        text: tok.value,
        span: tok.span,
      });
    }
    return comments;
  }

  private addError(message: string, span: SourceSpan): void {
    this.errors.push({ message, span });
  }

  private makeSpan(start: SourcePos): SourceSpan {
    const prev = this.pos > 0 ? this.tokens[this.pos - 1] : this.current();
    return { start, end: prev.span.end };
  }

  /**
   * Error recovery: skip tokens until we find a sync point
   * (closing brace, Page, Define, or EOF)
   */
  private recover(): void {
    let braceDepth = 0;
    while (!this.at(TokenType.EOF)) {
      if (this.at(TokenType.LBRACE)) {
        braceDepth++;
        this.advance();
      } else if (this.at(TokenType.RBRACE)) {
        if (braceDepth === 0) {
          // Don't consume the RBRACE - let the caller handle it
          return;
        }
        braceDepth--;
        this.advance();
      } else if (
        braceDepth === 0 &&
        this.atAny(TokenType.PAGE, TokenType.DEFINE)
      ) {
        return;
      } else {
        this.advance();
      }
    }
  }

  // ── Parsing ──────────────────────────────────

  parse(): ParseResult {
    const start = this.current().span.start;
    const definitions: DefinitionNode[] = [];
    const pages: PageNode[] = [];

    while (!this.at(TokenType.EOF)) {
      const comments = this.skipComments();

      if (this.at(TokenType.EOF)) break;

      try {
        if (this.at(TokenType.DEFINE)) {
          definitions.push(this.parseDefinition(comments));
        } else if (this.at(TokenType.PAGE)) {
          pages.push(this.parsePage(comments));
        } else {
          this.addError(
            `Unexpected token at top level: ${this.current().type} '${this.current().value}'`,
            this.current().span
          );
          this.recover();
        }
      } catch (e) {
        if (e instanceof RecoverableParseError) {
          const posBefore = this.pos;
          this.recover();
          if (this.pos === posBefore && !this.at(TokenType.EOF)) {
            this.advance();
          }
        } else {
          throw e;
        }
      }
    }

    const ast: DocumentNode = {
      type: "Document",
      definitions,
      pages,
      span: this.makeSpan(start),
    };

    return { ast, errors: this.errors };
  }

  private parseDefinition(_leadingComments: CommentNode[]): DefinitionNode {
    const start = this.current().span.start;
    this.expect(TokenType.DEFINE, "at start of definition");

    const nameToken = this.expect(TokenType.IDENTIFIER, "for definition name");
    const name = nameToken.value;

    // Parse params
    let params: ParamDeclNode[] = [];
    if (this.at(TokenType.LPAREN)) {
      params = this.parseParamDecls();
    }

    // Parse body block
    const body = this.parseBlock();

    return {
      type: "Definition",
      name,
      params,
      body,
      span: this.makeSpan(start),
    };
  }

  private parseParamDecls(): ParamDeclNode[] {
    this.expect(TokenType.LPAREN);
    const params: ParamDeclNode[] = [];

    while (!this.at(TokenType.RPAREN) && !this.at(TokenType.EOF)) {
      this.skipComments();
      const paramStart = this.current().span.start;
      const nameToken = this.expect(
        TokenType.IDENTIFIER,
        "for parameter name"
      );

      let defaultValue: ValueNode | null = null;
      if (this.at(TokenType.COLON)) {
        this.advance(); // consume ':'
        defaultValue = this.parseValue();
      }

      params.push({
        type: "ParamDecl",
        name: nameToken.value,
        defaultValue,
        span: this.makeSpan(paramStart),
      });

      if (this.at(TokenType.COMMA)) {
        this.advance();
      } else {
        break;
      }
    }

    this.expect(TokenType.RPAREN, "after parameter list");
    return params;
  }

  private parsePage(_leadingComments: CommentNode[]): PageNode {
    const start = this.current().span.start;
    this.expect(TokenType.PAGE, "at start of page");

    // Optional title
    let title: string | null = null;
    if (this.at(TokenType.STRING)) {
      title = this.advance().value;
    }

    // Optional props
    let props: NamedArgNode[] = [];
    if (this.at(TokenType.LPAREN)) {
      props = this.parseNamedArgs();
    }

    // Block
    const children = this.parseBlock();

    return {
      type: "Page",
      title,
      props,
      children,
      span: this.makeSpan(start),
    };
  }

  private parseBlock(): StatementNode[] {
    this.expect(TokenType.LBRACE, "at start of block");
    const statements: StatementNode[] = [];

    while (!this.at(TokenType.RBRACE) && !this.at(TokenType.EOF)) {
      const comments = this.skipComments();
      for (const c of comments) {
        statements.push(c);
      }

      if (this.at(TokenType.RBRACE) || this.at(TokenType.EOF)) break;

      try {
        statements.push(this.parseStatement());
      } catch (e) {
        if (e instanceof RecoverableParseError) {
          this.addError(e.message, e.span);
          // Advance at least one token to avoid infinite loops
          const posBefore = this.pos;
          this.recover();
          if (this.pos === posBefore) {
            // Recovery didn't advance — force advance to avoid infinite loop
            if (!this.at(TokenType.EOF) && !this.at(TokenType.RBRACE)) {
              this.advance();
            } else {
              break;
            }
          }
        } else {
          throw e;
        }
      }
    }

    this.expect(TokenType.RBRACE, "at end of block");
    return statements;
  }

  private parseStatement(): StatementNode {
    if (this.at(TokenType.SLOT)) {
      return this.parseSlot();
    }
    if (this.at(TokenType.IDENTIFIER)) {
      return this.parseComponentExpr();
    }

    // Unexpected token in statement position
    const tok = this.current();
    throw new RecoverableParseError(
      `Unexpected token in statement: ${tok.type} '${tok.value}'`,
      tok.span
    );
  }

  private parseSlot(): SlotNode {
    const start = this.current().span.start;
    this.advance(); // consume 'Slot'

    let name: string | null = null;
    if (this.at(TokenType.STRING)) {
      name = this.advance().value;
    }

    let defaultContent: StatementNode[] = [];
    if (this.at(TokenType.LBRACE)) {
      defaultContent = this.parseBlock();
    }

    return {
      type: "Slot",
      name,
      defaultContent,
      span: this.makeSpan(start),
    };
  }

  private parseComponentExpr(): ComponentNode {
    const start = this.current().span.start;
    const nameToken = this.expect(TokenType.IDENTIFIER, "for component name");
    const name = nameToken.value;

    // Optional: positional string right after component name (before parens)
    // e.g., Text "hello" or Button "Click me"
    // This is a common pattern: ComponentName StringLiteral? Args? Block?
    let positionalArgs: ValueNode[] = [];
    let namedArgs: NamedArgNode[] = [];

    // Check for an inline argument before parens: Component "text" (...) or Component $param (...)
    if (this.at(TokenType.STRING)) {
      const strStart = this.current().span.start;
      const strVal = this.advance().value;
      positionalArgs.push({
        type: "String",
        value: strVal,
        span: this.makeSpan(strStart),
      });
    } else if (this.at(TokenType.PARAM_REF)) {
      const refStart = this.current().span.start;
      const refName = this.advance().value;
      positionalArgs.push({
        type: "ParamRef",
        name: refName,
        span: this.makeSpan(refStart),
      });
    }

    // Parse parenthesized args
    if (this.at(TokenType.LPAREN)) {
      const parsed = this.parseArgs();
      positionalArgs = [...positionalArgs, ...parsed.positional];
      namedArgs = parsed.named;
    }

    // Parse optional block
    let children: StatementNode[] = [];
    if (this.at(TokenType.LBRACE)) {
      children = this.parseBlock();
    }

    return {
      type: "Component",
      name,
      positionalArgs,
      namedArgs,
      children,
      span: this.makeSpan(start),
    };
  }

  private parseArgs(): { positional: ValueNode[]; named: NamedArgNode[] } {
    this.expect(TokenType.LPAREN);
    const positional: ValueNode[] = [];
    const named: NamedArgNode[] = [];

    while (!this.at(TokenType.RPAREN) && !this.at(TokenType.EOF)) {
      this.skipComments();
      if (this.at(TokenType.RPAREN)) break;

      // Determine if this is a named arg (IDENTIFIER : Value) or positional
      if (
        this.at(TokenType.IDENTIFIER) &&
        this.peek(1).type === TokenType.COLON
      ) {
        // Named argument
        const argStart = this.current().span.start;
        const argName = this.advance().value; // IDENTIFIER
        this.advance(); // COLON
        const value = this.parseValue();
        named.push({
          type: "NamedArg",
          name: argName,
          value,
          span: this.makeSpan(argStart),
        });
      } else {
        // Positional argument
        const value = this.parseValue();
        positional.push(value);
      }

      this.skipComments();
      if (this.at(TokenType.COMMA)) {
        this.advance();
      } else {
        break;
      }
    }

    this.skipComments();
    this.expect(TokenType.RPAREN, "after argument list");
    return { positional, named };
  }

  private parseNamedArgs(): NamedArgNode[] {
    this.expect(TokenType.LPAREN);
    const args: NamedArgNode[] = [];

    while (!this.at(TokenType.RPAREN) && !this.at(TokenType.EOF)) {
      this.skipComments();
      if (this.at(TokenType.RPAREN)) break;

      const argStart = this.current().span.start;
      const argName = this.expect(
        TokenType.IDENTIFIER,
        "for named argument"
      ).value;
      this.expect(TokenType.COLON, "after argument name");
      const value = this.parseValue();
      args.push({
        type: "NamedArg",
        name: argName,
        value,
        span: this.makeSpan(argStart),
      });

      this.skipComments();
      if (this.at(TokenType.COMMA)) {
        this.advance();
      } else {
        break;
      }
    }

    this.skipComments();
    this.expect(TokenType.RPAREN, "after named argument list");
    return args;
  }

  private parseValue(): ValueNode {
    const tok = this.current();
    const start = tok.span.start;

    switch (tok.type) {
      case TokenType.STRING: {
        this.advance();
        return {
          type: "String",
          value: tok.value,
          span: this.makeSpan(start),
        } satisfies StringNode;
      }

      case TokenType.NUMBER: {
        this.advance();
        return {
          type: "Number",
          value: parseFloat(tok.value),
          span: this.makeSpan(start),
        } satisfies NumberNode;
      }

      case TokenType.PERCENT: {
        this.advance();
        return {
          type: "Percent",
          value: parseFloat(tok.value),
          span: this.makeSpan(start),
        } satisfies PercentNode;
      }

      case TokenType.BOOLEAN: {
        this.advance();
        return {
          type: "Boolean",
          value: tok.value === "true",
          span: this.makeSpan(start),
        } satisfies BooleanNode;
      }

      case TokenType.PARAM_REF: {
        this.advance();
        return {
          type: "ParamRef",
          name: tok.value,
          span: this.makeSpan(start),
        } satisfies ParamRefNode;
      }

      case TokenType.LBRACKET: {
        return this.parseArray();
      }

      case TokenType.IDENTIFIER: {
        // Enum value (bare identifier used as a value)
        this.advance();
        return {
          type: "Enum",
          value: tok.value,
          span: this.makeSpan(start),
        } satisfies EnumNode;
      }

      default: {
        this.addError(
          `Expected a value, got ${tok.type} '${tok.value}'`,
          tok.span
        );
        // Return a placeholder string node
        this.advance();
        return {
          type: "String",
          value: "",
          span: this.makeSpan(start),
        };
      }
    }
  }

  private parseArray(): ArrayNode {
    const start = this.current().span.start;
    this.expect(TokenType.LBRACKET);
    const elements: ValueNode[] = [];

    while (!this.at(TokenType.RBRACKET) && !this.at(TokenType.EOF)) {
      this.skipComments();
      if (this.at(TokenType.RBRACKET)) break;

      elements.push(this.parseValue());

      if (this.at(TokenType.COMMA)) {
        this.advance();
      } else {
        break;
      }
    }

    this.expect(TokenType.RBRACKET, "at end of array");
    return {
      type: "Array",
      elements,
      span: this.makeSpan(start),
    };
  }
}

class RecoverableParseError extends Error {
  constructor(
    message: string,
    public span: SourceSpan
  ) {
    super(message);
    this.name = "RecoverableParseError";
  }
}

// ── Public API ─────────────────────────────────

export function parse(tokens: Token[]): ParseResult {
  const parser = new Parser(tokens);
  return parser.parse();
}
