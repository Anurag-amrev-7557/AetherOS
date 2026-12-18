export type FormulaValue = string | number | boolean | null;

export interface FormulaEvaluationContext {
  getProperty: (propertyName: string) => FormulaValue;
  now?: Date;
}

export interface FormulaResult {
  value: FormulaValue;
  error: string | null;
}

type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'IDENT'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'COMMA'
  | 'EOF';

interface Token {
  type: TokenType;
  value: string;
}

const TWO_CHAR_OPS = new Set(['==', '!=', '>=', '<=', '&&', '||']);
const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '>', '<', '!']);

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i] ?? '';
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',' });
      i++;
      continue;
    }

    // String literal ("..." or '...')
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < source.length) {
          i++;
        }
        str += source[i] ?? '';
        i++;
      }
      if (source[i] !== quote) {
        throw new Error('Unterminated string literal');
      }
      i++;
      tokens.push({ type: 'STRING', value: str });
      continue;
    }

    // Numeric literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[i + 1] ?? ''))) {
      let numStr = '';
      while (i < source.length && /[0-9.]/.test(source[i] ?? '')) {
        numStr += source[i] ?? '';
        i++;
      }
      tokens.push({ type: 'NUMBER', value: numStr });
      continue;
    }

    // Two-char & one-char operators
    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'OP', value: two });
      i += 2;
      continue;
    }
    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < source.length && /[a-zA-Z0-9_]/.test(source[i] ?? '')) {
        ident += source[i] ?? '';
        i++;
      }
      tokens.push({ type: 'IDENT', value: ident });
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

class FormulaParser {
  private pos = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly ctx: FormulaEvaluationContext,
  ) {}

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: 'EOF', value: '' };
  }

  private consume(): Token {
    const tok = this.peek();
    this.pos++;
    return tok;
  }

  parseExpression(): FormulaValue {
    return this.parseOr();
  }

  private parseOr(): FormulaValue {
    let left = this.parseAnd();
    while (
      (this.peek().type === 'OP' && this.peek().value === '||') ||
      (this.peek().type === 'IDENT' && this.peek().value.toLowerCase() === 'or')
    ) {
      this.consume();
      const right = this.parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  private parseAnd(): FormulaValue {
    let left = this.parseEquality();
    while (
      (this.peek().type === 'OP' && this.peek().value === '&&') ||
      (this.peek().type === 'IDENT' && this.peek().value.toLowerCase() === 'and')
    ) {
      this.consume();
      const right = this.parseEquality();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  private parseEquality(): FormulaValue {
    let left = this.parseComparison();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '==' || this.peek().value === '!=')
    ) {
      const op = this.consume().value;
      const right = this.parseComparison();
      left = op === '==' ? left === right : left !== right;
    }
    return left;
  }

  private parseComparison(): FormulaValue {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'OP' &&
      ['>', '>=', '<', '<='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseAdditive();
      const a = Number(left ?? 0);
      const b = Number(right ?? 0);
      if (op === '>') left = a > b;
      else if (op === '>=') left = a >= b;
      else if (op === '<') left = a < b;
      else left = a <= b;
    }
    return left;
  }

  private parseAdditive(): FormulaValue {
    let left = this.parseMultiplicative();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      if (op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          left = `${left ?? ''}${right ?? ''}`;
        } else {
          left = Number(left ?? 0) + Number(right ?? 0);
        }
      } else {
        left = Number(left ?? 0) - Number(right ?? 0);
      }
    }
    return left;
  }

  private parseMultiplicative(): FormulaValue {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      ['*', '/', '%'].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseUnary();
      const a = Number(left ?? 0);
      const b = Number(right ?? 0);
      if (op === '*') left = a * b;
      else if (op === '/') {
        if (b === 0) throw new Error('Division by zero');
        left = a / b;
      } else {
        left = a % b;
      }
    }
    return left;
  }

  private parseUnary(): FormulaValue {
    if (
      (this.peek().type === 'OP' && this.peek().value === '!') ||
      (this.peek().type === 'IDENT' && this.peek().value.toLowerCase() === 'not')
    ) {
      this.consume();
      return !this.parseUnary();
    }
    if (this.peek().type === 'OP' && this.peek().value === '-') {
      this.consume();
      return -Number(this.parseUnary() ?? 0);
    }
    return this.parsePrimary();
  }

  private parsePrimary(): FormulaValue {
    const tok = this.consume();

    if (tok.type === 'NUMBER') return Number(tok.value);
    if (tok.type === 'STRING') return tok.value;

    if (tok.type === 'LPAREN') {
      const val = this.parseExpression();
      if (this.peek().type !== 'RPAREN') {
        throw new Error('Expected closing ")"');
      }
      this.consume();
      return val;
    }

    if (tok.type === 'IDENT') {
      const lower = tok.value.toLowerCase();
      if (lower === 'true') return true;
      if (lower === 'false') return false;
      if (lower === 'null') return null;

      if (this.peek().type === 'LPAREN') {
        this.consume(); // '('
        const args: FormulaValue[] = [];
        if (this.peek().type !== 'RPAREN') {
          args.push(this.parseExpression());
          while (this.peek().type === 'COMMA') {
            this.consume();
            args.push(this.parseExpression());
          }
        }
        if (this.peek().type !== 'RPAREN') {
          throw new Error(`Expected ")" after ${tok.value}(...)`);
        }
        this.consume();
        return this.invokeFunction(lower, args);
      }

      // Bare identifier fallback -> treat as property name
      return this.ctx.getProperty(tok.value);
    }

    throw new Error(`Unexpected token "${tok.value || tok.type}"`);
  }

  private invokeFunction(name: string, args: FormulaValue[]): FormulaValue {
    const now = this.ctx.now ?? new Date();

    switch (name) {
      case 'prop': {
        const propName = String(args[0] ?? '');
        return this.ctx.getProperty(propName);
      }
      case 'if':
        return args[0] ? (args[1] ?? null) : (args[2] ?? null);
      case 'empty': {
        const v = args[0];
        return v === null || v === undefined || v === '' || v === false;
      }
      case 'concat':
        return args.map((a) => a ?? '').join('');
      case 'contains':
        return String(args[0] ?? '')
          .toLowerCase()
          .includes(String(args[1] ?? '').toLowerCase());
      case 'length':
        return String(args[0] ?? '').length;
      case 'format':
        return args[0] === null || args[0] === undefined ? '' : String(args[0]);
      case 'round': {
        const n = Number(args[0] ?? 0);
        const places = Number(args[1] ?? 0);
        const factor = 10 ** places;
        return Math.round(n * factor) / factor;
      }
      case 'ceil':
        return Math.ceil(Number(args[0] ?? 0));
      case 'floor':
        return Math.floor(Number(args[0] ?? 0));
      case 'abs':
        return Math.abs(Number(args[0] ?? 0));
      case 'min':
        return Math.min(...args.map((a) => Number(a ?? 0)));
      case 'max':
        return Math.max(...args.map((a) => Number(a ?? 0)));
      case 'now':
      case 'today':
        return now.toISOString();
      case 'datebetween': {
        const d1 = new Date(String(args[0] ?? now.toISOString())).getTime();
        const d2 = new Date(String(args[1] ?? now.toISOString())).getTime();
        const unit = String(args[2] ?? 'days').toLowerCase();
        if (Number.isNaN(d1) || Number.isNaN(d2)) return null;
        const diffMs = d1 - d2;
        if (unit.startsWith('min')) return Math.round(diffMs / 60_000);
        if (unit.startsWith('hour')) return Math.round(diffMs / 3_600_000);
        if (unit.startsWith('week')) return Math.round(diffMs / 604_800_000);
        return Math.round(diffMs / 86_400_000);
      }
      case 'dateadd': {
        const base = new Date(String(args[0] ?? now.toISOString()));
        const amount = Number(args[1] ?? 0);
        const unit = String(args[2] ?? 'days').toLowerCase();
        if (Number.isNaN(base.getTime())) return null;
        if (unit.startsWith('min')) base.setMinutes(base.getMinutes() + amount);
        else if (unit.startsWith('hour')) base.setHours(base.getHours() + amount);
        else if (unit.startsWith('week')) base.setDate(base.getDate() + amount * 7);
        else base.setDate(base.getDate() + amount);
        return base.toISOString().slice(0, 10);
      }
      case 'formatdate': {
        const d = new Date(String(args[0] ?? ''));
        if (Number.isNaN(d.getTime())) return '';
        return d.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
      }
      default:
        throw new Error(`Unknown function "${name}()"`);
    }
  }
}

export function evaluateNotionFormula(
  expression: string,
  ctx: FormulaEvaluationContext,
): FormulaResult {
  const trimmed = expression.trim();
  if (!trimmed) return { value: null, error: null };

  try {
    const tokens = tokenize(trimmed);
    const parser = new FormulaParser(tokens, ctx);
    const value = parser.parseExpression();
    return { value, error: null };
  } catch (err) {
    return {
      value: null,
      error: err instanceof Error ? err.message : 'Formula syntax error',
    };
  }
}
