const express = require('express');
const Settings = require('../models/Settings');
const Trade = require('../models/Trade');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

// GET /api/stats (public)
router.get('/', async (req, res, next) => {
  try {
    const [settings, tradeCount] = await Promise.all([
      Settings.getSingleton(),
      Trade.countDocuments(),
    ]);

    return res.json({
      followCount: settings.followCount,
      vouchCount: settings.vouchCount,
      i2cRate: settings.i2cRate,
      c2iRate: settings.c2iRate,
      c2cFeePercent: settings.c2cFeePercent,
      baseMarketRate: settings.baseMarketRate,
      tradeCount,
      updatedAt: settings.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/stats/follow (public atomic increment)
router.post('/follow', async (req, res, next) => {
  try {
    const settings = await Settings.findOneAndUpdate(
      { key: 'global' },
      {
        $inc: { followCount: 1 },
        $set: { updatedAt: new Date() },
        $setOnInsert: { key: 'global' },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return res.json({
      followCount: settings.followCount,
      vouchCount: settings.vouchCount,
      updatedAt: settings.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/stats/vouch (protected — atomic +1 by default, or set custom count via { vouchCount })
router.post('/vouch', adminAuth, async (req, res, next) => {
  try {
    const body = req.body || {};
    let update;

    if (body.vouchCount !== undefined) {
      const value = Number(body.vouchCount);
      if (!Number.isInteger(value) || value < 0) {
        return res.status(400).json({ error: 'vouchCount must be a non-negative integer.' });
      }
      update = {
        $set: { vouchCount: value, updatedAt: new Date() },
        $setOnInsert: { key: 'global' },
      };
    } else if (body.delta !== undefined) {
      const delta = Number(body.delta);
      if (!Number.isInteger(delta) || delta < 1) {
        return res.status(400).json({ error: 'delta must be a positive integer.' });
      }
      update = {
        $inc: { vouchCount: delta },
        $set: { updatedAt: new Date() },
        $setOnInsert: { key: 'global' },
      };
    } else {
      update = {
        $inc: { vouchCount: 1 },
        $set: { updatedAt: new Date() },
        $setOnInsert: { key: 'global' },
      };
    }

    const settings = await Settings.findOneAndUpdate(
      { key: 'global' },
      update,
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return res.json({
      followCount: settings.followCount,
      vouchCount: settings.vouchCount,
      updatedAt: settings.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
