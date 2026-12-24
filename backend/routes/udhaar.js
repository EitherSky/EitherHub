const express = require('express');
const mongoose = require('mongoose');
const Udhaar = require('../models/Udhaar');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

// All Udhaar routes are strictly private
router.use(adminAuth);

const ALLOWED_CHARS_REGEX = /^[0-9+\-.\s]+$/;
const SPACE_BETWEEN_DIGITS_REGEX = /\d\s+\d/;
const TOKEN_REGEX = /([+-]?)(\d+(?:\.\d+)?|\.\d+)/y;
const APPEND_REGEX = /^([+-])\s*(\d+(?:\.\d+)?|\.\d+)$/;

function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Number(num.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

// Safe sequential parser for +/- expressions (no eval, no new Function)
function parseExpression(raw) {
  if (raw === undefined || raw === null) {
    return { valid: true, expression: '', total: 0 };
  }
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Expression must be a string.' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, expression: '', total: 0 };
  }

  if (trimmed.length > 5000) {
    return { valid: false, error: 'Expression is too long (max 5000 characters).' };
  }

  if (!ALLOWED_CHARS_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Expression may only contain digits, decimal points, spaces, +, and -.',
    };
  }

  if (SPACE_BETWEEN_DIGITS_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Numbers must be separated by + or - (e.g. 720+335-400).',
    };
  }

  const compact = trimmed.replace(/\s+/g, '');
  let total = 0;
  let index = 0;
  let tokenCount = 0;

  while (index < compact.length) {
    TOKEN_REGEX.lastIndex = index;
    const match = TOKEN_REGEX.exec(compact);
    if (!match) {
      return {
        valid: false,
        error: 'Invalid expression format. Use numbers separated by + or - (e.g. 720+335-400).',
      };
    }

    const sign = match[1];
    const numStr = match[2];

    if (tokenCount > 0 && sign === '') {
      return {
        valid: false,
        error: 'Numbers must be separated by + or - (e.g. 720+335-400).',
      };
    }

    const value = Number(numStr);
    if (!Number.isFinite(value)) {
      return { valid: false, error: 'Invalid numeric value in expression.' };
    }

    total += sign === '-' ? -value : value;
    index = TOKEN_REGEX.lastIndex;
    tokenCount += 1;
  }

  if (tokenCount === 0) {
    return { valid: false, error: 'Expression must contain at least one valid number.' };
  }

  return {
    valid: true,
    expression: compact,
    total: roundCurrency(total),
  };
}

function normalizeAppend(rawAppend) {
  if (typeof rawAppend !== 'string') {
    return { valid: false, error: 'append must be a string like "+100" or "-500".' };
  }
  const trimmed = rawAppend.trim();
  const match = APPEND_REGEX.exec(trimmed);
  if (!match) {
    return { valid: false, error: 'append must start with + or - followed by a valid amount (e.g. "+100" or "-500").' };
  }
  const sign = match[1];
  const amount = match[2];
  return { valid: true, term: `${sign}${amount}` };
}

function computeGrandTotal(entries) {
  let sum = 0;
  for (const entry of entries) {
    sum += Number(entry.total) || 0;
  }
  return roundCurrency(sum);
}

async function fetchEntriesAndTotals() {
  const entries = await Udhaar.find().sort({ updatedAt: -1 }).lean();
  return {
    entries,
    grandTotal: computeGrandTotal(entries),
    count: entries.length,
  };
}

// GET /api/udhaar (admin-only)
router.get('/', async (req, res, next) => {
  try {
    const payload = await fetchEntriesAndTotals();
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

// POST /api/udhaar (admin-only)
router.post('/', async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120) {
      return res.status(400).json({ error: 'name is required (max 120 characters).' });
    }

    const parsed = parseExpression(body.expression ?? '');
    if (!parsed.valid) {
      return res.status(400).json({ error: parsed.error });
    }

    const entry = await Udhaar.create({
      name,
      expression: parsed.expression,
      total: parsed.total,
      updatedAt: new Date(),
    });

    const { grandTotal, count } = await fetchEntriesAndTotals();
    return res.status(201).json({
      entry: entry.toObject(),
      grandTotal,
      count,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/udhaar/:id (admin-only)
router.patch('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid udhaar entry ID.' });
    }

    const existing = await Udhaar.findById(id).lean();
    if (!existing) {
      return res.status(404).json({ error: 'Udhaar entry not found.' });
    }

    const body = req.body || {};
    const updates = {};

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 120) {
        return res.status(400).json({ error: 'name must be a non-empty string (max 120 characters).' });
      }
      updates.name = name;
    }

    if (body.expression !== undefined || body.append !== undefined) {
      let nextExpr = body.expression !== undefined ? body.expression : existing.expression || '';

      if (body.expression !== undefined) {
        const baseCheck = parseExpression(body.expression);
        if (!baseCheck.valid) {
          return res.status(400).json({ error: baseCheck.error });
        }
        nextExpr = baseCheck.expression;
      }

      if (body.append !== undefined) {
        const appendResult = normalizeAppend(body.append);
        if (!appendResult.valid) {
          return res.status(400).json({ error: appendResult.error });
        }
        if (!nextExpr && appendResult.term.startsWith('+')) {
          nextExpr = appendResult.term.slice(1);
        } else {
          nextExpr = `${nextExpr}${appendResult.term}`;
        }
      }

      const finalParsed = parseExpression(nextExpr);
      if (!finalParsed.valid) {
        return res.status(400).json({ error: finalParsed.error });
      }
      updates.expression = finalParsed.expression;
      updates.total = finalParsed.total;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Provide name, expression, or append to update.' });
    }

    updates.updatedAt = new Date();

    const updated = await Udhaar.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    const { grandTotal, count } = await fetchEntriesAndTotals();
    return res.json({
      entry: updated,
      grandTotal,
      count,
    });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/udhaar/:id (admin-only)
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid udhaar entry ID.' });
    }

    const deleted = await Udhaar.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ error: 'Udhaar entry not found.' });
    }

    const { grandTotal, count } = await fetchEntriesAndTotals();
    return res.json({
      deleted: true,
      id: deleted._id,
      grandTotal,
      count,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
