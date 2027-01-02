const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const GullakState = require('../models/GullakState');
const GullakProof = require('../models/GullakProof');
const adminAuth = require('../middleware/adminAuth');
const {
  DEFAULT_DEPOSIT_TEMPLATE,
  DEFAULT_NAG_TEMPLATE,
  getIstDateKey,
  sendGullakDepositNotification,
  sendTestGullakDepositNotification,
  sendTestGullakReminder,
} = require('../jobs/gullakNag');

const router = express.Router();

// All Gullak routes are strictly private
router.use(adminAuth);

// Serialize all mutating Gullak requests to prevent concurrent state/log races
let writeQueue = Promise.resolve();
router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  const run = writeQueue.then(
    () =>
      new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        res.once('finish', finish);
        res.once('close', finish);
        next();
      })
  );
  writeQueue = run.catch(() => {});
  return undefined;
});

const DISCORD_WEBHOOK_URL_REGEX =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/i;

const DEFAULT_ROWS = 10;
const DEFAULT_COLS = 7;
const DEFAULT_TARGET = 20000;
const DEFAULT_DENOMINATIONS = [500, 400, 300, 200, 100];
const MAX_LOGS = 200;

// 10x7 preset totaling exactly ₹20,000 (₹2,000 per row)
// Counts: 10×500 (5000) + 15×400 (6000) + 15×300 (4500) + 15×200 (3000) + 15×100 (1500) = ₹20,000
const ODD_ROW_PRESET = [500, 400, 300, 300, 200, 200, 100];
const EVEN_ROW_PRESET = [500, 400, 400, 300, 200, 100, 100];

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function generateConfiguredMatrix(targetAmount, rawDenoms) {
  const denomsAsc = Array.from(
    new Set(
      rawDenoms
        .map((d) => Math.round(Number(d)))
        .filter((d) => Number.isFinite(d) && d > 0)
    )
  ).sort((a, b) => a - b);

  if (denomsAsc.length === 0) {
    return { error: 'Provide at least one positive note denomination.' };
  }

  const target = Math.round(Number(targetAmount));
  if (!Number.isFinite(target) || target <= 0) {
    return { error: 'targetAmount must be greater than 0.' };
  }

  const isDefaultPreset =
    target === DEFAULT_TARGET &&
    denomsAsc.length === DEFAULT_DENOMINATIONS.length &&
    DEFAULT_DENOMINATIONS.every((d) => denomsAsc.includes(d));

  if (isDefaultPreset) {
    return {
      rows: DEFAULT_ROWS,
      cols: DEFAULT_COLS,
      allowedDenominations: [...DEFAULT_DENOMINATIONS],
      cells: createDefaultCells(),
    };
  }

  const divisor = denomsAsc.reduce((acc, d) => gcd(acc, d), denomsAsc[0]);
  if (target % divisor !== 0) {
    return {
      error: `Target ₹${target.toLocaleString('en-IN')} cannot be formed using denominations [${denomsAsc.join(', ')}].`,
    };
  }

  const minDenom = denomsAsc[0];
  const maxDenom = denomsAsc[denomsAsc.length - 1];
  const cols = DEFAULT_COLS;

  let rows = DEFAULT_ROWS;
  let activeCount = rows * cols;

  if (target < activeCount * minDenom) {
    activeCount = Math.floor(target / minDenom);
    if (activeCount <= 0) {
      return {
        error: `Target ₹${target.toLocaleString('en-IN')} is smaller than the minimum note ₹${minDenom}.`,
      };
    }
    rows = Math.max(1, Math.ceil(activeCount / cols));
  } else if (target > activeCount * maxDenom) {
    rows = Math.ceil(target / (cols * maxDenom));
    activeCount = rows * cols;
  }

  const amounts = Array(activeCount).fill(minDenom);
  let remaining = target - activeCount * minDenom;

  // Balanced step-up across cells so all active denominations are represented
  let progressed = true;
  while (remaining > 0 && progressed) {
    progressed = false;
    for (let i = 0; i < activeCount && remaining > 0; i += 1) {
      const currentIdx = denomsAsc.indexOf(amounts[i]);
      if (currentIdx >= 0 && currentIdx + 1 < denomsAsc.length) {
        const nextVal = denomsAsc[currentIdx + 1];
        const step = nextVal - amounts[i];
        if (step <= remaining) {
          amounts[i] = nextVal;
          remaining -= step;
          progressed = true;
        }
      }
    }
  }

  // Fallback exact coin-change adjustment if remaining > 0 due to non-uniform denomination gaps
  if (remaining > 0) {
    const denomsDesc = [...denomsAsc].sort((a, b) => b - a);
    const exactList = [];
    let rem = target;
    for (const d of denomsDesc) {
      while (rem >= d) {
        exactList.push(d);
        rem -= d;
      }
    }
    if (rem === 0) {
      rows = Math.max(1, Math.ceil(exactList.length / cols));
      const totalSlots = rows * cols;
      const padded = Array.from({ length: totalSlots }, (_, idx) =>
        idx < exactList.length ? exactList[idx] : 0
      );
      const cells = padded.map((amt, idx) => ({
        row: Math.floor(idx / cols),
        col: idx % cols,
        amount: amt,
        actualAmount: null,
        proofNote: '',
        utr: '',
        cashType: 'plain',
        serialNumber: '',
        proofId: null,
        hasProofImage: false,
        proofHash: '',
        status: 'pending',
        mismatchDiff: 0,
        verified: false,
        completedAt: null,
      }));
      return {
        rows,
        cols,
        allowedDenominations: [...denomsDesc],
        cells,
      };
    }
  }

  const totalSlots = rows * cols;
  const cells = Array.from({ length: totalSlots }, (_, idx) => ({
    row: Math.floor(idx / cols),
    col: idx % cols,
    amount: idx < amounts.length ? amounts[idx] : 0,
    actualAmount: null,
    proofNote: '',
    proofImage: '',
    proofHash: '',
    status: 'pending',
    mismatchDiff: 0,
    verified: false,
    completedAt: null,
  }));

  return {
    rows,
    cols,
    allowedDenominations: [...denomsAsc].sort((a, b) => b - a),
    cells,
  };
}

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
        utr: '',
        cashType: 'plain',
        serialNumber: '',
        proofId: null,
        hasProofImage: false,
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

const DATA_IMAGE_REGEX = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;
const MIN_PROOF_IMAGE_BYTES = 1024;
const MAX_PROOF_IMAGE_BYTES = 750000;

function validateAndHashProofImage(rawImage) {
  if (typeof rawImage !== 'string') {
    return { valid: false, error: 'proofImage must be a base64 image data URL.' };
  }
  const trimmed = rawImage.trim();
  const match = DATA_IMAGE_REGEX.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      error: 'proofImage must be a valid data:image/(png|jpeg|jpg|webp);base64,... string.',
    };
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length < MIN_PROOF_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Uploaded proofImage is too small or invalid to be a real payment screenshot.',
    };
  }
  if (buffer.length > MAX_PROOF_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Uploaded proofImage exceeds maximum allowed size (750 KB).',
    };
  }

  const proofHash = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    valid: true,
    mimeType,
    proofHash,
    imageData: `data:${mimeType};base64,${base64Body}`,
  };
}

function extractAndValidateUtr(proofNote) {
  const match = /\b(\d{12})\b/.exec(String(proofNote || ''));
  if (!match) {
    return { valid: false, error: 'Could not detect a valid 12-digit UTR in payment proof.' };
  }
  const utr = match[1];
  if (/^(\d)\1{11}$/.test(utr)) {
    return { valid: false, error: 'Invalid 12-digit UTR (repeated digits are not allowed).' };
  }
  if ('01234567890123456789'.includes(utr) || '98765432109876543210'.includes(utr)) {
    return { valid: false, error: 'Invalid 12-digit UTR (sequential pattern is not allowed).' };
  }
  return { valid: true, utr };
}

function normalizeAndValidateSerial(rawSerial) {
  const normalized = String(rawSerial || '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();
  if (!/^[0-9][A-Z]{2}[0-9]{6}$/.test(normalized)) {
    return {
      valid: false,
      error:
        'Invalid currency note serial number. Expected format like 9WL163800 (1 digit + 2 letters + 6 digits).',
    };
  }
  return { valid: true, serialNumber: normalized };
}

async function findDuplicateProofHash(state, row, col, cellKey, proofHash) {
  const dupImageCell = state.cells.find(
    (item) =>
      (item.row !== row || item.col !== col) &&
      item.proofHash &&
      item.proofHash === proofHash
  );
  if (dupImageCell) {
    return `Duplicate screenshot/photo already used on R${dupImageCell.row + 1}:C${dupImageCell.col + 1}.`;
  }

  const dupProofDoc = await GullakProof.findOne({
    proofHash,
    cellKey: { $ne: cellKey },
  })
    .select('cellKey')
    .lean();
  if (dupProofDoc) {
    return `Duplicate screenshot/photo already used on ${dupProofDoc.cellKey}.`;
  }
  return '';
}

function appendLog(
  state,
  {
    cellKey,
    amount,
    actualAmount = null,
    mismatchDiff = 0,
    action,
    proofNote = '',
    utr = '',
    cashType = 'plain',
    serialNumber = '',
    proofId = null,
    hasProofImage = false,
    proofHash = '',
  }
) {
  const entry = {
    cellKey,
    amount: Number(amount) || 0,
    actualAmount: actualAmount === null || actualAmount === undefined ? null : Number(actualAmount),
    mismatchDiff: Number(mismatchDiff) || 0,
    action,
    proofNote: String(proofNote || '').trim().slice(0, 500),
    utr: String(utr || '').trim().slice(0, 32),
    cashType: ['note', 'coin', 'plain'].includes(cashType) ? cashType : 'plain',
    serialNumber: String(serialNumber || '').trim().toUpperCase().slice(0, 16),
    proofId: proofId || null,
    hasProofImage: Boolean(hasProofImage),
    proofHash: String(proofHash || '').trim().slice(0, 128),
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

const DATE_STR_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function parseUtcDateStr(dateStr) {
  const match = DATE_STR_REGEX.exec(String(dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, utc };
}

function addDaysToDateStr(dateStr, offsetDays) {
  const parsed = parseUtcDateStr(dateStr);
  if (!parsed) return '';
  const target = new Date(parsed.utc.getTime() + offsetDays * 86400000);
  return target.toISOString().slice(0, 10);
}

function getDefaultChallengeStartDate() {
  const todayIst = getIstDateKey();
  const year = Number(todayIst.slice(0, 4));
  return `${year + 1}-01-01`;
}

function generateChallenge365(rawStartDate, isLeapOverride) {
  const startDate =
    typeof rawStartDate === 'string' && rawStartDate.trim()
      ? rawStartDate.trim()
      : getDefaultChallengeStartDate();

  const parsed = parseUtcDateStr(startDate);
  if (!parsed) {
    return { error: 'startDate must be a valid calendar date in YYYY-MM-DD format.' };
  }

  const leap = typeof isLeapOverride === 'boolean' ? isLeapOverride : isLeapYear(parsed.year);
  const totalDays = leap ? 366 : 365;
  const targetAmount = (totalDays * (totalDays + 1)) / 2;

  const cells = Array.from({ length: totalDays }, (_, i) => {
    const dayNumber = i + 1;
    return {
      row: i,
      col: 0,
      cellKey: `D${String(dayNumber).padStart(3, '0')}`,
      dayNumber,
      dateStr: addDaysToDateStr(startDate, i),
      amount: dayNumber,
      actualAmount: null,
      proofNote: '',
      utr: '',
      proofId: null,
      hasProofImage: false,
      proofHash: '',
      status: 'pending',
      mismatchDiff: 0,
      verified: false,
      completedAt: null,
    };
  });

  return {
    mode: 'challenge365',
    challengeStartDate: startDate,
    isLeapYear: leap,
    rows: totalDays,
    cols: 1,
    targetAmount,
    allowedDenominations: [],
    cells,
  };
}

function resolveCellKey(cell) {
  if (cell?.cellKey) return String(cell.cellKey).trim();
  return `R${cell.row + 1}:C${cell.col + 1}`;
}

function serializeState(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.discordWebhookUrl;
  const todayKey = getIstDateKey();
  const cells = Array.isArray(obj.cells) ? obj.cells : [];
  const mode = obj.mode === 'challenge365' ? 'challenge365' : 'matrix';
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
    mode,
    challengeStartDate: obj.challengeStartDate || '',
    isLeapYear: mode === 'challenge365' ? cells.length === 366 : false,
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

// Shared cell update / verification handler supporting both matrix (row/col) and challenge365 (cellKey D001-D366)
async function handleCellUpdate(req, res, next, forceVerify = false) {
  try {
    const body = req.body || {};
    const state = await getOrSeedState();
    const rawCellKey =
      typeof body.cellKey === 'string' ? body.cellKey.trim().toUpperCase() : '';
    const isChallenge = state.mode === 'challenge365';

    let cell = null;
    let row = Number(body.row);
    let col = Number(body.col);

    if (rawCellKey) {
      cell = state.cells.find(
        (item) => item.cellKey && item.cellKey.toUpperCase() === rawCellKey
      );
      if (!cell && /^D(\d{1,3})$/.test(rawCellKey)) {
        const dayNum = Number(rawCellKey.slice(1));
        cell = state.cells.find((item) => Number(item.dayNumber) === dayNum);
      }
      if (!cell && /^R(\d+):?C(\d+)$/.test(rawCellKey)) {
        const match = /^R(\d+):?C(\d+)$/.exec(rawCellKey);
        row = Number(match[1]) - 1;
        col = Number(match[2]) - 1;
        cell = state.cells.find((item) => item.row === row && item.col === col);
      }
      if (!cell) {
        return res.status(404).json({ error: `Cell ${rawCellKey} not found.` });
      }
      row = cell.row;
      col = cell.col;
    } else {
      const maxRows = Math.max(state.rows || DEFAULT_ROWS, state.cells.length);
      const maxCols = Math.max(state.cols || DEFAULT_COLS, 1);

      if (!Number.isInteger(row) || row < 0 || row >= maxRows) {
        return res
          .status(400)
          .json({ error: `row must be an integer between 0 and ${maxRows - 1}.` });
      }
      if (!Number.isInteger(col) || col < 0 || col >= maxCols) {
        return res
          .status(400)
          .json({ error: `col must be an integer between 0 and ${maxCols - 1}.` });
      }

      cell = state.cells.find((item) => item.row === row && item.col === col);
      if (!cell) {
        if (isChallenge) {
          return res.status(404).json({ error: `Day cell (${row}, ${col}) not found.` });
        }
        state.cells.push({
          row,
          col,
          cellKey: '',
          dayNumber: null,
          dateStr: '',
          amount: 0,
          actualAmount: null,
          proofNote: '',
          utr: '',
          cashType: 'plain',
          serialNumber: '',
          proofId: null,
          hasProofImage: false,
          proofHash: '',
          status: 'pending',
          mismatchDiff: 0,
          verified: false,
          completedAt: null,
        });
        cell = state.cells[state.cells.length - 1];
      }
    }

    const cellKey = resolveCellKey(cell);
    const verifyFlag = forceVerify ? body.verified !== false : body.verified;
    let changed = false;
    let depositNotificationPayload = null;

    if (body.amount !== undefined) {
      if (cell.actualAmount !== null && cell.actualAmount !== undefined) {
        return res.status(409).json({
          error: 'Reset this cell to pending before changing its amount.',
        });
      }
      const nextAmount = Number(body.amount);
      if (!Number.isFinite(nextAmount) || nextAmount < 0) {
        return res.status(400).json({ error: 'amount must be a non-negative number.' });
      }
      const rounded = Math.round(nextAmount);
      if (cell.amount !== rounded) {
        cell.amount = rounded;
        appendLog(state, { cellKey, amount: rounded, action: 'amount_updated' });
        changed = true;
      }
    }

    if (verifyFlag === true) {
      if (!(Number(cell.amount) > 0)) {
        return res.status(400).json({ error: 'Cannot verify a zero-amount cell.' });
      }
      if (body.actualAmount === undefined || body.actualAmount === null || body.actualAmount === '') {
        return res.status(400).json({ error: 'actualAmount is required to verify a cell.' });
      }
      const actualAmount = Number(body.actualAmount);
      if (!Number.isFinite(actualAmount) || actualAmount < 0) {
        return res.status(400).json({ error: 'actualAmount must be a non-negative number.' });
      }

      const paidInCash = body.paidInCash === true;
      const cashType = paidInCash
        ? ['note', 'coin', 'plain'].includes(body.cashType)
          ? body.cashType
          : 'plain'
        : 'plain';
      const proofNote = typeof body.proofNote === 'string' ? body.proofNote.trim().slice(0, 500) : '';
      const isDescriptiveCashNote = proofNote.length >= 5 && /[a-zA-Z]{3,}/.test(proofNote);

      let validatedImage = null;
      let validatedUtr = '';
      let validatedSerial = '';

      if (paidInCash) {
        if (cashType === 'note') {
          const imgCheck = validateAndHashProofImage(body.proofImage);
          if (!imgCheck.valid) {
            return res.status(400).json({ error: imgCheck.error });
          }
          const dupHashErr = await findDuplicateProofHash(
            state,
            row,
            col,
            cellKey,
            imgCheck.proofHash
          );
          if (dupHashErr) {
            return res.status(400).json({ error: dupHashErr });
          }
          validatedImage = imgCheck;

          const serialCheck = normalizeAndValidateSerial(body.serialNumber);
          if (!serialCheck.valid) {
            return res.status(400).json({ error: serialCheck.error });
          }
          validatedSerial = serialCheck.serialNumber;

          const dupSerialCell = state.cells.find(
            (item) =>
              (item.row !== row || item.col !== col) &&
              item.serialNumber &&
              item.serialNumber.toUpperCase() === validatedSerial
          );
          if (dupSerialCell) {
            return res.status(409).json({
              error: 'This currency note serial number was already used.',
            });
          }

          const dupSerialDoc = await GullakProof.findOne({
            serialNumber: validatedSerial,
            cellKey: { $ne: cellKey },
          })
            .select('cellKey')
            .lean();
          if (dupSerialDoc) {
            return res.status(409).json({
              error: 'This currency note serial number was already used.',
            });
          }
        } else if (cashType === 'coin') {
          const imgCheck = validateAndHashProofImage(body.proofImage);
          if (!imgCheck.valid) {
            return res.status(400).json({ error: imgCheck.error });
          }
          const dupHashErr = await findDuplicateProofHash(
            state,
            row,
            col,
            cellKey,
            imgCheck.proofHash
          );
          if (dupHashErr) {
            return res.status(400).json({ error: dupHashErr });
          }
          validatedImage = imgCheck;

          if (!isDescriptiveCashNote) {
            return res.status(400).json({
              error:
                'Coin photo mode requires a descriptive note (at least 5 characters, e.g. "Day 1 coin in gullak").',
            });
          }
        } else if (!isDescriptiveCashNote) {
          return res.status(400).json({
            error:
              'Cash mode requires a descriptive note (at least 5 characters, e.g. "Cash note in box").',
          });
        }
      } else {
        const imgCheck = validateAndHashProofImage(body.proofImage);
        if (!imgCheck.valid) {
          return res.status(400).json({ error: imgCheck.error });
        }
        validatedImage = imgCheck;

        const utrCheck = extractAndValidateUtr(proofNote);
        if (!utrCheck.valid) {
          return res.status(400).json({ error: utrCheck.error });
        }
        validatedUtr = utrCheck.utr;

        // Check duplicate proofHash against other cells and GullakProof collection
        const dupHashErr = await findDuplicateProofHash(
          state,
          row,
          col,
          cellKey,
          validatedImage.proofHash
        );
        if (dupHashErr) {
          return res.status(400).json({ error: dupHashErr });
        }

        // Check duplicate UTR against other cells and GullakProof collection
        const dupUtrCell = state.cells.find(
          (item) =>
            (item.row !== row || item.col !== col) &&
            ((item.utr && item.utr === validatedUtr) ||
              (item.proofNote && item.proofNote.includes(validatedUtr)))
        );
        if (dupUtrCell) {
          return res.status(400).json({
            error: `Duplicate UTR ${validatedUtr} already used on ${resolveCellKey(dupUtrCell)}.`,
          });
        }

        const dupUtrDoc = await GullakProof.findOne({
          utr: validatedUtr,
          cellKey: { $ne: cellKey },
        })
          .select('cellKey')
          .lean();
        if (dupUtrDoc) {
          return res.status(400).json({
            error: `Duplicate UTR ${validatedUtr} already used on ${dupUtrDoc.cellKey}.`,
          });
        }
      }

      if (!paidInCash && proofNote) {
        const normalizedNote = proofNote.toLowerCase();
        const dupNoteCell = state.cells.find(
          (item) =>
            (item.row !== row || item.col !== col) &&
            item.proofNote &&
            item.proofNote.trim().toLowerCase() === normalizedNote
        );
        if (dupNoteCell) {
          return res.status(400).json({
            error: `Duplicate UTR / proof note already used on ${resolveCellKey(dupNoteCell)}.`,
          });
        }
      }

      let savedProofId = null;
      if (validatedImage) {
        await GullakProof.deleteMany({ cellKey });
        const createdProof = await GullakProof.create({
          cellKey,
          proofHash: validatedImage.proofHash,
          utr: validatedUtr,
          cashType,
          serialNumber: validatedSerial,
          mimeType: validatedImage.mimeType,
          imageData: validatedImage.imageData,
        });
        savedProofId = createdProof._id;
      } else if (cell.proofId) {
        await GullakProof.deleteMany({ _id: cell.proofId });
      }

      const expectedAmount = Number(cell.amount) || 0;
      const roundedActual = Math.round(actualAmount);
      const diff = roundedActual - expectedAmount;
      const effectiveProofNote =
        proofNote || (cashType === 'note' && validatedSerial ? `Cash note ${validatedSerial}` : '');

      cell.actualAmount = roundedActual;
      cell.proofNote = effectiveProofNote;
      cell.utr = validatedUtr;
      cell.cashType = cashType;
      cell.serialNumber = validatedSerial;
      cell.proofId = savedProofId;
      cell.hasProofImage = Boolean(savedProofId);
      cell.proofHash = validatedImage ? validatedImage.proofHash : '';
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
          proofNote: effectiveProofNote,
          utr: validatedUtr,
          cashType,
          serialNumber: validatedSerial,
          proofId: savedProofId,
          hasProofImage: Boolean(savedProofId),
          proofHash: cell.proofHash,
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
          proofNote: effectiveProofNote,
          utr: validatedUtr,
          cashType,
          serialNumber: validatedSerial,
          proofId: savedProofId,
          hasProofImage: Boolean(savedProofId),
          proofHash: cell.proofHash,
        });
      }
      depositNotificationPayload = {
        cell: {
          row: cell.row,
          col: cell.col,
          cellKey: cell.cellKey,
          dayNumber: cell.dayNumber,
          dateStr: cell.dateStr,
          amount: expectedAmount,
          actualAmount: roundedActual,
        },
        mode: state.mode === 'challenge365' ? 'challenge365' : 'matrix',
        amount: roundedActual,
        expectedAmount,
        method: paidInCash ? 'Cash' : 'UPI',
        cashType,
        serialNumber: validatedSerial,
        ref: paidInCash
          ? cashType === 'note'
            ? validatedSerial
            : effectiveProofNote
          : validatedUtr,
        isMismatch: diff !== 0,
      };
      changed = true;
    } else if (verifyFlag === false) {
      if (cell.proofId) {
        await GullakProof.deleteMany({ _id: cell.proofId });
      }
      await GullakProof.deleteMany({ cellKey });

      cell.verified = false;
      cell.status = 'pending';
      cell.actualAmount = null;
      cell.mismatchDiff = 0;
      cell.proofNote = '';
      cell.utr = '';
      cell.cashType = 'plain';
      cell.serialNumber = '';
      cell.proofId = null;
      cell.hasProofImage = false;
      cell.proofHash = '';
      cell.completedAt = null;
      appendLog(state, {
        cellKey,
        amount: cell.amount,
        action: 'unverified',
      });
      changed = true;
    }

    if (!changed && body.amount === undefined && verifyFlag === undefined) {
      return res.status(400).json({ error: 'Provide verified or amount to update.' });
    }

    state.updatedAt = new Date();
    await state.save();

    if (depositNotificationPayload) {
      const cellsList = Array.isArray(state.cells) ? state.cells : [];
      const isChallengeMode = state.mode === 'challenge365';
      let doneCount = 0;
      let totalCount = 0;
      let verifiedTotal = 0;
      let goalTotal = 0;

      for (const item of cellsList) {
        const amt = Number(item.amount) || 0;
        goalTotal += amt;
        if (isChallengeMode || amt > 0) {
          totalCount += 1;
        }
        if (item.verified && item.status !== 'mismatch') {
          doneCount += 1;
          verifiedTotal += amt;
        }
      }
      if (totalCount === 0) totalCount = cellsList.length;
      if (goalTotal === 0) goalTotal = Number(state.targetAmount) || 0;

      Promise.resolve()
        .then(() =>
          sendGullakDepositNotification({
            ...depositNotificationPayload,
            state,
            totals: { doneCount, totalCount, verifiedTotal, goalTotal },
          })
        )
        .catch((err) => {
          console.error('[Gullak Notify] Deposit notification error:', err.message);
        });
    }

    return res.json({ state: serializeState(state), cell });
  } catch (err) {
    return next(err);
  }
}

// PATCH /api/gullak/cell (admin-only)
router.patch('/cell', (req, res, next) => handleCellUpdate(req, res, next, false));

// POST /api/gullak/verify (admin-only) — dedicated verify endpoint supporting cellKey (D001-D366) & row/col
router.post('/verify', (req, res, next) => handleCellUpdate(req, res, next, true));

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
      if (targetVerified && cell.status === 'mismatch') continue;
      cell.verified = targetVerified;
      cell.status = targetVerified ? 'verified' : 'pending';
      cell.actualAmount = targetVerified ? Number(cell.amount) || 0 : null;
      cell.mismatchDiff = 0;
      cell.completedAt = null;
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
    await GullakProof.deleteMany({});
    const state = await getOrSeedState();
    state.mode = 'matrix';
    state.challengeStartDate = '';
    state.rows = DEFAULT_ROWS;
    state.cols = DEFAULT_COLS;
    state.targetAmount = DEFAULT_TARGET;
    state.allowedDenominations = [...DEFAULT_DENOMINATIONS];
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
    await GullakProof.deleteMany({});
    const state = await getOrSeedState();
    const isChallenge = state.mode === 'challenge365';
    for (const cell of state.cells) {
      if (!isChallenge) {
        cell.amount = 0;
      }
      cell.actualAmount = null;
      cell.proofNote = '';
      cell.utr = '';
      cell.cashType = 'plain';
      cell.serialNumber = '';
      cell.proofId = null;
      cell.hasProofImage = false;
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

// POST /api/gullak/configure (admin-only)
router.post('/configure', async (req, res, next) => {
  try {
    const body = req.body || {};
    const requestedMode = body.mode === 'challenge365' ? 'challenge365' : 'matrix';

    if (requestedMode === 'challenge365') {
      const generated = generateChallenge365(body.startDate, body.isLeapYear);
      if (generated.error) {
        return res.status(400).json({ error: generated.error });
      }

      await GullakProof.deleteMany({});
      const state = await getOrSeedState();
      state.mode = 'challenge365';
      state.challengeStartDate = generated.challengeStartDate;
      state.rows = generated.rows;
      state.cols = generated.cols;
      state.targetAmount = generated.targetAmount;
      state.allowedDenominations = [];
      state.cells = generated.cells;

      appendLog(state, {
        cellKey: 'CONFIG',
        amount: state.targetAmount,
        action: 'configured',
        proofNote: `${generated.rows}-Day Challenge starting ${generated.challengeStartDate}`,
      });

      state.updatedAt = new Date();
      await state.save();
      return res.json({ state: serializeState(state) });
    }

    const targetAmount = Number(body.targetAmount);
    const allowedDenominations = Array.isArray(body.allowedDenominations)
      ? body.allowedDenominations
      : [];

    const generated = generateConfiguredMatrix(targetAmount, allowedDenominations);
    if (generated.error) {
      return res.status(400).json({ error: generated.error });
    }

    await GullakProof.deleteMany({});
    const state = await getOrSeedState();
    state.mode = 'matrix';
    state.challengeStartDate = '';
    state.rows = generated.rows;
    state.cols = generated.cols;
    state.targetAmount = Math.round(targetAmount);
    state.allowedDenominations = generated.allowedDenominations;
    state.cells = generated.cells;

    appendLog(state, {
      cellKey: 'CONFIG',
      amount: state.targetAmount,
      action: 'configured',
      proofNote: `Notes: ${generated.allowedDenominations.map((d) => `₹${d}`).join(', ')}`,
    });

    state.updatedAt = new Date();
    await state.save();
    return res.json({ state: serializeState(state) });
  } catch (err) {
    return next(err);
  }
});

function extractReminderSettings(state) {
  const todayKey = getIstDateKey();
  return {
    discordWebhookUrl: '',
    discordWebhookConfigured: Boolean(
      state.discordWebhookUrl || process.env.DISCORD_GULLAK_WEBHOOK_URL
    ),
    discordUserId: state.discordUserId || process.env.DISCORD_USER_ID || '',
    mentionMode: state.mentionMode || 'user',
    nagEnabled: state.nagEnabled !== false,
    nagStartTime: state.nagStartTime || '21:00',
    nagEndTime: state.nagEndTime || '22:30',
    nagIntervalMinutes: Number(state.nagIntervalMinutes) || 5,
    nagMessageTemplate: state.nagMessageTemplate || DEFAULT_NAG_TEMPLATE,
    depositMessageTemplate: state.depositMessageTemplate || DEFAULT_DEPOSIT_TEMPLATE,
    pausedToday: state.nagPausedDate === todayKey,
    lastNagAt: state.lastNagAt || null,
  };
}

// GET /api/gullak/proof/:idOrKey (admin-only) — fetch stored proof image on demand
router.get('/proof/:idOrKey', async (req, res, next) => {
  try {
    const rawParam = String(req.params.idOrKey || '').trim();
    if (!rawParam) {
      return res.status(400).json({ error: 'Proof ID or cell key is required.' });
    }

    let proof = null;
    if (mongoose.isValidObjectId(rawParam)) {
      proof = await GullakProof.findById(rawParam).lean();
    } else {
      const normalizedKey = rawParam.toUpperCase().replace(/^(R\d+)C(\d+)$/, '$1:$2');
      proof = await GullakProof.findOne({ cellKey: normalizedKey })
        .sort({ createdAt: -1 })
        .lean();
    }

    if (!proof) {
      return res.status(404).json({ error: 'Proof screenshot not found.' });
    }

    return res.json({ proof });
  } catch (err) {
    return next(err);
  }
});

// GET /api/gullak/settings (admin-only)
router.get('/settings', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    return res.json({ settings: extractReminderSettings(state) });
  } catch (err) {
    return next(err);
  }
});

// Shared handler for PUT and PATCH /api/gullak/settings (admin-only)
async function handleUpdateSettings(req, res, next) {
  try {
    const body = req.body || {};
    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

    const state = await getOrSeedState();

    if (body.discordWebhookUrl !== undefined) {
      const url = typeof body.discordWebhookUrl === 'string' ? body.discordWebhookUrl.trim() : '';
      if (url) {
        if (!DISCORD_WEBHOOK_URL_REGEX.test(url)) {
          return res.status(400).json({
            error: 'discordWebhookUrl must be a valid Discord webhook URL (https://discord.com/api/webhooks/...).',
          });
        }
        state.discordWebhookUrl = url.slice(0, 500);
      }
      // Blank input keeps existing state.discordWebhookUrl
    }

    if (body.discordUserId !== undefined) {
      const userId = typeof body.discordUserId === 'string' ? body.discordUserId.trim() : '';
      if (userId && !/^\d{15,25}$/.test(userId)) {
        return res.status(400).json({ error: 'discordUserId must be a valid numeric Discord ID.' });
      }
      state.discordUserId = userId.slice(0, 32);
    }

    if (body.mentionMode !== undefined) {
      state.mentionMode = body.mentionMode === 'everyone' ? 'everyone' : 'user';
    }

    if (body.nagEnabled !== undefined) {
      state.nagEnabled = Boolean(body.nagEnabled);
    }

    if (body.nagStartTime !== undefined) {
      const start = String(body.nagStartTime || '').trim();
      if (!timeRegex.test(start)) {
        return res.status(400).json({ error: 'nagStartTime must be in HH:MM (24-hour) format.' });
      }
      state.nagStartTime = start;
    }

    if (body.nagEndTime !== undefined) {
      const end = String(body.nagEndTime || '').trim();
      if (!timeRegex.test(end)) {
        return res.status(400).json({ error: 'nagEndTime must be in HH:MM (24-hour) format.' });
      }
      state.nagEndTime = end;
    }

    if (body.nagIntervalMinutes !== undefined) {
      const interval = Number(body.nagIntervalMinutes);
      if (!Number.isFinite(interval) || interval < 1 || interval > 1440) {
        return res.status(400).json({ error: 'nagIntervalMinutes must be between 1 and 1440.' });
      }
      state.nagIntervalMinutes = Math.floor(interval);
    }

    if (body.nagMessageTemplate !== undefined) {
      if (typeof body.nagMessageTemplate !== 'string') {
        return res.status(400).json({ error: 'nagMessageTemplate must be a string.' });
      }
      const tpl = body.nagMessageTemplate.trim();
      if (tpl.length > 1000) {
        return res.status(400).json({ error: 'nagMessageTemplate must be at most 1000 characters.' });
      }
      state.nagMessageTemplate = tpl || DEFAULT_NAG_TEMPLATE;
    }

    if (body.depositMessageTemplate !== undefined) {
      if (typeof body.depositMessageTemplate !== 'string') {
        return res.status(400).json({ error: 'depositMessageTemplate must be a string.' });
      }
      const tpl = body.depositMessageTemplate.trim();
      if (tpl.length > 1000) {
        return res
          .status(400)
          .json({ error: 'depositMessageTemplate must be at most 1000 characters.' });
      }
      state.depositMessageTemplate = tpl || DEFAULT_DEPOSIT_TEMPLATE;
    }

    appendLog(state, {
      cellKey: 'SETTINGS',
      amount: 0,
      action: 'settings_updated',
      proofNote: `${state.nagStartTime}–${state.nagEndTime} IST · ${state.nagIntervalMinutes}m`,
    });

    state.updatedAt = new Date();
    await state.save();
    return res.json({
      settings: extractReminderSettings(state),
      state: serializeState(state),
    });
  } catch (err) {
    return next(err);
  }
}

router.put('/settings', handleUpdateSettings);
router.patch('/settings', handleUpdateSettings);

// POST /api/gullak/test-reminder (admin-only)
router.post('/test-reminder', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    const overrideUrl =
      typeof req.body?.discordWebhookUrl === 'string' ? req.body.discordWebhookUrl.trim() : '';
    if (overrideUrl && !DISCORD_WEBHOOK_URL_REGEX.test(overrideUrl)) {
      return res.status(400).json({
        error: 'discordWebhookUrl must be a valid Discord webhook URL (https://discord.com/api/webhooks/...).',
      });
    }
    const overrideUserId =
      typeof req.body?.discordUserId === 'string' ? req.body.discordUserId.trim() : '';
    const overrideTemplate =
      typeof req.body?.nagMessageTemplate === 'string'
        ? req.body.nagMessageTemplate.trim().slice(0, 1000)
        : '';
    await sendTestGullakReminder(state, overrideUrl, overrideUserId, overrideTemplate);
    return res.json({ sent: true });
  } catch (err) {
    return next(err);
  }
});

// POST /api/gullak/test-deposit (admin-only)
router.post('/test-deposit', async (req, res, next) => {
  try {
    const state = await getOrSeedState();
    const overrideUrl =
      typeof req.body?.discordWebhookUrl === 'string' ? req.body.discordWebhookUrl.trim() : '';
    if (overrideUrl && !DISCORD_WEBHOOK_URL_REGEX.test(overrideUrl)) {
      return res.status(400).json({
        error: 'discordWebhookUrl must be a valid Discord webhook URL (https://discord.com/api/webhooks/...).',
      });
    }
    const overrideTemplate =
      typeof req.body?.depositMessageTemplate === 'string'
        ? req.body.depositMessageTemplate.trim().slice(0, 1000)
        : '';
    await sendTestGullakDepositNotification(state, overrideUrl, overrideTemplate);
    return res.json({ sent: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
