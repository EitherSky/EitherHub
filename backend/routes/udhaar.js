const express = require('express');
const mongoose = require('mongoose');
const Udhaar = require('../models/Udhaar');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

// All Udhaar routes are strictly private
router.use(adminAuth);

function toFiniteNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function parseDateValue(value) {
  if (value === undefined) return { provided: false, value: undefined };
  if (value === null || value === '') return { provided: true, value: null };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { provided: true, invalid: true };
  }
  return { provided: true, value: date };
}

function computeSummary(entries) {
  let totalPending = 0;
  let totalPaid = 0;
  let pendingCount = 0;

  for (const entry of entries) {
    const amount = Number(entry.amount) || 0;
    if (entry.status === 'paid') {
      totalPaid += amount;
    } else {
      totalPending += amount;
      pendingCount += 1;
    }
  }

  return {
    totalPending: Number(totalPending.toFixed(2)),
    totalPaid: Number(totalPaid.toFixed(2)),
    pendingCount,
  };
}

async function fetchSortedEntriesAndSummary() {
  // Alphabetically 'pending' > 'paid', so status: -1 puts pending entries first
  const entries = await Udhaar.find()
    .sort({ status: -1, dateGiven: -1, createdAt: -1 })
    .lean();
  return {
    entries,
    summary: computeSummary(entries),
  };
}

// GET /api/udhaar (admin-only)
router.get('/', async (req, res, next) => {
  try {
    const payload = await fetchSortedEntriesAndSummary();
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

    const amount = toFiniteNumber(body.amount);
    if (amount === null || amount < 1) {
      return res.status(400).json({ error: 'amount must be a number of at least 1.' });
    }

    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

    const parsedDateGiven = parseDateValue(body.dateGiven);
    if (parsedDateGiven.invalid) {
      return res.status(400).json({ error: 'dateGiven must be a valid date.' });
    }

    const parsedDueDate = parseDateValue(body.dueDate);
    if (parsedDueDate.invalid) {
      return res.status(400).json({ error: 'dueDate must be a valid date.' });
    }

    const entry = await Udhaar.create({
      name,
      amount: Number(amount.toFixed(2)),
      note,
      dateGiven: parsedDateGiven.value || new Date(),
      dueDate: parsedDueDate.provided ? parsedDueDate.value : null,
      status: 'pending',
      paidAt: null,
    });

    const { summary } = await fetchSortedEntriesAndSummary();
    return res.status(201).json({ entry: entry.toObject(), summary });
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

    const body = req.body || {};
    const updates = {};

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 120) {
        return res.status(400).json({ error: 'name must be a non-empty string (max 120 characters).' });
      }
      updates.name = name;
    }

    if (body.amount !== undefined) {
      const amount = toFiniteNumber(body.amount);
      if (amount === null || amount < 1) {
        return res.status(400).json({ error: 'amount must be a number of at least 1.' });
      }
      updates.amount = Number(amount.toFixed(2));
    }

    if (body.note !== undefined) {
      updates.note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    }

    if (body.dateGiven !== undefined) {
      const parsed = parseDateValue(body.dateGiven);
      if (parsed.invalid || !parsed.value) {
        return res.status(400).json({ error: 'dateGiven must be a valid date.' });
      }
      updates.dateGiven = parsed.value;
    }

    if (body.dueDate !== undefined) {
      const parsed = parseDateValue(body.dueDate);
      if (parsed.invalid) {
        return res.status(400).json({ error: 'dueDate must be a valid date.' });
      }
      updates.dueDate = parsed.value;
    }

    if (body.status !== undefined) {
      const status = typeof body.status === 'string' ? body.status.toLowerCase().trim() : '';
      if (status !== 'pending' && status !== 'paid') {
        return res.status(400).json({ error: 'status must be either "pending" or "paid".' });
      }
      updates.status = status;
      updates.paidAt = status === 'paid' ? new Date() : null;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Provide at least one field to update.' });
    }

    const updated = await Udhaar.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: 'Udhaar entry not found.' });
    }

    const { summary } = await fetchSortedEntriesAndSummary();
    return res.json({ entry: updated, summary });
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

    const { summary } = await fetchSortedEntriesAndSummary();
    return res.json({ deleted: true, id: deleted._id, summary });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
