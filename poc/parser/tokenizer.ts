import { Token, TokenType, SourcePos, SourceSpan } from "./types.js";

const KEYWORDS: Record<string, TokenType> = {
  Define: TokenType.DEFINE,
  Page: TokenType.PAGE,
  Slot: TokenType.SLOT,
  true: TokenType.BOOLEAN,
  false: TokenType.BOOLEAN,
};

const PUNCTUATION: Record<string, TokenType> = {
  "{": TokenType.LBRACE,
  "}": TokenType.RBRACE,
  "(": TokenType.LPAREN,
  ")": TokenType.RPAREN,
  "[": TokenType.LBRACKET,
  "]": TokenType.RBRACKET,
  ":": TokenType.COLON,
  ",": TokenType.COMMA,
};

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isIdentStart(ch: string): boolean {
  return (
    (ch >= "a" && ch <= "z") ||
    (ch >= "A" && ch <= "Z") ||
    ch === "_"
  );
}

function isIdentChar(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch) || ch === "-";
}

export class TokenizerError extends Error {
  constructor(
    message: string,
    public pos: SourcePos
  ) {
    super(`${message} at line ${pos.line}, col ${pos.col}`);
    this.name = "TokenizerError";
  }
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let offset = 0;
  let line = 1;
  let col = 1;

  function pos(): SourcePos {
    return { line, col, offset };
  }

  function peek(): string {
    return offset < source.length ? source[offset] : "\0";
  }

  function peekAt(delta: number): string {
    const idx = offset + delta;
    return idx < source.length ? source[idx] : "\0";
  }

  function advance(): string {
    const ch = source[offset];
    offset++;
    if (ch === "\n") {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  }

  function makeSpan(start: SourcePos): SourceSpan {
    return { start, end: pos() };
  }

  function addToken(type: TokenType, value: string, start: SourcePos): void {
    tokens.push({ type, value, span: makeSpan(start) });
  }

  function skipWhitespace(): void {
    while (offset < source.length && isWhitespace(peek())) {
      advance();
    }
  }

  function readString(): string {
    // Opening quote already consumed by caller detection
    const quote = advance(); // consume "
    let result = "";
    while (offset < source.length) {
      const ch = peek();
      if (ch === "\\") {
        advance();
        const escaped = advance();
        switch (escaped) {
          case '"':
            result += '"';
            break;
          case "\\":
            result += "\\";
            break;
          case "n":
            result += "\n";
            break;
          case "t":
            result += "\t";
            break;
          case "r":
            result += "\r";
            break;
          default:
            result += escaped;
        }
      } else if (ch === quote) {
        advance(); // consume closing quote
        return result;
      } else {
        result += advance();
      }
    }
    throw new TokenizerError("Unterminated string literal", pos());
  }

  function readNumber(): { value: string; isPercent: boolean } {
    let value = "";
    // Optional leading minus handled if needed
    while (offset < source.length && isDigit(peek())) {
      value += advance();
    }
    if (peek() === "." && isDigit(peekAt(1))) {
      value += advance(); // consume "."
      while (offset < source.length && isDigit(peek())) {
        value += advance();
      }
    }
    const isPercent = peek() === "%";
    if (isPercent) {
      advance(); // consume "%"
    }
    return { value, isPercent };
  }

  function readIdentifier(): string {
    let value = "";
    while (offset < source.length && isIdentChar(peek())) {
      value += advance();
    }
    return value;
  }

  function readLineComment(): string {
    let text = "";
    // Skip the //
    advance();
    advance();
    while (offset < source.length && peek() !== "\n") {
      text += advance();
    }
    return text.trim();
  }

  function readBlockComment(): string {
    let text = "";
    // Skip the /*
    advance();
    advance();
    while (offset < source.length) {
      if (peek() === "*" && peekAt(1) === "/") {
        advance(); // *
        advance(); // /
        return text.trim();
      }
      text += advance();
    }
    throw new TokenizerError("Unterminated block comment", pos());
  }

  while (offset < source.length) {
    skipWhitespace();
    if (offset >= source.length) break;

    const start = pos();
    const ch = peek();

    // Comments
    if (ch === "/" && peekAt(1) === "/") {
      const text = readLineComment();
      addToken(TokenType.COMMENT, text, start);
      continue;
    }
    if (ch === "/" && peekAt(1) === "*") {
      const text = readBlockComment();
      addToken(TokenType.COMMENT, text, start);
      continue;
    }

    // String literals
    if (ch === '"') {
      const value = readString();
      addToken(TokenType.STRING, value, start);
      continue;
    }

    // Param references: $name
    if (ch === "$") {
      advance(); // consume $
      if (!isIdentStart(peek())) {
        throw new TokenizerError("Expected identifier after $", pos());
      }
      const name = readIdentifier();
      addToken(TokenType.PARAM_REF, name, start);
      continue;
    }

    // Numbers
    if (isDigit(ch)) {
      const { value, isPercent } = readNumber();
      addToken(
        isPercent ? TokenType.PERCENT : TokenType.NUMBER,
        value,
        start
      );
      continue;
    }

    // Identifiers and keywords
    if (isIdentStart(ch)) {
      const value = readIdentifier();
      const kwType = KEYWORDS[value];
      if (kwType) {
        addToken(kwType, value, start);
      } else {
        addToken(TokenType.IDENTIFIER, value, start);
      }
      continue;
    }

    // Punctuation
    const punct = PUNCTUATION[ch];
    if (punct) {
      advance();
      addToken(punct, ch, start);
      continue;
    }

    throw new TokenizerError(`Unexpected character: '${ch}'`, pos());
  }

  // Add EOF
  addToken(TokenType.EOF, "", pos());
  return tokens;
}
