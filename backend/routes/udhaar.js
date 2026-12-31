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
const RAW_LINE_REGEX = /^([^\d+-]+?)(?:\s*[:=]\s*|\s+)([+-]?\s*(?:\d|\.\d)[0-9+\-.\s]*)$/;
const APPEND_REGEX = /^([+-])\s*(\d+(?:\.\d+)?|\.\d+)$/;

function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Number(num.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeType(rawType, defaultType = 'lena') {
  if (rawType === undefined || rawType === null || rawType === '') {
    return { valid: true, value: defaultType };
  }
  if (typeof rawType !== 'string') {
    return { valid: false, error: 'type must be either "lena" or "dena".' };
  }
  const normalized = rawType.trim().toLowerCase();
  if (normalized !== 'lena' && normalized !== 'dena') {
    return { valid: false, error: 'type must be either "lena" or "dena".' };
  }
  return { valid: true, value: normalized };
}

function serializeEntry(entry) {
  if (!entry) return entry;
  return {
    ...entry,
    type: entry.type === 'dena' ? 'dena' : 'lena',
  };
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

function parseRawLine(line) {
  const trimmed = String(line || '').trim();
  const match = RAW_LINE_REGEX.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      error: `Invalid format "${trimmed.slice(0, 40)}". Use: Name 720+335-400`,
    };
  }

  const name = match[1].trim();
  if (!name || name.length > 120) {
    return { valid: false, error: 'Name must be between 1 and 120 characters.' };
  }

  const parsedExpr = parseExpression(match[2]);
  if (!parsedExpr.valid) {
    return { valid: false, error: `${name}: ${parsedExpr.error}` };
  }

  return {
    valid: true,
    name,
    expression: parsedExpr.expression,
    total: parsedExpr.total,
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
  return { valid: true, term: `${match[1]}${match[2]}` };
}

function computeTotals(entries) {
  let totalLena = 0;
  let totalDena = 0;

  for (const entry of entries) {
    const val = Number(entry.total) || 0;
    if (entry.type === 'dena') {
      totalDena += val;
    } else {
      totalLena += val;
    }
  }

  const roundedLena = roundCurrency(totalLena);
  const roundedDena = roundCurrency(totalDena);
  return {
    totalLena: roundedLena,
    totalDena: roundedDena,
    netBalance: roundCurrency(roundedLena - roundedDena),
  };
}

async function fetchEntriesAndTotals() {
  const rawEntries = await Udhaar.find().sort({ updatedAt: -1 }).lean();
  const entries = rawEntries.map(serializeEntry);
  const totals = computeTotals(entries);
  return {
    entries,
    ...totals,
    count: entries.length,
  };
}

async function saveParsedEntry({ name, type, expression, total }) {
  const now = new Date();
  const normalizedName = String(name || '').trim();
  const typeQuery = type === 'lena' ? { $ne: 'dena' } : 'dena';
  const existing = await Udhaar.findOne({
    name: new RegExp(`^\\s*${escapeRegex(normalizedName)}\\s*$`, 'i'),
    type: typeQuery,
  }).lean();

  if (existing) {
    const existingExpr = String(existing.expression || '').trim();
    const incomingExpr = String(expression || '').trim();
    let combinedExpr = existingExpr;
    if (incomingExpr) {
      if (!existingExpr) {
        combinedExpr = incomingExpr;
      } else if (incomingExpr.startsWith('+') || incomingExpr.startsWith('-')) {
        combinedExpr = `${existingExpr}${incomingExpr}`;
      } else {
        combinedExpr = `${existingExpr}+${incomingExpr}`;
      }
    }

    const parsedCombined = parseExpression(combinedExpr);
    if (!parsedCombined.valid) {
      const err = new Error(parsedCombined.error);
      err.status = 400;
      throw err;
    }

    const updated = await Udhaar.findOneAndUpdate(
      { _id: existing._id, expression: existing.expression },
      {
        $set: {
          name: normalizedName,
          type,
          expression: parsedCombined.expression,
          total: parsedCombined.total,
          updatedAt: now,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      const err = new Error('Entry changed, please retry.');
      err.status = 409;
      throw err;
    }

    return { entry: serializeEntry(updated), merged: true };
  }

  const created = await Udhaar.create({
    name: normalizedName,
    type,
    expression,
    total,
    updatedAt: now,
  });
  return { entry: serializeEntry(created.toObject()), merged: false };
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

// POST /api/udhaar (admin-only) — supports { raw, type } (single or multi-line) or { name, expression, type }
router.post('/', async (req, res, next) => {
  try {
    const body = req.body || {};
    const upsert = Boolean(body.upsert || body.updateExisting);
    const typeCheck = normalizeType(body.type, 'lena');
    if (!typeCheck.valid) {
      return res.status(400).json({ error: typeCheck.error });
    }
    const entryType = typeCheck.value;
    const itemsToSave = [];

    if (body.raw !== undefined) {
      if (typeof body.raw !== 'string') {
        return res.status(400).json({ error: 'raw must be a string.' });
      }
      const lines = body.raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        return res.status(400).json({ error: 'Paste at least one line like: Siba 720+335-400' });
      }
      if (lines.length > 100) {
        return res.status(400).json({ error: 'Maximum 100 lines can be saved at once.' });
      }

      for (let i = 0; i < lines.length; i += 1) {
        const parsedLine = parseRawLine(lines[i]);
        if (!parsedLine.valid) {
          return res.status(400).json({
            error: lines.length > 1 ? `Line ${i + 1}: ${parsedLine.error}` : parsedLine.error,
          });
        }
        itemsToSave.push({ ...parsedLine, type: entryType });
      }
    } else {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 120) {
        return res.status(400).json({ error: 'name is required (max 120 characters).' });
      }

      const parsed = parseExpression(body.expression ?? '');
      if (!parsed.valid) {
        return res.status(400).json({ error: parsed.error });
      }
      itemsToSave.push({
        name,
        type: entryType,
        expression: parsed.expression,
        total: parsed.total,
      });
    }

    const savedById = new Map();
    let anyMerged = false;
    for (const item of itemsToSave) {
      const result = await saveParsedEntry(item);
      const idKey = String(result.entry._id);
      if (savedById.has(idKey)) anyMerged = true;
      savedById.set(idKey, result.entry);
      if (result.merged) anyMerged = true;
    }
    const savedEntries = Array.from(savedById.values());

    const { totalLena, totalDena, netBalance, count } = await fetchEntriesAndTotals();
    return res.status(anyMerged ? 200 : 201).json({
      entry: savedEntries[0],
      entries: savedEntries,
      merged: anyMerged,
      message: anyMerged ? 'Added to existing Udhaar entry.' : undefined,
      totalLena,
      totalDena,
      netBalance,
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

    if (body.type !== undefined) {
      const typeCheck = normalizeType(body.type);
      if (!typeCheck.valid || body.type === '' || body.type === null) {
        return res.status(400).json({ error: 'type must be either "lena" or "dena".' });
      }
      updates.type = typeCheck.value;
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
      return res.status(400).json({ error: 'Provide name, type, expression, or append to update.' });
    }

    updates.updatedAt = new Date();

    const updated = await Udhaar.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    const { totalLena, totalDena, netBalance, count } = await fetchEntriesAndTotals();
    return res.json({
      entry: serializeEntry(updated),
      totalLena,
      totalDena,
      netBalance,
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

    const { totalLena, totalDena, netBalance, count } = await fetchEntriesAndTotals();
    return res.json({
      deleted: true,
      id: deleted._id,
      totalLena,
      totalDena,
      netBalance,
      count,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
