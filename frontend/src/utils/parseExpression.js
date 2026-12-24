const ALLOWED_CHARS_REGEX = /^[0-9+\-.\s]+$/;
const SPACE_BETWEEN_DIGITS_REGEX = /\d\s+\d/;
const TOKEN_REGEX = /([+-]?)(\d+(?:\.\d+)?|\.\d+)/y;
const RAW_LINE_REGEX = /^([^\d+-]+?)(?:\s*[:=]\s*|\s+)([+-]?\s*(?:\d|\.\d)[0-9+\-.\s]*)$/;

export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Number(num.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

// Safe sequential parser for +/- expressions (no eval, no new Function)
export function evaluateExpression(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { valid: true, total: 0, partial: false, error: '' };
  }
  if (!ALLOWED_CHARS_REGEX.test(trimmed)) {
    return {
      valid: false,
      total: null,
      partial: false,
      error: 'Only digits, decimals, spaces, +, and - allowed.',
    };
  }
  if (SPACE_BETWEEN_DIGITS_REGEX.test(trimmed)) {
    return {
      valid: false,
      total: null,
      partial: false,
      error: 'Separate numbers with + or -.',
    };
  }

  const compact = trimmed.replace(/\s+/g, '');
  const hasTrailingOp = /[+-]$/.test(compact);
  const exprToEval = hasTrailingOp ? compact.slice(0, -1) : compact;

  if (!exprToEval) {
    return { valid: false, total: 0, partial: true, error: 'Enter a number after operator.' };
  }

  let total = 0;
  let index = 0;
  let count = 0;

  while (index < exprToEval.length) {
    TOKEN_REGEX.lastIndex = index;
    const match = TOKEN_REGEX.exec(exprToEval);
    if (!match) {
      return { valid: false, total: null, partial: false, error: 'Invalid expression format.' };
    }
    const sign = match[1];
    const numStr = match[2];
    if (count > 0 && sign === '') {
      return { valid: false, total: null, partial: false, error: 'Separate numbers with + or -.' };
    }
    const value = Number(numStr);
    if (!Number.isFinite(value)) {
      return { valid: false, total: null, partial: false, error: 'Invalid number.' };
    }
    total += sign === '-' ? -value : value;
    index = TOKEN_REGEX.lastIndex;
    count += 1;
  }

  if (count === 0) {
    return { valid: false, total: null, partial: false, error: 'Enter a valid number.' };
  }

  return {
    valid: !hasTrailingOp,
    total: roundCurrency(total),
    partial: hasTrailingOp,
    error: hasTrailingOp ? 'Remove trailing operator before saving.' : '',
  };
}

export function parseRawPaste(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    const match = RAW_LINE_REGEX.exec(line);
    if (!match) {
      return {
        lineNumber: idx + 1,
        valid: false,
        raw: line,
        error: 'Use format: Name 500+200-100',
      };
    }

    const name = match[1].trim();
    const expr = match[2].trim();
    const parsed = evaluateExpression(expr);

    if (!name || name.length > 120) {
      return {
        lineNumber: idx + 1,
        valid: false,
        raw: line,
        error: 'Name must be 1–120 characters.',
      };
    }

    return {
      lineNumber: idx + 1,
      valid: parsed.valid,
      partial: parsed.partial,
      name,
      expression: expr,
      total: parsed.total,
      error: parsed.error,
    };
  });
}
