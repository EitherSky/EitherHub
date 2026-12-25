const express = require('express');
const GullakState = require('../models/GullakState');
const adminAuth = require('../middleware/adminAuth');
const { getIstDateKey } = require('../jobs/gullakNag');

const router = express.Router();

// All Gullak routes are strictly private
router.use(adminAuth);

const DEFAULT_ROWS = 10;
const DEFAULT_COLS = 7;
const MAX_LOGS = 200;

// 10x7 preset totaling exactly ₹20,000 (₹2,000 per row)
// Counts: 10×500 (5000) + 15×400 (6000) + 15×300 (4500) + 15×200 (3000) + 15×100 (1500) = ₹20,000
const ODD_ROW_PRESET = [500, 400, 300, 300, 200, 200, 100];
const EVEN_ROW_PRESET = [500, 400, 400, 300, 200, 100, 100];

function createDefaultCells() {
  const cells = [];
  for (let r = 0; r < DEFAULT_ROWS; r += 1) {
    const rowAmounts = r % 2 === 0 ? ODD_ROW_PRESET : EVEN_ROW_PRESET;
    for (let c = 0; c < DEFAULT_COLS; c += 1) {
      cells.push({
        row: r,
        col: c,
        amount: rowAmounts[c],
        actualAmount: null,
        proofNote: '',
        proofImage: '',
        proofHash: '',
        status: 'pending',
        mismatchDiff: 0,
        verified: false,
        completedAt: null,
      });
    }
  }
  return cells;
}

function appendLog(
  state,
  { cellKey, amount, actualAmount = null, mismatchDiff = 0, action, proofNote = '', proofImage = '' }
) {
  const entry = {
    cellKey,
    amount: Number(amount) || 0,
    actualAmount: actualAmount === null || actualAmount === undefined ? null : Number(actualAmount),
    mismatchDiff: Number(mismatchDiff) || 0,
    action,
    proofNote: String(proofNote || '').trim().slice(0, 500),
    proofImage: String(proofImage || '').slice(0, 500000),
    timestamp: new Date(),
  };
  state.logs = [entry, ...(state.logs || [])].slice(0, MAX_LOGS);
}

async function getOrSeedState() {
  let state = await GullakState.findOne();
  if (!state) {
    state = await GullakState.create({
      name: 'Default Gullak',
      rows: DEFAULT_ROWS,
      cols: DEFAULT_COLS,
      cells: createDefaultCells(),
      logs: [
        {
          cellKey: 'SYSTEM',
          amount: 20000,
          action: 'preset_seeded',
          timestamp: new Date(),
        },
      ],
      updatedAt: new Date(),
    });
  }
  return state;
}

function serializeState(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const todayKey = getIstDateKey();
  const cells = Array.isArray(obj.cells) ? obj.cells : [];
  const verifiedToday = cells.some(
    (cell) =>
      cell.verified &&
      cell.status === 'verified' &&
      cell.completedAt &&
      getIstDateKey(new Date(cell.completedAt)) === todayKey
  );
  const mismatchCount = cells.filter((cell) => cell.status === 'mismatch').length;

  return {
    ...obj,
    nagEnabled: obj.nagEnabled !== false,
    pausedToday: obj.nagPausedDate === todayKey,
    verifiedToday,
    mismatchCount,
  };
}

// GET /api/gullak (admin-only)
router.get('/', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    return res.json({ state: serializeState(state) });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/gullak/cell (admin-only)
router.patch('/cell', async (req, res, next) => {
  try {
    const body = req.body || {};
    const row = Number(body.row);
    const col = Number(body.col);

    const state = await getOrSeedState();
    const maxRows = state.rows || DEFAULT_ROWS;
    const maxCols = state.cols || DEFAULT_COLS;

    if (!Number.isInteger(row) || row < 0 || row >= maxRows) {
      return res.status(400).json({ error: `row must be an integer between 0 and ${maxRows - 1}.` });
    }
    if (!Number.isInteger(col) || col < 0 || col >= maxCols) {
      return res.status(400).json({ error: `col must be an integer between 0 and ${maxCols - 1}.` });
    }

    let cell = state.cells.find((item) => item.row === row && item.col === col);
    if (!cell) {
      state.cells.push({
        row,
        col,
        amount: 0,
        actualAmount: null,
        proofNote: '',
        proofImage: '',
        proofHash: '',
        status: 'pending',
        mismatchDiff: 0,
        verified: false,
        completedAt: null,
      });
      cell = state.cells[state.cells.length - 1];
    }

    const cellKey = `R${row + 1}:C${col + 1}`;
    let changed = false;

    if (body.amount !== undefined) {
      const nextAmount = Number(body.amount);
      if (!Number.isFinite(nextAmount) || nextAmount < 0) {
        return res.status(400).json({ error: 'amount must be a non-negative number.' });
      }
      const rounded = Math.round(nextAmount);
      if (cell.amount !== rounded) {
        cell.amount = rounded;
        if (cell.actualAmount !== null && cell.actualAmount !== undefined) {
          const diff = Number(cell.actualAmount) - rounded;
          cell.mismatchDiff = diff;
          cell.verified = diff === 0;
          cell.status = diff === 0 ? 'verified' : 'mismatch';
          cell.completedAt = diff === 0 ? new Date() : null;
        }
        appendLog(state, { cellKey, amount: rounded, action: 'amount_updated' });
        changed = true;
      }
    }

    if (body.verified === true) {
      if (body.actualAmount === undefined || body.actualAmount === null || body.actualAmount === '') {
        return res.status(400).json({ error: 'actualAmount is required to verify a cell.' });
      }
      const actualAmount = Number(body.actualAmount);
      if (!Number.isFinite(actualAmount) || actualAmount < 0) {
        return res.status(400).json({ error: 'actualAmount must be a non-negative number.' });
      }

      const proofNote = typeof body.proofNote === 'string' ? body.proofNote.trim().slice(0, 500) : '';
      const proofImage = typeof body.proofImage === 'string' ? body.proofImage.trim().slice(0, 500000) : '';
      const proofHash = typeof body.proofHash === 'string' ? body.proofHash.trim().slice(0, 128) : '';
      if (!proofNote && !proofImage) {
        return res
          .status(400)
          .json({ error: 'Provide a proof note (UTR / cash note) or upload a screenshot.' });
      }

      if (proofHash) {
        const dupImageCell = state.cells.find(
          (item) =>
            (item.row !== row || item.col !== col) &&
            item.proofHash &&
            item.proofHash === proofHash
        );
        if (dupImageCell) {
          return res.status(400).json({
            error: `Duplicate screenshot already used on R${dupImageCell.row + 1}:C${dupImageCell.col + 1}.`,
          });
        }
      }

      if (proofNote) {
        const normalizedNote = proofNote.toLowerCase();
        const dupNoteCell = state.cells.find(
          (item) =>
            (item.row !== row || item.col !== col) &&
            item.proofNote &&
            item.proofNote.trim().toLowerCase() === normalizedNote
        );
        if (dupNoteCell) {
          return res.status(400).json({
            error: `Duplicate UTR / proof note already used on R${dupNoteCell.row + 1}:C${dupNoteCell.col + 1}.`,
          });
        }
      }

      const expectedAmount = Number(cell.amount) || 0;
      const roundedActual = Math.round(actualAmount);
      const diff = roundedActual - expectedAmount;

      cell.actualAmount = roundedActual;
      cell.proofNote = proofNote;
      cell.proofImage = proofImage;
      cell.proofHash = proofHash;
      cell.mismatchDiff = diff;

      if (diff === 0) {
        cell.verified = true;
        cell.status = 'verified';
        cell.completedAt = new Date();
        appendLog(state, {
          cellKey,
          amount: expectedAmount,
          actualAmount: roundedActual,
          mismatchDiff: 0,
          action: 'verified',
          proofNote,
          proofImage,
        });
      } else {
        cell.verified = false;
        cell.status = 'mismatch';
        cell.completedAt = null;
        appendLog(state, {
          cellKey,
          amount: expectedAmount,
          actualAmount: roundedActual,
          mismatchDiff: diff,
          action: 'mismatch',
          proofNote,
          proofImage,
        });
      }
      changed = true;
    } else if (body.verified === false) {
      cell.verified = false;
      cell.status = 'pending';
      cell.actualAmount = null;
      cell.mismatchDiff = 0;
      cell.proofNote = '';
      cell.proofImage = '';
      cell.proofHash = '';
      cell.completedAt = null;
      appendLog(state, {
        cellKey,
        amount: cell.amount,
        action: 'unverified',
      });
      changed = true;
    }

    if (!changed && body.amount === undefined && body.verified === undefined) {
      return res.status(400).json({ error: 'Provide verified or amount to update.' });
    }

    state.updatedAt = new Date();
    await state.save();

    return res.json({ state: serializeState(state), cell });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gullak/check-all (admin-only)
router.post('/check-all', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    const hasExplicit = req.body && req.body.verified !== undefined;
    const allCurrentlyVerified =
      state.cells.length > 0 && state.cells.every((cell) => cell.verified);
    const targetVerified = hasExplicit ? Boolean(req.body.verified) : !allCurrentlyVerified;

    const now = new Date();
    let totalAmount = 0;

    for (const cell of state.cells) {
      cell.verified = targetVerified;
      cell.status = targetVerified ? 'verified' : 'pending';
      cell.actualAmount = targetVerified ? Number(cell.amount) || 0 : null;
      cell.mismatchDiff = 0;
      cell.completedAt = targetVerified ? now : null;
      totalAmount += Number(cell.amount) || 0;
    }

    appendLog(state, {
      cellKey: 'ALL',
      amount: totalAmount,
      action: targetVerified ? 'check_all' : 'uncheck_all',
    });

    state.updatedAt = now;
    await state.save();
    return res.json({ state: serializeState(state) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gullak/reset (admin-only)
router.post('/reset', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    state.rows = DEFAULT_ROWS;
    state.cols = DEFAULT_COLS;
    state.cells = createDefaultCells();

    appendLog(state, {
      cellKey: 'ALL',
      amount: 20000,
      action: 'reset_preset',
    });

    state.updatedAt = new Date();
    await state.save();
    return res.json({ state: serializeState(state) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gullak/clear (admin-only)
router.post('/clear', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    for (const cell of state.cells) {
      cell.amount = 0;
      cell.actualAmount = null;
      cell.proofNote = '';
      cell.proofImage = '';
      cell.proofHash = '';
      cell.status = 'pending';
      cell.mismatchDiff = 0;
      cell.verified = false;
      cell.completedAt = null;
    }

    appendLog(state, {
      cellKey: 'ALL',
      amount: 0,
      action: 'clear_all',
    });

    state.updatedAt = new Date();
    await state.save();
    return res.json({ state: serializeState(state) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gullak/toggle-nag (admin-only)
router.post('/toggle-nag', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    const body = req.body || {};
    const todayKey = getIstDateKey();

    if (body.pauseToday !== undefined) {
      const shouldPause = Boolean(body.pauseToday);
      state.nagPausedDate = shouldPause ? todayKey : '';
      appendLog(state, {
        cellKey: 'NAG',
        amount: 0,
        action: shouldPause ? 'nag_paused_today' : 'nag_resumed_today',
      });
    } else if (body.nagEnabled !== undefined) {
      state.nagEnabled = Boolean(body.nagEnabled);
      appendLog(state, {
        cellKey: 'NAG',
        amount: 0,
        action: state.nagEnabled ? 'nag_enabled' : 'nag_disabled',
      });
    } else {
      state.nagEnabled = state.nagEnabled === false;
      appendLog(state, {
        cellKey: 'NAG',
        amount: 0,
        action: state.nagEnabled ? 'nag_enabled' : 'nag_disabled',
      });
    }

    state.updatedAt = new Date();
    await state.save();
    return res.json({ state: serializeState(state) });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
