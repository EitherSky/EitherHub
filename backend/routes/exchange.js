const express = require('express');
const mongoose = require('mongoose');
const Settings = require('../models/Settings');
const Trade = require('../models/Trade');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

function toFiniteNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function serializeRates(settings) {
  return {
    i2cRate: settings.i2cRate,
    c2iRate: settings.c2iRate,
    c2cFeePercent: settings.c2cFeePercent,
    baseMarketRate: settings.baseMarketRate,
    updatedAt: settings.updatedAt,
  };
}

// GET /api/exchange/rates (public)
router.get('/rates', async (req, res, next) => {
  try {
    const settings = await Settings.getSingleton();
    return res.json(serializeRates(settings));
  } catch (err) {
    return next(err);
  }
});

// PUT /api/exchange/rates (protected)
router.put('/rates', adminAuth, async (req, res, next) => {
  try {
    const body = req.body || {};
    const updates = {};

    if (body.i2cRate !== undefined) {
      const value = toFiniteNumber(body.i2cRate);
      if (value === null || value <= 0) {
        return res.status(400).json({ error: 'i2cRate must be a positive number.' });
      }
      updates.i2cRate = value;
    }

    if (body.c2iRate !== undefined) {
      const value = toFiniteNumber(body.c2iRate);
      if (value === null || value <= 0) {
        return res.status(400).json({ error: 'c2iRate must be a positive number.' });
      }
      updates.c2iRate = value;
    }

    if (body.c2cFeePercent !== undefined) {
      const value = toFiniteNumber(body.c2cFeePercent);
      if (value === null || value < 0 || value >= 100) {
        return res.status(400).json({ error: 'c2cFeePercent must be between 0 and 99.99.' });
      }
      updates.c2cFeePercent = value;
    }

    if (body.baseMarketRate !== undefined) {
      const value = toFiniteNumber(body.baseMarketRate);
      if (value === null || value <= 0) {
        return res.status(400).json({ error: 'baseMarketRate must be a positive number.' });
      }
      updates.baseMarketRate = value;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        error: 'Provide at least one rate field to update (i2cRate, c2iRate, c2cFeePercent, baseMarketRate).',
      });
    }

    updates.updatedAt = new Date();

    const settings = await Settings.findOneAndUpdate(
      { key: 'global' },
      { $set: updates, $setOnInsert: { key: 'global' } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );

    return res.json(serializeRates(settings));
  } catch (err) {
    return next(err);
  }
});

// GET /api/exchange/trades (public)
router.get('/trades', async (req, res, next) => {
  try {
    const rawLimit = parseInt(req.query.limit, 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 50;

    const filter = {};
    if (req.query.type) {
      const normalizedType = String(req.query.type).toUpperCase().trim();
      if (!['I2C', 'C2I', 'C2C'].includes(normalizedType)) {
        return res.status(400).json({ error: 'type query must be one of I2C, C2I, or C2C.' });
      }
      filter.type = normalizedType;
    }

    const trades = await Trade.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    return res.json(trades);
  } catch (err) {
    return next(err);
  }
});

// POST /api/exchange/trades (protected)
router.post('/trades', adminAuth, async (req, res, next) => {
  try {
    const body = req.body || {};
    const type = typeof body.type === 'string' ? body.type.toUpperCase().trim() : '';
    if (!['I2C', 'C2I', 'C2C'].includes(type)) {
      return res.status(400).json({ error: 'type must be one of I2C, C2I, or C2C.' });
    }

    const fromCurrency = typeof body.fromCurrency === 'string' ? body.fromCurrency.trim().toUpperCase() : '';
    const toCurrency = typeof body.toCurrency === 'string' ? body.toCurrency.trim().toUpperCase() : '';
    if (!fromCurrency || !toCurrency) {
      return res.status(400).json({ error: 'fromCurrency and toCurrency are required.' });
    }

    const inputAmount = toFiniteNumber(body.inputAmount);
    const outputAmount = toFiniteNumber(body.outputAmount);
    const rateUsed = toFiniteNumber(body.rateUsed);

    if (inputAmount === null || inputAmount < 0) {
      return res.status(400).json({ error: 'inputAmount must be a non-negative number.' });
    }
    if (outputAmount === null || outputAmount < 0) {
      return res.status(400).json({ error: 'outputAmount must be a non-negative number.' });
    }
    if (rateUsed === null || rateUsed < 0) {
      return res.status(400).json({ error: 'rateUsed must be a non-negative number.' });
    }

    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

    const trade = await Trade.create({
      type,
      fromCurrency,
      toCurrency,
      inputAmount,
      outputAmount,
      rateUsed,
      note,
    });

    return res.status(201).json(trade);
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/exchange/trades/:id (protected)
router.delete('/trades/:id', adminAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid trade ID.' });
    }

    const deleted = await Trade.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Trade not found.' });
    }

    return res.json({ deleted: true, id: deleted._id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
