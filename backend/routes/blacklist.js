const express = require('express');
const mongoose = require('mongoose');
const BlacklistEntry = require('../models/BlacklistEntry');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

// All Blacklist routes are strictly private
router.use(adminAuth);

const ALLOWED_REASONS = ['No Response', 'COD Reject', 'Fake Order', 'Phone Off', 'Other'];

function normalizeReason(rawReason) {
  if (rawReason === undefined || rawReason === null) return 'No Response';
  const trimmed = String(rawReason).trim();
  if (!trimmed) return 'No Response';
  const matched = ALLOWED_REASONS.find((r) => r.toLowerCase() === trimmed.toLowerCase());
  return matched || trimmed.slice(0, 60);
}

function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseEntryPayload(rawItem) {
  const name = typeof rawItem?.name === 'string' ? rawItem.name.trim() : '';
  if (!name || name.length > 120) {
    return { valid: false, error: 'name is required (max 120 characters).' };
  }

  const phone = typeof rawItem?.phone === 'string' ? rawItem.phone.trim().slice(0, 32) : '';
  const area = typeof rawItem?.area === 'string' ? rawItem.area.trim().slice(0, 160) : '';
  const reason = normalizeReason(rawItem?.reason);
  const note = typeof rawItem?.note === 'string' ? rawItem.note.trim().slice(0, 1000) : '';

  let strikes = 1;
  if (rawItem?.strikes !== undefined && rawItem?.strikes !== null && rawItem?.strikes !== '') {
    const parsedStrikes = Number(rawItem.strikes);
    if (!Number.isFinite(parsedStrikes) || parsedStrikes < 1) {
      return { valid: false, error: 'strikes must be at least 1.' };
    }
    strikes = Math.floor(parsedStrikes);
  }

  return {
    valid: true,
    data: { name, phone, area, reason, strikes, note },
  };
}

async function findMatchingEntry({ name, phone }) {
  const trimmedName = String(name || '').trim();
  if (trimmedName) {
    const byName = await BlacklistEntry.findOne({
      name: new RegExp(`^\\s*${escapeRegex(trimmedName)}\\s*$`, 'i'),
    });
    if (byName) return byName;
  }

  const trimmedPhone = String(phone || '').trim();
  if (!trimmedPhone) return null;

  const digits = normalizePhoneDigits(trimmedPhone);
  // Only match by phone when a full 10+ digit number is supplied
  if (digits.length >= 10) {
    const tailPattern = digits.split('').join('\\D*');
    return BlacklistEntry.findOne({
      phone: { $regex: `${tailPattern}$` },
    });
  }

  return null;
}

// GET /api/blacklist (admin-only)
router.get('/', async (req, res, next) => {
  try {
    const entries = await BlacklistEntry.find()
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();
    return res.json({ entries, count: entries.length });
  } catch (err) {
    return next(err);
  }
});

// POST /api/blacklist (admin-only) — supports single entry or { entries: [...] }
router.post('/', async (req, res, next) => {
  try {
    const body = req.body || {};
    const incrementOnMatch = Boolean(body.incrementOnMatch);
    const rawItems = Array.isArray(body.entries) ? body.entries : [body];

    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Provide at least one blacklist entry.' });
    }
    if (rawItems.length > 100) {
      return res.status(400).json({ error: 'Maximum 100 entries can be added at once.' });
    }

    const parsedItems = [];
    for (let i = 0; i < rawItems.length; i += 1) {
      const parsed = parseEntryPayload(rawItems[i]);
      if (!parsed.valid) {
        return res.status(400).json({
          error: rawItems.length > 1 ? `Entry ${i + 1}: ${parsed.error}` : parsed.error,
        });
      }
      parsedItems.push(parsed.data);
    }

    const savedById = new Map();
    let anyMerged = false;
    for (const item of parsedItems) {
      const existing = await findMatchingEntry(item);
      if (existing) {
        existing.strikes = (Number(existing.strikes) || 1) + item.strikes;
        if (item.phone && !existing.phone) existing.phone = item.phone;
        if (item.area && !existing.area) existing.area = item.area;

        const existingReason = String(existing.reason || '').trim();
        const incomingReason = String(item.reason || '').trim();
        const noteParts = [];
        if (existing.note) noteParts.push(existing.note);
        if (
          incomingReason &&
          existingReason &&
          incomingReason.toLowerCase() !== existingReason.toLowerCase() &&
          !existing.note.toLowerCase().includes(incomingReason.toLowerCase())
        ) {
          noteParts.push(incomingReason);
        }
        if (
          item.note &&
          !noteParts.some((p) => p.toLowerCase().includes(item.note.toLowerCase()))
        ) {
          noteParts.push(item.note);
        }
        if (noteParts.length > 0) {
          existing.note = noteParts.join(' | ').slice(0, 1000);
        }

        await existing.save();
        const obj = existing.toObject();
        savedById.set(String(obj._id), obj);
        anyMerged = true;
        continue;
      }

      const created = await BlacklistEntry.create(item);
      const obj = created.toObject();
      savedById.set(String(obj._id), obj);
    }
    const savedEntries = Array.from(savedById.values());

    const count = await BlacklistEntry.countDocuments();
    return res.status(anyMerged ? 200 : 201).json({
      entry: savedEntries[0],
      entries: savedEntries,
      merged: anyMerged,
      message: anyMerged ? 'Updated existing Blacklist entry.' : undefined,
      count,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/blacklist/:id (admin-only)
router.patch('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid blacklist entry ID.' });
    }

    const existing = await BlacklistEntry.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Blacklist entry not found.' });
    }

    const body = req.body || {};
    let changed = false;

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 120) {
        return res.status(400).json({ error: 'name must be a non-empty string (max 120 characters).' });
      }
      existing.name = name;
      changed = true;
    }

    if (body.phone !== undefined) {
      existing.phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
      changed = true;
    }

    if (body.area !== undefined) {
      existing.area = typeof body.area === 'string' ? body.area.trim().slice(0, 160) : '';
      changed = true;
    }

    if (body.reason !== undefined) {
      existing.reason = normalizeReason(body.reason);
      changed = true;
    }

    if (body.note !== undefined) {
      existing.note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
      changed = true;
    }

    if (body.incrementStrikes !== undefined) {
      const delta = body.incrementStrikes === true ? 1 : Number(body.incrementStrikes);
      if (!Number.isFinite(delta) || delta < 1) {
        return res.status(400).json({ error: 'incrementStrikes must be at least 1.' });
      }
      existing.strikes = (Number(existing.strikes) || 1) + Math.floor(delta);
      changed = true;
    } else if (body.strikes !== undefined) {
      const nextStrikes = Number(body.strikes);
      if (!Number.isFinite(nextStrikes) || nextStrikes < 1) {
        return res.status(400).json({ error: 'strikes must be at least 1.' });
      }
      existing.strikes = Math.floor(nextStrikes);
      changed = true;
    }

    if (!changed) {
      return res.status(400).json({ error: 'Provide fields to update or incrementStrikes.' });
    }

    await existing.save();
    return res.json({ entry: existing.toObject() });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/blacklist/:id (admin-only)
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid blacklist entry ID.' });
    }

    const deleted = await BlacklistEntry.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ error: 'Blacklist entry not found.' });
    }

    const count = await BlacklistEntry.countDocuments();
    return res.json({ deleted: true, id: deleted._id, count });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
