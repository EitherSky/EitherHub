import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Grid3X3,
  History,
  ImagePlus,
  KeyRound,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api } from '../api.js';

const SESSION_KEY = 'eitherhub_admin_key';
const STANDARD_NOTES = [50, 100, 200, 300, 400, 500, 1000];
const PRESET_TARGETS = [
  { label: '₹10K', value: 10000 },
  { label: '₹20K', value: 20000 },
  { label: '₹50K', value: 50000 },
  { label: '₹1L', value: 100000 },
];
const DEFAULT_CHALLENGE_START = '2027-01-01';
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getIstTodayKey() {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function isLeapYearClient(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function parseChallengeDate(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null;
  return { year, monthIdx, day };
}

function formatShortDateLabel(dateStr) {
  const parsed = parseChallengeDate(dateStr);
  if (!parsed) return '';
  return `${SHORT_MONTHS[parsed.monthIdx]} ${parsed.day}`;
}

function formatLongDateLabel(dateStr) {
  const parsed = parseChallengeDate(dateStr);
  if (!parsed) return dateStr || '';
  return `${SHORT_MONTHS[parsed.monthIdx]} ${parsed.day}, ${parsed.year}`;
}

function getCellDisplayKey(cell, mode) {
  if (!cell) return '';
  if (mode === 'challenge365' || (cell.cellKey && /^D\d+$/i.test(cell.cellKey))) {
    return cell.cellKey || `D${String(Number(cell.dayNumber) || cell.row + 1).padStart(3, '0')}`;
  }
  return `R${cell.row + 1}:C${cell.col + 1}`;
}

function getCellModalTitle(cell, mode) {
  if (!cell) return '';
  const key = getCellDisplayKey(cell, mode);
  if (mode === 'challenge365' || (cell.cellKey && /^D\d+$/i.test(cell.cellKey))) {
    const dayNum = Number(cell.dayNumber) || cell.row + 1;
    const shortDate = formatShortDateLabel(cell.dateStr);
    return shortDate ? `Day ${dayNum} (${shortDate}) · ${key}` : `Day ${dayNum} · ${key}`;
  }
  return key;
}

function formatCompactMilestone(value) {
  const num = Number(value) || 0;
  if (num >= 100000) {
    const lakhs = num / 100000;
    return `₹${Number.isInteger(lakhs) ? lakhs : Number(lakhs.toFixed(2))}L`;
  }
  if (num >= 1000) {
    const k = num / 1000;
    return `₹${Number.isInteger(k) ? k : Number(k.toFixed(1))}K`;
  }
  return `₹${num}`;
}
const PAYMENT_KEYWORDS = [
  'paid',
  'completed',
  'successful',
  'success',
  'sent',
  'debited',
  'upi',
  'utr',
  'txn id',
  'ref',
  'transaction',
  'google pay',
  'phonepe',
  'paytm',
  'bhim',
  '₹',
  'rs',
];

async function computeFileSha256(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const UTR_EXTRACT_REGEX =
  /(?:upi\s*txn\s*id|txn\s*id|transaction\s*id|upi\s*ref(?:\s*no\.?)?|ref(?:erence)?(?:\s*no\.?)?|utr|rrn)\s*[:\-]?\s*([0-9Oo]{12})\b/i;
const STRICT_UTR_REGEX = /^\d{12}$/;
const STANDALONE_12_DIGIT_REGEX = /\b(\d{12})\b/g;
const ACCOUNT_CONTEXT_REGEX = /(?:a\/c|acct|account(?:\s*no\.?)?|acc\s*no\.?|card|ifsc|micr|bank\s*a\/c)[\s:.\-#x*]*$/i;
const STRONG_UPI_ID_REGEX =
  /(?:upi\s*txn\s*id|txn\s*id|transaction\s*id|upi\s*ref|ref\s*no|utr|rrn)/i;
const STRONG_UPI_CONTEXT_REGEX =
  /(?:paid\s*via|transfer\s*successful|payment\s*successful|paid\s*to|money\s*sent|completed|debited\s*from|sent\s*to)/i;
const NOTE_SERIAL_EXTRACT_REGEX = /\b([0-9][A-Z]{2}[\s-]?[0-9]{6})\b/i;
const STRICT_NOTE_SERIAL_REGEX = /^[0-9][A-Z]{2}[0-9]{6}$/;

function normalizeSerial(raw) {
  return String(raw || '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();
}

function isDescriptiveCashNote(note) {
  const trimmed = String(note || '').trim();
  return trimmed.length >= 5 && /[a-zA-Z]{3,}/.test(trimmed);
}

function isValidUtrDigits(utr) {
  if (!/^\d{12}$/.test(utr)) return false;
  if (/^(\d)\1{11}$/.test(utr)) return false;
  if ('01234567890123456789'.includes(utr) || '98765432109876543210'.includes(utr)) return false;
  return true;
}

function looksLikeTimestamp12(digits) {
  // Exclude YYYYMMDDHHMM (e.g. 202701011230)
  const yyyymmdd = /^(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])([01]\d|2[0-3])([0-5]\d)$/;
  if (yyyymmdd.test(digits)) return true;
  // Exclude DDMMYYYYHHMM (e.g. 010120271230)
  const ddmmyyyy = /^(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])(20\d{2})([01]\d|2[0-3])([0-5]\d)$/;
  return ddmmyyyy.test(digits);
}

function extractUtrFromText(text) {
  const source = String(text || '');
  // Replace O/o with 0 only inside candidate ID substrings immediately after UPI/UTR labels
  const labeledRegex = new RegExp(UTR_EXTRACT_REGEX.source, 'gi');
  let labeledMatch;
  while ((labeledMatch = labeledRegex.exec(source)) !== null) {
    const candidate = labeledMatch[1].replace(/[Oo]/g, '0');
    if (isValidUtrDigits(candidate)) {
      return candidate;
    }
  }

  // Fallback: standalone 12-digit number excluding timestamps and account-number contexts
  STANDALONE_12_DIGIT_REGEX.lastIndex = 0;
  let match;
  while ((match = STANDALONE_12_DIGIT_REGEX.exec(source)) !== null) {
    const candidate = match[1];
    if (!isValidUtrDigits(candidate)) continue;
    if (looksLikeTimestamp12(candidate)) continue;
    const prefix = source.slice(Math.max(0, match.index - 24), match.index);
    if (ACCOUNT_CONTEXT_REGEX.test(prefix)) continue;
    return candidate;
  }
  return '';
}

function stripToUtrDigits(raw) {
  const source = String(raw || '').trim();
  const extracted = extractUtrFromText(source);
  if (extracted) return extracted;
  return source
    .replace(/^(?:upi\s*txn\s*id|txn\s*id|transaction\s*id|upi\s*ref(?:\s*no\.?)?|ref(?:\s*no\.?)?|utr|rrn)\s*[:#\-]?\s*/i, '')
    .replace(/\D+/g, '');
}

function preprocessImageForOcr(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file.'));
    };
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width < 1400) {
          const scale = Math.min(2.5, 1400 / Math.max(1, width));
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        } else if (width > 1800) {
          const scale = 1800 / width;
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        // Pass 1: Full preprocessed canvas
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = width;
        fullCanvas.height = height;
        const fullCtx = fullCanvas.getContext('2d');
        fullCtx.drawImage(img, 0, 0, width, height);

        const fullData = fullCtx.getImageData(0, 0, width, height);
        const fPixels = fullData.data;
        const contrast1 = 1.4;
        for (let i = 0; i < fPixels.length; i += 4) {
          const gray = 0.299 * fPixels[i] + 0.587 * fPixels[i + 1] + 0.114 * fPixels[i + 2];
          const boosted = Math.max(0, Math.min(255, (gray - 128) * contrast1 + 128));
          fPixels[i] = boosted;
          fPixels[i + 1] = boosted;
          fPixels[i + 2] = boosted;
        }
        fullCtx.putImageData(fullData, 0, 0);
        const fullDataUrl = fullCanvas.toDataURL('image/png');

        // Pass 2: Cropped middle band (25%–70% height, trimmed 8% left/right) with stronger contrast
        const cropX = Math.round(width * 0.08);
        const cropY = Math.round(height * 0.25);
        const cropW = Math.max(1, Math.round(width * 0.84));
        const cropH = Math.max(1, Math.round(height * 0.45));

        const midCanvas = document.createElement('canvas');
        midCanvas.width = cropW;
        midCanvas.height = cropH;
        const midCtx = midCanvas.getContext('2d');
        midCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

        const midData = midCtx.getImageData(0, 0, cropW, cropH);
        const mPixels = midData.data;
        const contrast2 = 2.2;
        for (let i = 0; i < mPixels.length; i += 4) {
          const gray = 0.299 * mPixels[i] + 0.587 * mPixels[i + 1] + 0.114 * mPixels[i + 2];
          const boosted = Math.max(0, Math.min(255, (gray - 128) * contrast2 + 128));
          mPixels[i] = boosted;
          mPixels[i + 1] = boosted;
          mPixels[i + 2] = boosted;
        }
        midCtx.putImageData(midData, 0, 0);
        const middleBandDataUrl = midCanvas.toDataURL('image/png');

        // Pass 3: Cropped upper header band (5%–45% height, trimmed 5% left/right) for bold ₹1 headers next to checkmarks
        const topX = Math.round(width * 0.05);
        const topY = Math.round(height * 0.05);
        const topW = Math.max(1, Math.round(width * 0.9));
        const topH = Math.max(1, Math.round(height * 0.4));

        const topCanvas = document.createElement('canvas');
        topCanvas.width = topW;
        topCanvas.height = topH;
        const topCtx = topCanvas.getContext('2d');
        topCtx.drawImage(img, topX, topY, topW, topH, 0, 0, topW, topH);

        const topData = topCtx.getImageData(0, 0, topW, topH);
        const tPixels = topData.data;
        const contrast3 = 1.8;
        for (let i = 0; i < tPixels.length; i += 4) {
          const gray = 0.299 * tPixels[i] + 0.587 * tPixels[i + 1] + 0.114 * tPixels[i + 2];
          const boosted = Math.max(0, Math.min(255, (gray - 128) * contrast3 + 128));
          tPixels[i] = boosted;
          tPixels[i + 1] = boosted;
          tPixels[i + 2] = boosted;
        }
        topCtx.putImageData(topData, 0, 0);
        const topBandDataUrl = topCanvas.toDataURL('image/png');

        resolve({ fullDataUrl, middleBandDataUrl, topBandDataUrl });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.src = objectUrl;
  });
}

function normalizeOcrAmountText(text) {
  return String(text || '')
    // Separate common checkmark / circle / bullet icon artifacts adjacent to digits
    .replace(/[✓✔☑✅®©•●◉○◌◯◎◦·]/g, ' ')
    // Strip thousands separators between digits (e.g. 1,000 -> 1000)
    .replace(/(\d),(?=\d)/g, '$1')
    // Collapse OCR spacing around decimal points (e.g. 1 . 00 -> 1.00)
    .replace(/(\d)[ \t]*\.[ \t]*(\d)/g, '$1.$2')
    // Treat trailing circle artifact read as O/o next to an amount as a separator (e.g. ₹1O -> ₹1 )
    .replace(/(\d)(?:[ \t]*[Oo])(?=\s|$|[^\w])/g, '$1 ')
    // Strip common inline dates and times (using horizontal whitespace only) so e.g. "1 Jan" or "12:15" don't false-match ₹1
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/\b\d{1,2}[ \t]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, ' ')
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[ \t]+\d{1,2}\b/gi, ' ');
}

function textContainsAmount(text, amount) {
  const num = Math.round(Number(amount) || 0);
  if (num <= 0) return true;

  const cleaned = normalizeOcrAmountText(text);
  const escaped = String(num).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefixGroup = '(?:₹|rs\\.?|re\\.?|inr|[frt¥€$])';

  // Standalone amount on its own line (e.g. "₹1", "= ₹1", "1.00", "1", "Re 1")
  const standaloneLinePattern = new RegExp(
    `^[ \\t]*(?:=[ \\t]*)?${prefixGroup}?[ \\t.]*${escaped}(?:\\.0{1,2})?[ \\t]*$`,
    'im'
  );
  if (standaloneLinePattern.test(cleaned)) return true;

  // Currency prefix (including common Tesseract misreads of ₹) right before amount
  const misreadPrefixPattern = new RegExp(
    `(?:^|[^a-z0-9])${prefixGroup}[ \\t.:=]*${escaped}(?:\\.0{1,2})?(?=$|[^\\d.])`,
    'im'
  );
  if (misreadPrefixPattern.test(cleaned)) return true;

  // Direct standalone amount token or "= amount" without matching larger numbers or fractional decimals
  const directPattern = new RegExp(
    `(?:^|[^\\d.])(?:=[ \\t]*)?${escaped}(?:\\.0{1,2})?(?=$|[^\\d.])`,
    'm'
  );
  return directPattern.test(cleaned);
}

async function validateProofImageOcr(file, expectedAmount, actualAmount) {
  const { fullDataUrl, middleBandDataUrl, topBandDataUrl } = await preprocessImageForOcr(file);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const pass1 = await worker.recognize(fullDataUrl);
    const pass1Text = String(pass1?.data?.text || '').trim();

    const matchesTargetAmount = (txt) =>
      textContainsAmount(txt, expectedAmount) ||
      (Number.isFinite(Number(actualAmount)) &&
        Number(actualAmount) !== expectedAmount &&
        textContainsAmount(txt, actualAmount));

    let combinedText = pass1Text;

    // Second fallback pass on cropped middle band if amount wasn't found in Pass 1
    if (!matchesTargetAmount(combinedText)) {
      await worker.setParameters({ tessedit_pageseg_mode: '11' }); // PSM.SPARSE_TEXT
      const pass2Sparse = await worker.recognize(middleBandDataUrl);
      const pass2Text = String(pass2Sparse?.data?.text || '').trim();
      combinedText = [pass1Text, pass2Text].filter(Boolean).join('\n---\n');

      if (!matchesTargetAmount(combinedText)) {
        await worker.setParameters({ tessedit_pageseg_mode: '6' }); // PSM.SINGLE_BLOCK
        const pass2Block = await worker.recognize(middleBandDataUrl);
        const pass2BlockText = String(pass2Block?.data?.text || '').trim();
        combinedText = [pass1Text, pass2Text, pass2BlockText].filter(Boolean).join('\n---\n');
      }

      // Third fallback pass on upper header band (for bold ₹1 next to green checkmarks)
      if (!matchesTargetAmount(combinedText)) {
        await worker.setParameters({ tessedit_pageseg_mode: '11' }); // PSM.SPARSE_TEXT
        const pass3Top = await worker.recognize(topBandDataUrl);
        const pass3Text = String(pass3Top?.data?.text || '').trim();
        combinedText = [combinedText, pass3Text].filter(Boolean).join('\n---\n');
      }
    }

    const normalized = combinedText.toLowerCase();
    const extractedUtr = extractUtrFromText(combinedText);

    const hasKeyword = PAYMENT_KEYWORDS.some((kw) => normalized.includes(kw));
    if (!hasKeyword) {
      return {
        valid: false,
        needsManualAmountConfirm: false,
        extractedText: combinedText,
        extractedUtr,
        error: `Random/unrelated image — Screenshot does not look like a valid payment proof for ₹${expectedAmount}.`,
      };
    }

    const hasExpected = textContainsAmount(combinedText, expectedAmount);
    const hasActual =
      Number.isFinite(Number(actualAmount)) &&
      Number(actualAmount) !== expectedAmount &&
      textContainsAmount(combinedText, actualAmount);

    if (!hasExpected && !hasActual) {
      const hasStrongUpiId = STRONG_UPI_ID_REGEX.test(combinedText);
      const hasStrongContext = STRONG_UPI_CONTEXT_REGEX.test(combinedText);
      if (extractedUtr && hasStrongUpiId && hasStrongContext) {
        return {
          valid: false,
          needsManualAmountConfirm: true,
          extractedText: combinedText,
          extractedUtr,
          error: `Amount ₹${expectedAmount} was not clearly read next to the icon, but a valid UPI receipt (${extractedUtr}) was detected. Confirm the amount below to continue.`,
        };
      }
      return {
        valid: false,
        needsManualAmountConfirm: false,
        extractedText: combinedText,
        extractedUtr,
        error: `Amount ₹${expectedAmount} not found in screenshot — Screenshot does not look like a valid payment proof for ₹${expectedAmount}.`,
      };
    }

    if (!extractedUtr) {
      return {
        valid: false,
        needsManualAmountConfirm: false,
        extractedText: combinedText,
        extractedUtr: '',
        error: 'Could not detect a 12-digit UTR in screenshot — upload a clearer UPI receipt',
      };
    }

    return {
      valid: true,
      needsManualAmountConfirm: false,
      extractedText: combinedText,
      extractedUtr,
      error: '',
    };
  } finally {
    await worker.terminate();
  }
}

async function scanNotePhotoOcr(file, expectedAmount, actualAmount) {
  const { fullDataUrl, middleBandDataUrl } = await preprocessImageForOcr(file);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const pass1 = await worker.recognize(fullDataUrl);
    const pass1Text = String(pass1?.data?.text || '').trim();
    let combinedText = pass1Text;

    let serialMatch = NOTE_SERIAL_EXTRACT_REGEX.exec(pass1Text);
    if (!serialMatch) {
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const pass2 = await worker.recognize(middleBandDataUrl);
      const pass2Text = String(pass2?.data?.text || '').trim();
      combinedText = [pass1Text, pass2Text].filter(Boolean).join('\n---\n');
      serialMatch = NOTE_SERIAL_EXTRACT_REGEX.exec(combinedText);
    }

    const extractedSerial = serialMatch ? normalizeSerial(serialMatch[1]) : '';
    const denominationMatched =
      textContainsAmount(combinedText, expectedAmount) ||
      (Number.isFinite(Number(actualAmount)) &&
        Number(actualAmount) !== expectedAmount &&
        textContainsAmount(combinedText, actualAmount));

    return {
      extractedSerial,
      extractedText: combinedText,
      denominationMatched,
    };
  } finally {
    await worker.terminate();
  }
}
const MILESTONES = [
  { amount: 5000, label: '₹5K' },
  { amount: 10000, label: '₹10K' },
  { amount: 15000, label: '₹15K' },
  { amount: 20000, label: '₹20K' },
];

function formatInr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  const abs = Math.abs(Math.round(num));
  return `${num < 0 ? '-' : ''}₹${abs.toLocaleString('en-IN')}`;
}

function formatMismatchBadge(diff) {
  const num = Math.round(Number(diff) || 0);
  if (num === 0) return '';
  return num > 0
    ? `+₹${num.toLocaleString('en-IN')}`
    : `-₹${Math.abs(num).toLocaleString('en-IN')}`;
}

function formatActionLabel(action) {
  switch (action) {
    case 'verified':
      return 'Verified';
    case 'mismatch':
      return 'Mismatch';
    case 'unverified':
      return 'Unverified';
    case 'amount_updated':
      return 'Amount Edited';
    case 'check_all':
      return 'Checked All';
    case 'uncheck_all':
      return 'Unchecked All';
    case 'reset_preset':
      return 'Reset Preset';
    case 'clear_all':
      return 'Cleared All';
    case 'preset_seeded':
      return 'Preset Seeded';
    case 'nag_enabled':
      return 'Nag Enabled';
    case 'nag_disabled':
      return 'Nag Disabled';
    case 'nag_paused_today':
      return 'Paused Today';
    case 'nag_resumed_today':
      return 'Resumed Today';
    case 'configured':
      return 'Configured';
    default:
      return action || 'Updated';
  }
}

function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const MatrixCell = memo(function MatrixCell({
  cell,
  verifyMode,
  isEditing,
  onOpenProof,
  onStartEdit,
  onSaveAmount,
  onCancelEdit,
  large = false,
}) {
  const [draft, setDraft] = useState(String(cell.amount ?? 0));
  const inputRef = useRef(null);

  useEffect(() => {
    setDraft(String(cell.amount ?? 0));
  }, [cell.amount, isEditing]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  function commitAmount() {
    const parsed = Math.max(0, Math.round(Number(draft) || 0));
    if (parsed !== cell.amount) {
      onSaveAmount(cell.row, cell.col, parsed);
    } else {
      onCancelEdit();
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitAmount();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(String(cell.amount ?? 0));
      onCancelEdit();
    }
  }

  if (isEditing) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-accent bg-input px-2 ${
          large ? 'h-14' : 'h-10'
        }`}
      >
        <input
          ref={inputRef}
          type="number"
          min={0}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitAmount}
          onKeyDown={handleKeyDown}
          aria-label={`Amount for R${cell.row + 1}:C${cell.col + 1}`}
          className="tabular-nums-mono w-full bg-transparent text-center text-sm font-bold text-ink focus:outline-none"
        />
      </div>
    );
  }

  const isMismatch = cell.status === 'mismatch';
  const isVerified = cell.verified && cell.status !== 'mismatch';

  return (
    <button
      type="button"
      onClick={() => (verifyMode ? onOpenProof(cell) : onStartEdit(cell.row, cell.col))}
      title={
        verifyMode
          ? `R${cell.row + 1}:C${cell.col + 1}: Click to verify with payment proof`
          : `R${cell.row + 1}:C${cell.col + 1}: Click to edit amount`
      }
      className={`group relative flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 transition-colors ${
        large ? 'h-14 px-3.5' : 'h-10'
      } ${
        isMismatch
          ? 'border-danger/50 bg-danger/10 text-danger-light hover:border-danger'
          : isVerified
          ? 'border-success/40 bg-success/10 text-success-light hover:border-success/60'
          : 'border-line bg-canvas text-ink hover:border-accent/50 hover:bg-elevated'
      }`}
    >
      <span className={`tabular-nums-mono font-semibold ${large ? 'text-base' : 'text-xs sm:text-sm'}`}>
        {cell.amount > 0 ? `₹${cell.amount}` : '₹0'}
      </span>

      {isMismatch ? (
        <span className="tabular-nums-mono rounded bg-danger/20 px-1 py-0.5 text-[10px] font-bold text-danger-light">
          {formatMismatchBadge(cell.mismatchDiff)}
        </span>
      ) : (
        <span
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
            isVerified
              ? 'border-success/50 bg-success/20 text-success-light'
              : 'border-line bg-surface text-transparent group-hover:text-ink-muted/50'
          }`}
        >
          <Check size={11} />
        </span>
      )}
    </button>
  );
});

const ChallengeDayTile = memo(function ChallengeDayTile({ cell, isToday, onOpenProof }) {
  const isMismatch = cell.status === 'mismatch';
  const isVerified = cell.verified && cell.status !== 'mismatch';
  const dayNum = Number(cell.dayNumber) || cell.row + 1;

  return (
    <button
      type="button"
      onClick={() => onOpenProof(cell)}
      title={`Day ${dayNum} (${cell.shortDate || cell.dateStr}): ₹${cell.amount} — Click to verify proof`}
      className={`group flex flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors ${
        isMismatch
          ? 'border-danger/50 bg-danger/10 text-danger-light hover:border-danger'
          : isVerified
          ? 'border-success/40 bg-success/10 text-success-light hover:border-success/60'
          : isToday
          ? 'border-accent bg-elevated text-ink hover:border-accent'
          : 'border-line bg-canvas text-ink hover:border-accent/50 hover:bg-elevated'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="tabular-nums-mono text-[10px] font-semibold text-ink-muted">
          D{dayNum}
          {isToday && !isVerified && !isMismatch && (
            <span className="ml-1 rounded bg-accent px-1 py-0 text-[9px] font-bold uppercase text-canvas">
              Today
            </span>
          )}
        </span>
        {isMismatch ? (
          <span className="tabular-nums-mono rounded bg-danger/20 px-1 text-[9px] font-bold text-danger-light">
            {formatMismatchBadge(cell.mismatchDiff)}
          </span>
        ) : (
          <span
            className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
              isVerified
                ? 'border-success/50 bg-success/20 text-success-light'
                : 'border-line bg-surface text-transparent group-hover:text-ink-muted/50'
            }`}
          >
            <Check size={9} />
          </span>
        )}
      </div>

      <span className="tabular-nums-mono text-sm font-bold leading-tight">
        ₹{cell.amount}
      </span>

      <span className="text-[10px] text-ink-muted">
        {cell.shortDate || cell.dateStr || `Day ${dayNum}`}
      </span>
    </button>
  );
});

export default function Gullak() {
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const adminKeyRef = useRef(adminKey);
  const [keyInput, setKeyInput] = useState('');
  const [authChecking, setAuthChecking] = useState(Boolean(sessionStorage.getItem(SESSION_KEY)));
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    adminKeyRef.current = adminKey;
  }, [adminKey]);

  const [gullak, setGullak] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // UI modes & controls
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'row'
  const [activeRow, setActiveRow] = useState(0);
  const [activeMonth, setActiveMonth] = useState('ALL');
  const [verifyMode, setVerifyMode] = useState(true);
  const [editingCell, setEditingCell] = useState(null); // { row, col } | null
  const [logsOpen, setLogsOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(''); // '' | 'reset' | 'clear'

  // Payment Proof Modal state
  const [proofCell, setProofCell] = useState(null);
  const [actualAmountInput, setActualAmountInput] = useState('');
  const [proofNoteInput, setProofNoteInput] = useState('');
  const [proofImageInput, setProofImageInput] = useState('');
  const [proofHashInput, setProofHashInput] = useState('');
  const [proofImageError, setProofImageError] = useState('');
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrValid, setOcrValid] = useState(true);
  const [ocrExtractedText, setOcrExtractedText] = useState('');
  const [needsAmountConfirm, setNeedsAmountConfirm] = useState(false);
  const [amountConfirmed, setAmountConfirmed] = useState(false);
  const [paidInCash, setPaidInCash] = useState(false);
  const [cashType, setCashType] = useState('note'); // 'note' | 'coin' | 'plain'
  const [serialNumberInput, setSerialNumberInput] = useState('');
  const [noteDenomHint, setNoteDenomHint] = useState('');
  const [proofCache, setProofCache] = useState({});
  const [loadingProofKey, setLoadingProofKey] = useState('');
  const scanIdRef = useRef(0);

  // Configurator Modal state
  const [configOpen, setConfigOpen] = useState(false);
  const [configMode, setConfigMode] = useState('matrix'); // 'matrix' | 'challenge365'
  const [configTarget, setConfigTarget] = useState('20000');
  const [configDenoms, setConfigDenoms] = useState([500, 400, 300, 200, 100]);
  const [configStartDate, setConfigStartDate] = useState(DEFAULT_CHALLENGE_START);
  const [customNoteInput, setCustomNoteInput] = useState('');
  const [confirmRebuild, setConfirmRebuild] = useState(false);

  // Inline start date state for active 365-Day Challenge
  const [challengeStartDraft, setChallengeStartDraft] = useState(DEFAULT_CHALLENGE_START);
  const [confirmStartChange, setConfirmStartChange] = useState(false);

  function flashNotice(message) {
    setNotice(message);
    setTimeout(() => setNotice((prev) => (prev === message ? '' : prev)), 2800);
  }

  const handleLogout = useCallback((message = '') => {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminKey('');
    setIsAuthenticated(false);
    setKeyInput('');
    setGullak(null);
    setNotice('');
    if (message) setError(message);
  }, []);

  const handleUnauthorized = useCallback(
    (err) => {
      if (err?.status === 401) {
        handleLogout('Your admin key was rejected or expired. Please sign in again.');
        return true;
      }
      return false;
    },
    [handleLogout]
  );

  const loadGullak = useCallback(
    async (activeKey) => {
      const key = activeKey || adminKeyRef.current;
      if (!key) return;
      setLoading(true);
      setError('');
      try {
        const data = await api.getGullak(key);
        if (data?.state) setGullak(data.state);
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    let active = true;
    async function verifySavedKey() {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (!saved) {
        setAuthChecking(false);
        return;
      }
      try {
        await api.verifyAdminKey(saved);
        if (active) {
          setAdminKey(saved);
          setIsAuthenticated(true);
          loadGullak(saved);
        }
      } catch (err) {
        if (active) {
          if (err.status === 401) {
            sessionStorage.removeItem(SESSION_KEY);
            setAdminKey('');
            setIsAuthenticated(false);
          } else {
            setError(err.message);
          }
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    }
    verifySavedKey();
    return () => {
      active = false;
    };
  }, [loadGullak]);

  async function handleLogin(e) {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setError('Please enter your admin key.');
      return;
    }

    setAuthChecking(true);
    setError('');
    try {
      await api.verifyAdminKey(trimmed);
      sessionStorage.setItem(SESSION_KEY, trimmed);
      setAdminKey(trimmed);
      setIsAuthenticated(true);
      setKeyInput('');
      flashNotice('Unlocked Digital Gullak.');
      loadGullak(trimmed);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthChecking(false);
    }
  }

  const isChallenge = gullak?.mode === 'challenge365';
  const rowsCount = gullak?.rows || 10;
  const colsCount = gullak?.cols || 7;
  const todayIst = getIstTodayKey();

  useEffect(() => {
    if (gullak?.challengeStartDate) {
      setChallengeStartDraft(gullak.challengeStartDate);
      setConfirmStartChange(false);
    }
  }, [gullak?.challengeStartDate]);

  const matrix = useMemo(() => {
    if (isChallenge) return [];
    const grid = Array.from({ length: rowsCount }, (_, r) =>
      Array.from({ length: colsCount }, (_, c) => ({
        row: r,
        col: c,
        cellKey: '',
        dayNumber: null,
        dateStr: '',
        amount: 0,
        actualAmount: null,
        proofNote: '',
        proofImage: '',
        status: 'pending',
        mismatchDiff: 0,
        verified: false,
        completedAt: null,
      }))
    );

    if (Array.isArray(gullak?.cells)) {
      for (const cell of gullak.cells) {
        if (
          Number.isInteger(cell.row) &&
          cell.row >= 0 &&
          cell.row < rowsCount &&
          Number.isInteger(cell.col) &&
          cell.col >= 0 &&
          cell.col < colsCount
        ) {
          grid[cell.row][cell.col] = {
            row: cell.row,
            col: cell.col,
            cellKey: cell.cellKey || '',
            dayNumber: cell.dayNumber ?? null,
            dateStr: cell.dateStr || '',
            amount: Number(cell.amount) || 0,
            actualAmount:
              cell.actualAmount === null || cell.actualAmount === undefined
                ? null
                : Number(cell.actualAmount),
            proofNote: cell.proofNote || '',
            utr: cell.utr || '',
            cashType: cell.cashType || 'plain',
            serialNumber: cell.serialNumber || '',
            proofId: cell.proofId || null,
            hasProofImage: Boolean(cell.hasProofImage || cell.proofId || cell.proofImage),
            proofImage: cell.proofImage || '',
            proofHash: cell.proofHash || '',
            status: cell.status || (cell.verified ? 'verified' : 'pending'),
            mismatchDiff: Number(cell.mismatchDiff) || 0,
            verified: Boolean(cell.verified),
            completedAt: cell.completedAt || null,
          };
        }
      }
    }
    return grid;
  }, [gullak, isChallenge, rowsCount, colsCount]);

  const challengeData = useMemo(() => {
    if (!isChallenge) {
      return {
        days: [],
        monthBuckets: [],
        todayCell: null,
        targetDayCell: null,
        isLeap: false,
        totalGoal: 0,
        verifiedDays: 0,
        verifiedAmount: 0,
        mismatchDays: 0,
        remainingAmount: 0,
        progressPercent: 0,
        spansMultipleYears: false,
      };
    }

    const rawCells = Array.isArray(gullak?.cells) ? gullak.cells : [];
    const days = rawCells
      .map((cell) => {
        const dayNumber = Number(cell.dayNumber) || cell.row + 1;
        const dateStr = cell.dateStr || '';
        const parsedDate = parseChallengeDate(dateStr);
        return {
          row: cell.row,
          col: cell.col,
          cellKey: cell.cellKey || `D${String(dayNumber).padStart(3, '0')}`,
          dayNumber,
          dateStr,
          monthKey: parsedDate
            ? `${parsedDate.year}-${String(parsedDate.monthIdx + 1).padStart(2, '0')}`
            : 'other',
          monthIdx: parsedDate ? parsedDate.monthIdx : 0,
          year: parsedDate ? parsedDate.year : 0,
          shortDate: formatShortDateLabel(dateStr),
          amount: Number(cell.amount) || dayNumber,
          actualAmount:
            cell.actualAmount === null || cell.actualAmount === undefined
              ? null
              : Number(cell.actualAmount),
          proofNote: cell.proofNote || '',
          utr: cell.utr || '',
          proofId: cell.proofId || null,
          hasProofImage: Boolean(cell.hasProofImage || cell.proofId || cell.proofImage),
          proofImage: cell.proofImage || '',
          proofHash: cell.proofHash || '',
          status: cell.status || (cell.verified ? 'verified' : 'pending'),
          mismatchDiff: Number(cell.mismatchDiff) || 0,
          verified: Boolean(cell.verified),
          completedAt: cell.completedAt || null,
        };
      })
      .sort((a, b) => a.dayNumber - b.dayNumber);

    const yearSet = new Set(days.map((d) => d.year).filter(Boolean));
    const spansMultipleYears = yearSet.size > 1;

    const bucketMap = new Map();
    let totalGoal = 0;
    let verifiedDays = 0;
    let verifiedAmount = 0;
    let mismatchDays = 0;
    let todayCell = null;

    for (const day of days) {
      totalGoal += day.amount;
      if (day.dateStr === todayIst) {
        todayCell = day;
      }
      if (day.status === 'mismatch') {
        mismatchDays += 1;
      }
      if (day.verified && day.status !== 'mismatch') {
        verifiedDays += 1;
        verifiedAmount += day.amount;
      }

      if (!bucketMap.has(day.monthKey)) {
        const shortLabel = SHORT_MONTHS[day.monthIdx] || day.monthKey;
        const fullLabel = FULL_MONTHS[day.monthIdx] || day.monthKey;
        bucketMap.set(day.monthKey, {
          id: day.monthKey,
          label: spansMultipleYears && day.year ? `${shortLabel} '${String(day.year).slice(-2)}` : shortLabel,
          fullLabel: spansMultipleYears && day.year ? `${fullLabel} ${day.year}` : fullLabel,
          totalAmount: 0,
          verifiedAmount: 0,
          totalDays: 0,
          verifiedDays: 0,
          cells: [],
        });
      }
      const bucket = bucketMap.get(day.monthKey);
      bucket.totalAmount += day.amount;
      bucket.totalDays += 1;
      if (day.verified && day.status !== 'mismatch') {
        bucket.verifiedAmount += day.amount;
        bucket.verifiedDays += 1;
      }
      bucket.cells.push(day);
    }

    const monthBuckets = Array.from(bucketMap.values());
    const mismatchCell = days.find((d) => d.status === 'mismatch') || null;
    const todayPending =
      todayCell && !todayCell.verified && todayCell.status !== 'mismatch' ? todayCell : null;
    const earliestOverdue =
      days.find((d) => d.dateStr && d.dateStr <= todayIst && !d.verified) || null;
    const firstPending = days.find((d) => !d.verified) || null;
    const targetDayCell = mismatchCell || todayPending || earliestOverdue || firstPending;

    const remainingAmount = Math.max(0, totalGoal - verifiedAmount);
    const progressPercent =
      totalGoal > 0 ? Math.min(100, Math.round((verifiedAmount / totalGoal) * 100)) : 0;

    return {
      days,
      monthBuckets,
      todayCell,
      targetDayCell,
      isLeap: days.length === 366,
      totalGoal,
      verifiedDays,
      verifiedAmount,
      mismatchDays,
      remainingAmount,
      progressPercent,
      spansMultipleYears,
    };
  }, [gullak, isChallenge, todayIst]);

  useEffect(() => {
    if (
      isChallenge &&
      activeMonth !== 'ALL' &&
      !challengeData.monthBuckets.some((b) => b.id === activeMonth)
    ) {
      setActiveMonth('ALL');
    }
  }, [isChallenge, activeMonth, challengeData.monthBuckets]);

  const stats = useMemo(() => {
    if (isChallenge) {
      return {
        totalCells: challengeData.days.length,
        grandTotal: challengeData.totalGoal,
        filledCells: challengeData.days.length,
        verifiedCells: challengeData.verifiedDays,
        mismatchCells: challengeData.mismatchDays,
        verifiedAmount: challengeData.verifiedAmount,
        remainingAmount: challengeData.remainingAmount,
        progressPercent: challengeData.progressPercent,
        activeDenomList: [],
        rowSums: [],
        rowVerifiedCounts: [],
        colSums: [],
        nextCell: challengeData.targetDayCell,
      };
    }

    const totalCells = rowsCount * colsCount;
    let grandTotal = 0;
    let filledCells = 0;
    let verifiedCells = 0;
    let mismatchCells = 0;
    let verifiedAmount = 0;
    const denomMap = {};
    const rowSums = Array(rowsCount).fill(0);
    const rowVerifiedCounts = Array(rowsCount).fill(0);
    const colSums = Array(colsCount).fill(0);
    let nextCell = null;

    for (let r = 0; r < rowsCount; r += 1) {
      for (let c = 0; c < colsCount; c += 1) {
        const cell = matrix[r][c];
        const amt = Number(cell.amount) || 0;
        grandTotal += amt;
        rowSums[r] += amt;
        colSums[c] += amt;
        if (amt > 0) {
          filledCells += 1;
          denomMap[amt] = (denomMap[amt] || 0) + 1;
        }
        if (cell.status === 'mismatch') {
          mismatchCells += 1;
        }
        if (cell.verified && cell.status !== 'mismatch') {
          verifiedCells += 1;
          verifiedAmount += amt;
          rowVerifiedCounts[r] += 1;
        } else if (!nextCell && (cell.status === 'mismatch' || amt > 0)) {
          nextCell = cell;
        }
      }
    }

    const activeDenomList = Object.keys(denomMap)
      .map(Number)
      .sort((a, b) => b - a)
      .map((denom) => ({ denom, count: denomMap[denom] }));

    const remainingAmount = Math.max(0, grandTotal - verifiedAmount);
    const progressPercent =
      grandTotal > 0 ? Math.min(100, Math.round((verifiedAmount / grandTotal) * 100)) : 0;

    return {
      totalCells,
      grandTotal,
      filledCells,
      verifiedCells,
      mismatchCells,
      verifiedAmount,
      remainingAmount,
      progressPercent,
      activeDenomList,
      rowSums,
      rowVerifiedCounts,
      colSums,
      nextCell,
    };
  }, [isChallenge, challengeData, matrix, rowsCount, colsCount]);

  useEffect(() => {
    if (!isChallenge && activeRow >= rowsCount) {
      setActiveRow(Math.max(0, rowsCount - 1));
    }
  }, [isChallenge, activeRow, rowsCount]);

  const fetchProofImage = useCallback(
    async (idOrKey) => {
      if (!idOrKey) return '';
      if (proofCache[idOrKey]) return proofCache[idOrKey];
      setLoadingProofKey(idOrKey);
      try {
        const data = await api.getGullakProof(adminKeyRef.current, idOrKey);
        const img = data?.proof?.imageData || '';
        if (img) {
          setProofCache((prev) => ({ ...prev, [idOrKey]: img }));
        }
        return img;
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setError(err.message);
        }
        return '';
      } finally {
        setLoadingProofKey((prev) => (prev === idOrKey ? '' : prev));
      }
    },
    [proofCache, handleUnauthorized]
  );

  const openProofModal = useCallback(
    async (cell) => {
      scanIdRef.current += 1;
      setProofCell(cell);
      setActualAmountInput(
        cell.actualAmount !== null && cell.actualAmount !== undefined
          ? String(cell.actualAmount)
          : String(cell.amount ?? 0)
      );
      const isCashCell = Boolean(cell.cashType && cell.cashType !== 'plain');
      const existingUtr = !isCashCell ? stripToUtrDigits(cell.utr || cell.proofNote || '') : '';
      setProofNoteInput(isCashCell ? cell.proofNote || '' : existingUtr || cell.proofNote || '');
      const displayKey = getCellDisplayKey(cell, gullak?.mode);
      const cacheKey = cell.proofId || (cell.hasProofImage ? displayKey : '');
      const initialImg = cell.proofImage || (cacheKey ? proofCache[cacheKey] || '' : '');
      setProofImageInput(initialImg);
      setProofHashInput(cell.proofHash || '');
      setProofImageError('');
      setOcrScanning(false);
      setOcrValid(true);
      setOcrExtractedText('');
      setNeedsAmountConfirm(false);
      setAmountConfirmed(false);
      setPaidInCash(false);
      setCashType(cell.cashType && cell.cashType !== 'plain' ? cell.cashType : 'note');
      setSerialNumberInput(cell.serialNumber || '');
      setNoteDenomHint('');

      if (!initialImg && cacheKey) {
        const fetched = await fetchProofImage(cacheKey);
        if (fetched) {
          setProofImageInput(fetched);
        }
      }
    },
    [gullak?.mode, proofCache, fetchProofImage]
  );

  async function handleProofImageChange(e) {
    const file = e.target.files?.[0];
    if (!file || !proofCell) return;

    const scanId = ++scanIdRef.current;
    setProofImageError('');
    setOcrExtractedText('');
    setNeedsAmountConfirm(false);
    setAmountConfirmed(false);
    setNoteDenomHint('');
    setOcrScanning(true);
    setOcrValid(false);
    try {
      const hash = await computeFileSha256(file);
      if (scanId !== scanIdRef.current) return;

      const cellsList = Array.isArray(gullak?.cells) ? gullak.cells : [];
      const dupCell = cellsList.find(
        (c) =>
          (c.row !== proofCell.row || c.col !== proofCell.col) &&
          c.proofHash &&
          c.proofHash === hash
      );

      if (dupCell) {
        setProofImageInput('');
        setProofHashInput('');
        setProofImageError(
          `Duplicate photo/screenshot already used on ${getCellDisplayKey(dupCell, gullak?.mode)}.`
        );
        setOcrValid(false);
        return;
      }

      if (paidInCash && cashType === 'coin') {
        const compressedDataUrl = await compressImageToDataUrl(file);
        if (scanId !== scanIdRef.current) return;
        setProofImageInput(compressedDataUrl);
        setProofHashInput(hash);
        setOcrValid(true);
        return;
      }

      if (paidInCash && cashType === 'note') {
        const [compressedDataUrl, noteResult] = await Promise.all([
          compressImageToDataUrl(file),
          scanNotePhotoOcr(file, proofCell.amount, actualAmountInput),
        ]);
        if (scanId !== scanIdRef.current) return;

        setProofImageInput(compressedDataUrl);
        setProofHashInput(hash);
        setOcrExtractedText(noteResult.extractedText || '');
        if (noteResult.extractedSerial) {
          setSerialNumberInput(noteResult.extractedSerial);
        }
        if (!noteResult.denominationMatched) {
          setNoteDenomHint(
            `Denomination ₹${proofCell.amount} not clearly read — verify serial number manually.`
          );
        }
        setOcrValid(true);
        return;
      }

      const [compressedDataUrl, ocrResult] = await Promise.all([
        compressImageToDataUrl(file),
        validateProofImageOcr(file, proofCell.amount, actualAmountInput),
      ]);
      if (scanId !== scanIdRef.current) return;

      setProofImageInput(compressedDataUrl);
      setProofHashInput(hash);
      setOcrExtractedText(ocrResult.extractedText || '');
      // Store only the raw 12-digit UTR (no "UTR " prefix)
      setProofNoteInput(ocrResult.extractedUtr || '');
      setOcrValid(ocrResult.valid);
      setNeedsAmountConfirm(Boolean(ocrResult.needsManualAmountConfirm));
      setAmountConfirmed(false);
      if (!ocrResult.valid) {
        setProofImageError(ocrResult.error);
      }
    } catch (err) {
      if (scanId !== scanIdRef.current) return;
      setProofImageInput('');
      setProofHashInput('');
      setOcrValid(false);
      setNeedsAmountConfirm(false);
      setAmountConfirmed(false);
      setProofImageError(err.message || 'Failed to scan image.');
    } finally {
      if (scanId === scanIdRef.current) {
        setOcrScanning(false);
      }
    }
  }

  async function handleSubmitProof(e) {
    e.preventDefault();
    if (!proofCell || ocrScanning) return;

    const actualNum = Number(actualAmountInput);
    if (actualAmountInput === '' || !Number.isFinite(actualNum) || actualNum < 0) return;

    const trimmedNote = proofNoteInput.trim();
    const cleanUtr = paidInCash ? '' : stripToUtrDigits(trimmedNote);
    const normalizedSerial = normalizeSerial(serialNumberInput);

    if (paidInCash) {
      if (cashType === 'note') {
        if (!proofImageInput || !STRICT_NOTE_SERIAL_REGEX.test(normalizedSerial)) return;
      } else if (cashType === 'coin') {
        if (!proofImageInput || !isDescriptiveCashNote(trimmedNote)) return;
      } else if (!isDescriptiveCashNote(trimmedNote)) {
        return;
      }
    } else if (
      !proofImageInput ||
      !isValidUtrDigits(cleanUtr) ||
      !(ocrValid || (needsAmountConfirm && amountConfirmed))
    ) {
      return;
    }

    const cellKey = getCellDisplayKey(proofCell, gullak?.mode);
    const useImage = !paidInCash || cashType === 'note' || cashType === 'coin';
    setSaving(true);
    setError('');
    try {
      const data = await api.verifyGullak(adminKeyRef.current, {
        cellKey,
        row: proofCell.row,
        col: proofCell.col,
        verified: true,
        paidInCash,
        cashType: paidInCash ? cashType : 'plain',
        serialNumber: paidInCash && cashType === 'note' ? normalizedSerial : '',
        actualAmount: Math.round(actualNum),
        proofNote: paidInCash ? trimmedNote : cleanUtr,
        proofImage: useImage ? proofImageInput : '',
        proofHash: useImage ? proofHashInput : '',
      });
      if (data?.state) setGullak(data.state);

      const savedCell = data?.cell;
      if (savedCell?.status === 'mismatch') {
        flashNotice(
          `Mismatch flagged on ${cellKey} (${formatMismatchBadge(savedCell.mismatchDiff)}).`
        );
      } else {
        flashNotice(`Verified ${cellKey} (${formatInr(proofCell.amount)}).`);
      }
      setProofCell(null);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleResetCellToPending() {
    if (!proofCell) return;
    const cellKey = getCellDisplayKey(proofCell, gullak?.mode);
    setSaving(true);
    setError('');
    try {
      const data = await api.updateGullakCell(adminKeyRef.current, {
        cellKey,
        row: proofCell.row,
        col: proofCell.col,
        verified: false,
      });
      if (data?.state) setGullak(data.state);
      flashNotice(`Reset ${cellKey} to pending.`);
      setProofCell(null);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const handleSaveAmount = useCallback(
    async (row, col, nextAmount) => {
      setEditingCell(null);
      setSaving(true);
      setError('');
      setGullak((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          cells: prev.cells.map((c) =>
            c.row === row && c.col === col ? { ...c, amount: nextAmount } : c
          ),
        };
      });

      try {
        const data = await api.updateGullakCell(adminKeyRef.current, {
          row,
          col,
          amount: nextAmount,
        });
        if (data?.state) setGullak(data.state);
        flashNotice(`R${row + 1}:C${col + 1} updated to ${formatInr(nextAmount)}.`);
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setError(err.message);
          loadGullak();
        }
      } finally {
        setSaving(false);
      }
    },
    [handleUnauthorized, loadGullak]
  );

  async function handleCheckAll() {
    const allVerified = stats.verifiedCells === stats.totalCells && stats.totalCells > 0;
    setSaving(true);
    setError('');
    try {
      const data = await api.checkAllGullak(adminKeyRef.current, !allVerified);
      if (data?.state) setGullak(data.state);
      flashNotice(
        !allVerified
          ? isChallenge
            ? 'All days verified.'
            : 'All cells verified.'
          : isChallenge
          ? 'All days unverified.'
          : 'All cells unverified.'
      );
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPreset() {
    setConfirmAction('');
    setSaving(true);
    setError('');
    try {
      const data = await api.resetGullak(adminKeyRef.current);
      if (data?.state) setGullak(data.state);
      setActiveMonth('ALL');
      flashNotice('Reset to default 10×7 ₹20,000 preset.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleClearAll() {
    setConfirmAction('');
    setSaving(true);
    setError('');
    try {
      const data = await api.clearGullak(adminKeyRef.current);
      if (data?.state) setGullak(data.state);
      flashNotice(
        isChallenge
          ? 'Cleared all verifications and proofs (amounts kept).'
          : 'Cleared all amounts and checks.'
      );
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleNag(payload) {
    setSaving(true);
    setError('');
    try {
      const data = await api.toggleGullakNag(adminKeyRef.current, payload);
      if (data?.state) {
        setGullak(data.state);
        if (payload.pauseToday !== undefined) {
          flashNotice(
            data.state.pausedToday
              ? "Paused today's Discord ping until tomorrow."
              : "Resumed today's Discord ping."
          );
        } else {
          flashNotice(
            data.state.nagEnabled ? 'Discord Nag Mode ON.' : 'Discord Nag Mode OFF.'
          );
        }
      }
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function openConfigModal(preferredMode) {
    const nextMode =
      preferredMode === 'challenge365' || preferredMode === 'matrix'
        ? preferredMode
        : gullak?.mode === 'challenge365'
        ? 'challenge365'
        : 'matrix';
    setConfigMode(nextMode);
    setConfigStartDate(gullak?.challengeStartDate || DEFAULT_CHALLENGE_START);
    setConfigTarget(String(gullak?.mode === 'matrix' ? gullak?.targetAmount || stats.grandTotal || 20000 : 20000));
    const currentDenoms =
      Array.isArray(gullak?.allowedDenominations) && gullak.allowedDenominations.length > 0
        ? gullak.allowedDenominations
        : [500, 400, 300, 200, 100];
    setConfigDenoms([...currentDenoms].sort((a, b) => b - a));
    setCustomNoteInput('');
    setConfirmRebuild(false);
    setConfigOpen(true);
  }

  function handleToggleDenom(note) {
    setConfigDenoms((prev) => {
      if (prev.includes(note)) {
        if (prev.length <= 1) return prev; // keep at least 1
        return prev.filter((d) => d !== note);
      }
      return [...prev, note].sort((a, b) => b - a);
    });
  }

  function handleAddCustomNote() {
    const val = Math.round(Number(customNoteInput));
    if (!Number.isFinite(val) || val <= 0) return;
    setConfigDenoms((prev) => (prev.includes(val) ? prev : [...prev, val].sort((a, b) => b - a)));
    setCustomNoteInput('');
  }

  async function handleApplyConfigure(e) {
    e.preventDefault();
    const hasProgress = stats.verifiedCells > 0 || stats.mismatchCells > 0;

    if (configMode === 'challenge365') {
      if (!parseChallengeDate(configStartDate)) {
        setError('Please pick a valid challenge start date.');
        return;
      }
      if (hasProgress && !confirmRebuild) {
        setConfirmRebuild(true);
        return;
      }

      const startYear = Number(configStartDate.slice(0, 4));
      const leap = isLeapYearClient(startYear);

      setSaving(true);
      setError('');
      try {
        const data = await api.configureGullak(adminKeyRef.current, {
          mode: 'challenge365',
          startDate: configStartDate,
          isLeapYear: leap,
        });
        if (data?.state) setGullak(data.state);
        setActiveMonth('ALL');
        setConfigOpen(false);
        setConfirmRebuild(false);
        flashNotice(
          `Started ${leap ? 366 : 365}-Day Challenge from ${formatLongDateLabel(configStartDate)}.`
        );
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setSaving(false);
      }
      return;
    }

    const targetNum = Math.round(Number(configTarget));
    if (!Number.isFinite(targetNum) || targetNum <= 0 || configDenoms.length === 0) return;

    if (hasProgress && !confirmRebuild) {
      setConfirmRebuild(true);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const data = await api.configureGullak(adminKeyRef.current, {
        mode: 'matrix',
        targetAmount: targetNum,
        allowedDenominations: configDenoms,
      });
      if (data?.state) setGullak(data.state);
      setConfigOpen(false);
      setConfirmRebuild(false);
      setActiveRow(0);
      setActiveMonth('ALL');
      flashNotice(`Rebuilt Gullak for ${formatInr(targetNum)}.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyInlineStartDate() {
    if (!parseChallengeDate(challengeStartDraft)) {
      setError('Please select a valid start date.');
      return;
    }
    if (challengeStartDraft === gullak?.challengeStartDate) return;

    const hasProgress = stats.verifiedCells > 0 || stats.mismatchCells > 0;
    if (hasProgress && !confirmStartChange) {
      setConfirmStartChange(true);
      return;
    }

    const startYear = Number(challengeStartDraft.slice(0, 4));
    const leap = isLeapYearClient(startYear);

    setSaving(true);
    setError('');
    try {
      const data = await api.configureGullak(adminKeyRef.current, {
        mode: 'challenge365',
        startDate: challengeStartDraft,
        isLeapYear: leap,
      });
      if (data?.state) setGullak(data.state);
      setActiveMonth('ALL');
      setConfirmStartChange(false);
      flashNotice(
        `Updated challenge start date to ${formatLongDateLabel(challengeStartDraft)} (${leap ? 366 : 365} days).`
      );
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleExportCsv() {
    let lines = [];
    let filename = 'eitherhub-gullak-10x7.csv';

    if (isChallenge) {
      filename = `eitherhub-gullak-365-${gullak?.challengeStartDate || 'challenge'}.csv`;
      lines = ['CellKey,Day,Date,Amount,Status,ActualAmount,MismatchDiff,ProofNote,CompletedAt'];
      for (const day of challengeData.days) {
        const safeNote = `"${String(day.proofNote || '').replace(/"/g, '""')}"`;
        const completed = day.completedAt ? new Date(day.completedAt).toISOString() : '';
        lines.push(
          [
            day.cellKey,
            day.dayNumber,
            day.dateStr,
            day.amount,
            day.status,
            day.actualAmount ?? '',
            day.mismatchDiff || 0,
            safeNote,
            completed,
          ].join(',')
        );
      }
    } else {
      const headers = [
        'Row',
        ...Array.from({ length: colsCount }, (_, c) => `C${c + 1}`),
        'RowSum',
        'Verified',
      ];
      lines = [headers.join(',')];

      for (let r = 0; r < rowsCount; r += 1) {
        const cells = matrix[r].map((cell) => {
          if (cell.status === 'mismatch') {
            return `${cell.amount} (MISMATCH ${formatMismatchBadge(cell.mismatchDiff)})`;
          }
          return `${cell.amount}${cell.verified ? ' (✓)' : ''}`;
        });
        lines.push(
          [
            `R${r + 1}`,
            ...cells,
            stats.rowSums[r],
            `${stats.rowVerifiedCounts[r]}/${colsCount}`,
          ].join(',')
        );
      }
      lines.push(
        [
          'ColSum',
          ...stats.colSums,
          stats.grandTotal,
          `${stats.verifiedCells}/${stats.totalCells}`,
        ].join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    flashNotice('Exported gullak CSV.');
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="surface-panel p-6 sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-elevated">
              <ShieldCheck className="text-accent" size={20} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-ink">Digital Gullak Unlock</h1>
              <p className="text-xs text-ink-muted">
                Protected by ADMIN_KEY. Enter your key to access.
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-sm text-danger-light">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="gullak-admin-key-input"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-muted"
              >
                Admin Key
              </label>
              <div className="relative">
                <KeyRound
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="gullak-admin-key-input"
                  type="password"
                  autoComplete="current-password"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Enter ADMIN_KEY"
                  className="field-input pl-10"
                  disabled={authChecking}
                />
              </div>
            </div>

            <button type="submit" disabled={authChecking} className="btn-primary w-full">
              {authChecking ? 'Verifying…' : 'Unlock Gullak'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const duplicateNoteError = (() => {
    if (!proofCell || paidInCash) return '';
    const trimmed = proofNoteInput.trim().toLowerCase();
    if (!trimmed) return '';
    const utrMatch = /\b(\d{12})\b/.exec(proofNoteInput);
    const inputUtr = utrMatch ? utrMatch[1] : '';
    const cellsList = Array.isArray(gullak?.cells) ? gullak.cells : [];
    const dup = cellsList.find(
      (c) =>
        (c.row !== proofCell.row || c.col !== proofCell.col) &&
        ((inputUtr &&
          ((c.utr && c.utr === inputUtr) || (c.proofNote && c.proofNote.includes(inputUtr)))) ||
          (c.proofNote && c.proofNote.trim().toLowerCase() === trimmed))
    );
    return dup
      ? `Duplicate UTR / proof note already used on ${getCellDisplayKey(dup, gullak?.mode)}.`
      : '';
  })();

  const serialNumberError = (() => {
    if (!proofCell || !paidInCash || cashType !== 'note') return '';
    const norm = normalizeSerial(serialNumberInput);
    if (!norm) return '';
    if (!STRICT_NOTE_SERIAL_REGEX.test(norm)) {
      return 'Expected format: 9WL163800 (1 digit + 2 letters + 6 digits).';
    }
    const cellsList = Array.isArray(gullak?.cells) ? gullak.cells : [];
    const dup = cellsList.find(
      (c) =>
        (c.row !== proofCell.row || c.col !== proofCell.col) &&
        c.serialNumber &&
        c.serialNumber.toUpperCase() === norm
    );
    return dup
      ? `This currency note serial number was already used on R${dup.row + 1}:C${dup.col + 1}.`
      : '';
  })();

  const proofNoteError = (() => {
    const trimmed = proofNoteInput.trim();
    if (paidInCash) {
      if (cashType === 'note') return '';
      if (!trimmed) {
        return cashType === 'coin'
          ? 'Enter a descriptive note (e.g. "Day 1 coin in gullak").'
          : 'Enter a descriptive cash note (at least 5 characters, e.g. "Cash note in box").';
      }
      if (!isDescriptiveCashNote(trimmed)) {
        return 'Cash note must be descriptive (at least 5 characters with letters).';
      }
      return '';
    }
    return '';
  })();

  const proofCanSubmit =
    !ocrScanning &&
    !duplicateNoteError &&
    !proofNoteError &&
    !serialNumberError &&
    actualAmountInput !== '' &&
    Number.isFinite(Number(actualAmountInput)) &&
    Number(actualAmountInput) >= 0 &&
    (paidInCash
      ? cashType === 'note'
        ? Boolean(proofImageInput) && STRICT_NOTE_SERIAL_REGEX.test(normalizeSerial(serialNumberInput))
        : cashType === 'coin'
        ? Boolean(proofImageInput) && isDescriptiveCashNote(proofNoteInput.trim())
        : isDescriptiveCashNote(proofNoteInput.trim())
      : Boolean(proofImageInput) && ocrValid && STRICT_UTR_REGEX.test(proofNoteInput.trim()));

  const proofDiff =
    proofCell && actualAmountInput !== '' && Number.isFinite(Number(actualAmountInput))
      ? Math.round(Number(actualAmountInput)) - (Number(proofCell.amount) || 0)
      : 0;

  return (
    <div className="space-y-5">
      {/* Header + Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Digital Gullak
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {isChallenge
              ? `${challengeData.isLeap ? '366' : '365'}-Day Savings Challenge (₹1 → ₹${challengeData.isLeap ? '366' : '365'}) starting ${formatLongDateLabel(gullak?.challengeStartDate)}.`
              : '10×7 cash matrix with payment proof verification and mismatch alerts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Toggle: Denomination Grid vs 365-Day Challenge */}
          <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
            <button
              type="button"
              id="gullak-mode-matrix-btn"
              onClick={() => {
                if (isChallenge) openConfigModal('matrix');
              }}
              disabled={!gullak}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                !isChallenge
                  ? 'bg-accent text-canvas'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Grid3X3 size={13} />
              <span>Denomination Grid</span>
            </button>
            <button
              type="button"
              id="gullak-mode-challenge-btn"
              onClick={() => {
                if (!isChallenge) openConfigModal('challenge365');
              }}
              disabled={!gullak}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                isChallenge
                  ? 'bg-accent text-canvas'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Calendar size={13} />
              <span>365-Day Challenge (₹1→₹365)</span>
            </button>
          </div>

          {!isChallenge && (
            <>
              {/* View Toggle */}
              <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-accent text-canvas'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Grid3X3 size={13} />
                  <span>Table Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('row')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === 'row'
                      ? 'bg-accent text-canvas'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Rows3 size={13} />
                  <span>Row Focus</span>
                </button>
              </div>

              {/* Verify Mode Toggle */}
              <button
                type="button"
                onClick={() => {
                  setVerifyMode((prev) => !prev);
                  setEditingCell(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  verifyMode
                    ? 'border-success/40 bg-success/10 text-success-light'
                    : 'border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                <Check size={14} />
                <span>{verifyMode ? 'Verify: ON' : 'Verify: OFF (Edit)'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => handleToggleNag({ nagEnabled: !(gullak?.nagEnabled !== false) })}
            disabled={saving || !gullak}
            title="Toggle Discord Nag Mode"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
              gullak?.nagEnabled !== false
                ? 'border-accent/50 bg-elevated text-ink'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {gullak?.nagEnabled !== false ? <Bell size={14} /> : <BellOff size={14} />}
            <span>{gullak?.nagEnabled !== false ? 'Nag: ON' : 'Nag: OFF'}</span>
          </button>

          {gullak?.nagEnabled !== false && (
            <button
              type="button"
              onClick={() => handleToggleNag({ pauseToday: !gullak?.pausedToday })}
              disabled={saving || !gullak}
              title="Stop Discord pings for the rest of today (resumes tomorrow)"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
                gullak?.pausedToday
                  ? 'border-success/40 bg-success/10 text-success-light'
                  : 'border-line bg-surface text-ink hover:bg-elevated'
              }`}
            >
              {gullak?.pausedToday ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
              <span>{gullak?.pausedToday ? 'Paused Today' : "Pause Today's Ping"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openConfigModal()}
            disabled={!gullak}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <SlidersHorizontal size={14} />
            <span>Configure</span>
          </button>

          <button
            type="button"
            onClick={() => setLogsOpen(true)}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <History size={14} />
            <span>Logs ({gullak?.logs?.length || 0})</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!gullak}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <Download size={14} />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => loadGullak()}
            disabled={loading || saving}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <RefreshCw size={14} />
            <span>{loading ? 'Syncing…' : 'Sync'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleLogout('')}
            className="btn-secondary px-3 py-2 text-xs text-ink-muted"
          >
            <LogOut size={14} />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-2.5 text-sm text-success-light">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger-light">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <section className="surface-panel space-y-4 p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="surface-subtle px-4 py-3">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {isChallenge ? 'Total Goal' : 'Grand Total'}
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-ink">
              {formatInr(stats.grandTotal)}
            </span>
          </div>

          <div className="surface-subtle px-4 py-3">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {isChallenge ? 'Days Done' : 'Filled Cells'}
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-ink">
              {isChallenge
                ? `${stats.verifiedCells} / ${stats.totalCells}`
                : `${stats.filledCells} / ${stats.totalCells}`}
            </span>
          </div>

          <div className="surface-subtle px-4 py-3">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {isChallenge ? 'Verified Saved' : 'Verified Cells'}
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-success-light">
              {isChallenge
                ? formatInr(stats.verifiedAmount)
                : `${stats.verifiedCells} / ${stats.totalCells}`}
            </span>
          </div>

          <div className="surface-subtle px-4 py-3">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Remaining
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-ink">
              {formatInr(stats.remainingAmount)}
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs text-ink-muted">
            <span>
              Verified Progress:{' '}
              <strong className="tabular-nums-mono text-ink">
                {formatInr(stats.verifiedAmount)}
              </strong>
              {stats.mismatchCells > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-danger-light">
                  <AlertTriangle size={12} />
                  <span>{stats.mismatchCells} mismatch</span>
                </span>
              )}
            </span>
            <span className="tabular-nums-mono font-semibold text-ink">
              {stats.progressPercent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full border border-line bg-canvas">
            <div
              className="h-full bg-success transition-all duration-150"
              style={{ width: `${stats.progressPercent}%` }}
            />
          </div>
        </div>

        {/* 4 Checkpoint Milestones */}
        {(() => {
          const milestones = isChallenge
            ? [
                { amount: 15000, label: '₹15K' },
                { amount: 30000, label: '₹30K' },
                { amount: 45000, label: '₹45K' },
                {
                  amount: stats.grandTotal || 66795,
                  label: stats.grandTotal === 67161 ? '₹67.2K' : '₹66.8K',
                },
              ]
            : [0.25, 0.5, 0.75, 1].map((pct) => {
                const baseTarget = gullak?.targetAmount || stats.grandTotal || 20000;
                const amount = Math.round(baseTarget * pct);
                return { amount, label: formatCompactMilestone(amount) };
              });
          const nextMilestone = milestones.find((m) => stats.verifiedAmount < m.amount) || null;
          const toNext = nextMilestone ? Math.max(0, nextMilestone.amount - stats.verifiedAmount) : 0;
          return (
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-0.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Checkpoints:
                </span>
                {milestones.map((milestone, idx) => {
                  const unlocked = stats.verifiedAmount >= milestone.amount;
                  return (
                    <span
                      key={`${milestone.amount}-${idx}`}
                      className={`tabular-nums-mono inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        unlocked
                          ? 'border-success/45 bg-success/10 text-success-light'
                          : 'border-line bg-canvas text-ink-muted'
                      }`}
                    >
                      {unlocked && <Check size={12} />}
                      <span>{milestone.label}</span>
                      {unlocked && (
                        <span className="font-sans text-[10px] font-medium uppercase tracking-wide">
                          Unlocked
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>

              <span className="tabular-nums-mono text-xs text-ink-muted">
                {nextMilestone
                  ? `${formatInr(toNext)} to ${nextMilestone.label}`
                  : 'All checkpoints unlocked'}
              </span>
            </div>
          );
        })()}

        {/* Challenge Start Date Picker & Today's Day Highlight */}
        {isChallenge && (
          <div className="surface-subtle flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <label
                htmlFor="challenge-start-date"
                className="font-semibold uppercase tracking-wider text-ink-muted"
              >
                Start Date:
              </label>
              <input
                id="challenge-start-date"
                type="date"
                value={challengeStartDraft}
                onChange={(e) => {
                  setChallengeStartDraft(e.target.value);
                  setConfirmStartChange(false);
                }}
                className="field-input tabular-nums-mono h-[34px] w-auto py-1 text-xs"
              />
              {challengeStartDraft && challengeStartDraft !== gullak?.challengeStartDate && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleApplyInlineStartDate}
                    disabled={saving}
                    className={confirmStartChange ? 'btn-danger px-2.5 py-1.5 text-xs' : 'btn-primary px-2.5 py-1.5 text-xs'}
                  >
                    {confirmStartChange ? 'Confirm Reset & Apply' : 'Apply Date'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChallengeStartDraft(gullak?.challengeStartDate || DEFAULT_CHALLENGE_START);
                      setConfirmStartChange(false);
                    }}
                    className="btn-secondary px-2 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <span className="tabular-nums-mono rounded border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-muted">
                {challengeData.isLeap ? '366 days (Leap Year)' : '365 days'}
              </span>
            </div>

            {stats.nextCell && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold uppercase tracking-wider text-ink-muted">
                  {stats.nextCell.status === 'mismatch'
                    ? 'Resolve:'
                    : challengeData.todayCell && stats.nextCell.dateStr === todayIst
                    ? "Today's Day:"
                    : 'Next Day:'}
                </span>
                <span className="tabular-nums-mono rounded border border-accent/60 bg-elevated px-2 py-0.5 font-bold text-ink">
                  Day {stats.nextCell.dayNumber} · ₹{stats.nextCell.amount}
                </span>
                {stats.nextCell.shortDate && (
                  <span className="text-ink-muted">({stats.nextCell.shortDate})</span>
                )}
                <button
                  type="button"
                  onClick={() => openProofModal(stats.nextCell)}
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  <Check size={13} />
                  <span>Mark Done</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Today's Next Cell + Mark Done (Matrix Mode) */}
        {!isChallenge && stats.nextCell && (
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wider text-ink-muted">
                {stats.nextCell.status === 'mismatch' ? 'Resolve Mismatch:' : "Today's Next Cell:"}
              </span>
              <span className="tabular-nums-mono rounded border border-line bg-surface px-2 py-0.5 font-bold text-ink">
                R{stats.nextCell.row + 1}:C{stats.nextCell.col + 1}
              </span>
              <span className="tabular-nums-mono font-bold text-ink">
                {formatInr(stats.nextCell.amount)}
              </span>
              {stats.nextCell.status === 'mismatch' && (
                <span className="tabular-nums-mono rounded border border-danger/40 bg-danger/10 px-2 py-0.5 font-semibold text-danger-light">
                  {formatMismatchBadge(stats.nextCell.mismatchDiff)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => openProofModal(stats.nextCell)}
              className="btn-primary px-3.5 py-1.5 text-xs"
            >
              <Check size={14} />
              <span>Mark Done</span>
            </button>
          </div>
        )}

        {/* Value Breakdown Pills + Bulk Actions */}
        <div className="flex flex-col gap-3 border-t border-line pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          {!isChallenge ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Breakdown:
              </span>
              {stats.activeDenomList.length > 0 ? (
                stats.activeDenomList.map(({ denom, count }) => (
                  <span
                    key={denom}
                    className="tabular-nums-mono rounded-md border border-line bg-canvas px-2.5 py-1 text-xs text-ink"
                  >
                    ₹{denom} <span className="text-ink-muted">× {count}</span>
                  </span>
                ))
              ) : (
                <span className="text-xs text-ink-muted">No active notes</span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>
                Rule:{' '}
                <strong className="tabular-nums-mono text-ink">
                  Day 1 = ₹1, Day 2 = ₹2, … Day {challengeData.isLeap ? '366 = ₹366' : '365 = ₹365'}
                </strong>
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCheckAll}
              disabled={saving || !gullak}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <CheckCheck size={14} />
              <span>
                {stats.verifiedCells === stats.totalCells && stats.totalCells > 0
                  ? 'Uncheck All'
                  : 'Check All'}
              </span>
            </button>

            {!isChallenge && (
              confirmAction === 'reset' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleResetPreset}
                    disabled={saving}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction('')}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('reset')}
                  disabled={saving || !gullak}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <RotateCcw size={13} />
                  <span>Reset Preset</span>
                </button>
              )
            )}

            {confirmAction === 'clear' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={saving}
                  className="btn-danger px-3 py-1.5 text-xs"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction('')}
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('clear')}
                disabled={saving || !gullak}
                className="btn-danger px-3 py-1.5 text-xs"
              >
                <Eraser size={13} />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Tracker Area: 365-Day Challenge vs Matrix */}
      {isChallenge ? (
        <section className="surface-panel space-y-4 p-5" aria-label="365-Day Savings Challenge grid">
          {/* Month Filter Bar with Monthly Subtotals */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveMonth('ALL')}
              className={`tabular-nums-mono inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                activeMonth === 'ALL'
                  ? 'border-accent bg-accent text-canvas'
                  : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
              }`}
            >
              <span>All</span>
              <span className={activeMonth === 'ALL' ? 'text-canvas/80' : 'text-ink-muted'}>
                {formatInr(challengeData.totalGoal)}
              </span>
            </button>

            {challengeData.monthBuckets.map((bucket) => {
              const active = activeMonth === bucket.id;
              const monthDone =
                bucket.totalDays > 0 && bucket.verifiedDays === bucket.totalDays;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  onClick={() => setActiveMonth(bucket.id)}
                  className={`tabular-nums-mono inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-accent bg-accent text-canvas'
                      : monthDone
                      ? 'border-success/40 bg-success/10 text-success-light'
                      : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
                  }`}
                >
                  <span>{bucket.label}</span>
                  <span className={active ? 'text-canvas/80' : 'text-ink-muted'}>
                    {formatInr(bucket.totalAmount)}
                  </span>
                </button>
              );
            })}
          </div>

          {(() => {
            const activeBucket =
              activeMonth === 'ALL'
                ? null
                : challengeData.monthBuckets.find((b) => b.id === activeMonth) || null;
            const visibleDays = activeBucket ? activeBucket.cells : challengeData.days;
            const visibleVerified = activeBucket
              ? activeBucket.verifiedDays
              : challengeData.verifiedDays;
            const visibleSaved = activeBucket
              ? activeBucket.verifiedAmount
              : challengeData.verifiedAmount;
            const visibleTotal = activeBucket
              ? activeBucket.totalAmount
              : challengeData.totalGoal;

            return (
              <>
                <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-ink">
                    {activeBucket ? activeBucket.fullLabel : `All ${challengeData.days.length} Days`}
                    <span className="ml-2 font-normal text-ink-muted">
                      · Tap any day tile to verify proof or log cash
                    </span>
                  </span>
                  <span className="tabular-nums-mono font-semibold text-ink">
                    {visibleVerified}/{visibleDays.length} done ·{' '}
                    <span className="text-success-light">{formatInr(visibleSaved)}</span> /{' '}
                    {formatInr(visibleTotal)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7 lg:grid-cols-10">
                  {visibleDays.map((day) => (
                    <ChallengeDayTile
                      key={day.cellKey}
                      cell={day}
                      isToday={day.dateStr === todayIst}
                      onOpenProof={openProofModal}
                    />
                  ))}
                </div>
              </>
            );
          })()}
        </section>
      ) : viewMode === 'grid' ? (
        <section className="surface-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              10×7 Matrix {verifyMode ? '· Tap cell to verify with proof' : '· Tap cell to edit amount'}
            </span>
            {saving && <span className="text-xs text-ink-muted">Saving…</span>}
          </div>

          <div className="overflow-x-auto p-3 sm:p-4">
            <table className="w-full min-w-[760px] border-separate border-spacing-1.5 text-left">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="w-12 px-2 py-1.5">Row</th>
                  {Array.from({ length: colsCount }, (_, c) => (
                    <th key={c} className="px-2 py-1.5 text-center">
                      C{c + 1}
                    </th>
                  ))}
                  <th className="w-24 px-2 py-1.5 text-right">Row Sum</th>
                  <th className="w-20 px-2 py-1.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {matrix.map((rowCells, r) => {
                  const verifiedInRow = stats.rowVerifiedCounts[r];
                  const isRowDone = verifiedInRow === colsCount && stats.rowSums[r] > 0;
                  return (
                    <tr key={r}>
                      <td className="tabular-nums-mono px-2 text-xs font-semibold text-ink-muted">
                        R{r + 1}
                      </td>
                      {rowCells.map((cell) => (
                        <td key={`${cell.row}-${cell.col}`}>
                          <MatrixCell
                            cell={cell}
                            verifyMode={verifyMode}
                            isEditing={
                              editingCell?.row === cell.row && editingCell?.col === cell.col
                            }
                            onOpenProof={openProofModal}
                            onStartEdit={(row, col) => setEditingCell({ row, col })}
                            onSaveAmount={handleSaveAmount}
                            onCancelEdit={() => setEditingCell(null)}
                          />
                        </td>
                      ))}
                      <td className="tabular-nums-mono px-2 text-right text-sm font-bold text-ink">
                        {formatInr(stats.rowSums[r])}
                      </td>
                      <td className="px-2 text-center">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            isRowDone
                              ? 'border-success/35 bg-success/10 text-success-light'
                              : 'border-line bg-canvas text-ink-muted'
                          }`}
                        >
                          {isRowDone ? 'Done' : `${verifiedInRow}/${colsCount}`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line text-xs">
                  <td className="px-2 pt-3 font-semibold uppercase tracking-wider text-ink-muted">
                    Sum
                  </td>
                  {stats.colSums.map((colSum, c) => (
                    <td
                      key={c}
                      className="tabular-nums-mono px-2 pt-3 text-center font-bold text-ink"
                    >
                      {formatInr(colSum)}
                    </td>
                  ))}
                  <td className="tabular-nums-mono px-2 pt-3 text-right text-sm font-bold text-success-light">
                    {formatInr(stats.grandTotal)}
                  </td>
                  <td className="tabular-nums-mono px-2 pt-3 text-center font-semibold text-ink-muted">
                    {stats.verifiedCells}/{stats.totalCells}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : (
        <section className="surface-panel space-y-4 p-5">
          {/* Row Selector Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: rowsCount }, (_, r) => {
                const done = stats.rowVerifiedCounts[r] === colsCount && stats.rowSums[r] > 0;
                const active = activeRow === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setActiveRow(r);
                      setEditingCell(null);
                    }}
                    className={`tabular-nums-mono rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-accent bg-accent text-canvas'
                        : done
                        ? 'border-success/35 bg-success/10 text-success-light'
                        : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
                    }`}
                  >
                    R{r + 1}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveRow((prev) => Math.max(0, prev - 1))}
                disabled={activeRow === 0}
                className="btn-secondary px-2.5 py-1.5 text-xs"
              >
                <ChevronLeft size={14} />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveRow((prev) => Math.min(rowsCount - 1, prev + 1))}
                disabled={activeRow >= rowsCount - 1}
                className="btn-secondary px-2.5 py-1.5 text-xs"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Active Row Header */}
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <span className="text-sm font-bold text-ink">Row R{activeRow + 1}</span>
              <span className="ml-2 text-xs text-ink-muted">
                {verifyMode ? 'Tap cell to verify with proof' : 'Tap cell to edit amount'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="tabular-nums-mono text-sm font-bold text-ink">
                {formatInr(stats.rowSums[activeRow])}
              </span>
              <span
                className={`rounded border px-2 py-0.5 text-xs font-semibold ${
                  stats.rowVerifiedCounts[activeRow] === colsCount && stats.rowSums[activeRow] > 0
                    ? 'border-success/35 bg-success/10 text-success-light'
                    : 'border-line bg-surface text-ink-muted'
                }`}
              >
                {stats.rowVerifiedCounts[activeRow] === colsCount && stats.rowSums[activeRow] > 0
                  ? 'Done'
                  : `${stats.rowVerifiedCounts[activeRow]}/${colsCount}`}
              </span>
            </div>
          </div>

          {/* Active Row 7 Cells */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {matrix[activeRow].map((cell) => (
              <div key={`${cell.row}-${cell.col}`} className="space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  C{cell.col + 1}
                </span>
                <MatrixCell
                  cell={cell}
                  verifyMode={verifyMode}
                  large
                  isEditing={editingCell?.row === cell.row && editingCell?.col === cell.col}
                  onOpenProof={openProofModal}
                  onStartEdit={(row, col) => setEditingCell({ row, col })}
                  onSaveAmount={handleSaveAmount}
                  onCancelEdit={() => setEditingCell(null)}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Target & Denomination / 365-Day Challenge Configurator Modal */}
      {configOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setConfigOpen(false)}
        >
          <form
            onSubmit={handleApplyConfigure}
            onClick={(e) => e.stopPropagation()}
            className="surface-panel w-full max-w-md space-y-4 p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  {configMode === 'challenge365'
                    ? '365-Day Savings Challenge Setup'
                    : 'Target & Denomination Configurator'}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {configMode === 'challenge365'
                    ? 'Save ₹1 on Day 1, ₹2 on Day 2, … up to ₹365 (or ₹366 for leap years).'
                    : 'Set your Gullak goal and choose which notes to generate.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                aria-label="Close configurator"
                className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted hover:bg-elevated hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-canvas p-1">
              <button
                type="button"
                onClick={() => {
                  setConfigMode('matrix');
                  setConfirmRebuild(false);
                }}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                  configMode === 'matrix'
                    ? 'bg-accent text-canvas'
                    : 'text-ink-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                Denomination Grid
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfigMode('challenge365');
                  setConfirmRebuild(false);
                }}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                  configMode === 'challenge365'
                    ? 'bg-accent text-canvas'
                    : 'text-ink-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                365-Day Challenge
              </button>
            </div>

            {configMode === 'challenge365' ? (
              (() => {
                const parsedStart = parseChallengeDate(configStartDate);
                const startYear = parsedStart ? parsedStart.year : 2027;
                const leap = isLeapYearClient(startYear);
                const daysCount = leap ? 366 : 365;
                const totalAmt = (daysCount * (daysCount + 1)) / 2;
                return (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="gullak-config-start-date"
                        className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                      >
                        Start Date
                      </label>
                      <input
                        id="gullak-config-start-date"
                        type="date"
                        required
                        value={configStartDate}
                        onChange={(e) => {
                          setConfigStartDate(e.target.value);
                          setConfirmRebuild(false);
                        }}
                        className="field-input tabular-nums-mono text-sm font-semibold"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="surface-subtle px-3.5 py-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          Duration
                        </span>
                        <p className="tabular-nums-mono mt-0.5 text-lg font-bold text-ink">
                          {daysCount} Days
                        </p>
                        <span className="text-[11px] text-ink-muted">
                          {leap ? `Leap year (${startYear})` : `Standard year (${startYear})`}
                        </span>
                      </div>
                      <div className="surface-subtle px-3.5 py-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          Total Goal
                        </span>
                        <p className="tabular-nums-mono mt-0.5 text-lg font-bold text-success-light">
                          {formatInr(totalAmt)}
                        </p>
                        <span className="text-[11px] text-ink-muted">
                          ₹1 → ₹{daysCount}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <>
                <div>
                  <label
                    htmlFor="gullak-config-target"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                  >
                    Target Amount (₹)
                  </label>
                  <input
                    id="gullak-config-target"
                    type="number"
                    min={1}
                    required
                    value={configTarget}
                    onChange={(e) => {
                      setConfigTarget(e.target.value);
                      setConfirmRebuild(false);
                    }}
                    className="field-input tabular-nums-mono text-base font-bold"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PRESET_TARGETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => {
                          setConfigTarget(String(preset.value));
                          setConfirmRebuild(false);
                        }}
                        className={`tabular-nums-mono rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          Number(configTarget) === preset.value
                            ? 'border-accent bg-accent text-canvas'
                            : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Notes / Denominations
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(new Set([...STANDARD_NOTES, ...configDenoms]))
                      .sort((a, b) => a - b)
                      .map((note) => {
                        const active = configDenoms.includes(note);
                        return (
                          <button
                            key={note}
                            type="button"
                            onClick={() => handleToggleDenom(note)}
                            className={`tabular-nums-mono rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-accent bg-accent text-canvas'
                                : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
                            }`}
                          >
                            ₹{note}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="gullak-custom-note"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                  >
                    Add Custom Note
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="gullak-custom-note"
                      type="number"
                      min={1}
                      value={customNoteInput}
                      onChange={(e) => setCustomNoteInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomNote();
                        }
                      }}
                      placeholder="e.g. 150 or 250"
                      className="field-input tabular-nums-mono py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomNote}
                      disabled={!customNoteInput || Number(customNoteInput) <= 0}
                      className="btn-secondary shrink-0 px-3 py-2 text-xs"
                    >
                      <Plus size={14} />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {confirmRebuild && (
              <div className="rounded-lg border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-light">
                You have {stats.verifiedCells} verified and {stats.mismatchCells} mismatched entries.
                Switching / rebuilding will clear all proofs and reset progress. Click &ldquo;Confirm Rebuild&rdquo; to continue.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                disabled={saving}
                className="btn-secondary px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  saving ||
                  (configMode === 'challenge365'
                    ? !parseChallengeDate(configStartDate)
                    : !configTarget || Number(configTarget) <= 0 || configDenoms.length === 0)
                }
                className={confirmRebuild ? 'btn-danger px-4 py-2 text-xs' : 'btn-primary px-4 py-2 text-xs'}
              >
                {saving
                  ? 'Building…'
                  : confirmRebuild
                  ? 'Confirm Rebuild'
                  : configMode === 'challenge365'
                  ? 'Start 365-Day Challenge'
                  : 'Apply & Rebuild Matrix'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Proof Modal */}
      {proofCell && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setProofCell(null)}
        >
          <form
            onSubmit={handleSubmitProof}
            onClick={(e) => e.stopPropagation()}
            className="surface-panel w-full max-w-md space-y-4 p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Payment Proof — {getCellModalTitle(proofCell, gullak?.mode)}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Expected Amount:{' '}
                  <strong className="tabular-nums-mono text-ink">
                    {formatInr(proofCell.amount)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofCell(null)}
                aria-label="Close payment proof modal"
                className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted hover:bg-elevated hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label
                htmlFor="gullak-actual-amount"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                Actual Amount Paid (₹) *
              </label>
              <input
                id="gullak-actual-amount"
                type="number"
                min={0}
                required
                value={actualAmountInput}
                onChange={(e) => {
                  setActualAmountInput(e.target.value);
                  if (!paidInCash) {
                    scanIdRef.current += 1;
                    setOcrScanning(false);
                    setProofImageInput('');
                    setProofHashInput('');
                    setProofNoteInput('');
                    setProofImageError('');
                    setOcrExtractedText('');
                    setNeedsAmountConfirm(false);
                    setAmountConfirmed(false);
                    setOcrValid(true);
                  }
                }}
                placeholder={String(proofCell.amount ?? 0)}
                className="field-input tabular-nums-mono text-base font-bold"
              />
              {actualAmountInput !== '' && Number.isFinite(Number(actualAmountInput)) && (
                <p
                  className={`mt-1 text-xs ${
                    proofDiff === 0 ? 'text-success-light' : 'text-danger-light'
                  }`}
                >
                  {proofDiff === 0
                    ? 'Exact match ✓'
                    : `Mismatch: ${
                        proofDiff < 0
                          ? `Short ${formatInr(Math.abs(proofDiff))}`
                          : `Extra ${formatInr(proofDiff)}`
                      }`}
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink select-none">
              <input
                type="checkbox"
                checked={paidInCash}
                onChange={(e) => {
                  const checked = e.target.checked;
                  scanIdRef.current += 1;
                  setOcrScanning(false);
                  setPaidInCash(checked);
                  setProofNoteInput('');
                  setProofImageInput('');
                  setProofHashInput('');
                  setProofImageError('');
                  setOcrExtractedText('');
                  setNeedsAmountConfirm(false);
                  setAmountConfirmed(false);
                  setNoteDenomHint('');
                  setSerialNumberInput('');
                  setOcrValid(true);
                }}
                className="h-3.5 w-3.5 accent-white"
              />
              <span>Paid in Cash (No UPI Receipt)</span>
            </label>

            {paidInCash && (
              <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-line bg-canvas p-1">
                {[
                  { id: 'note', label: 'Note (Serial OCR)' },
                  { id: 'coin', label: 'Coin (Photo)' },
                  { id: 'plain', label: 'Note Only' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      scanIdRef.current += 1;
                      setOcrScanning(false);
                      setCashType(opt.id);
                      setProofImageInput('');
                      setProofHashInput('');
                      setProofImageError('');
                      setOcrExtractedText('');
                      setNeedsAmountConfirm(false);
                      setAmountConfirmed(false);
                      setNoteDenomHint('');
                      setSerialNumberInput('');
                      setOcrValid(true);
                    }}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                      cashType === opt.id
                        ? 'bg-accent text-canvas'
                        : 'text-ink-muted hover:bg-elevated hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {paidInCash && cashType === 'note' && (
              <div>
                <label
                  htmlFor="gullak-note-serial"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Note Serial Number *
                </label>
                <input
                  id="gullak-note-serial"
                  type="text"
                  maxLength={16}
                  value={serialNumberInput}
                  onChange={(e) => setSerialNumberInput(e.target.value.toUpperCase())}
                  placeholder="Upload note photo or enter e.g. 9WL163800"
                  className="field-input tabular-nums-mono text-sm uppercase"
                />
                {serialNumberError && (
                  <p className="mt-1 text-xs text-danger-light">{serialNumberError}</p>
                )}
                {!serialNumberError && noteDenomHint && (
                  <p className="mt-1 text-[11px] text-ink-muted">{noteDenomHint}</p>
                )}
              </div>
            )}

            {paidInCash ? (
              <div>
                <label
                  htmlFor="gullak-proof-note"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  {cashType === 'note' ? 'Remark (Optional)' : 'Cash Note *'}
                </label>
                <input
                  id="gullak-proof-note"
                  type="text"
                  maxLength={500}
                  value={proofNoteInput}
                  onChange={(e) => setProofNoteInput(e.target.value)}
                  placeholder={
                    cashType === 'coin'
                      ? 'e.g. Day 1 coin in gullak'
                      : cashType === 'note'
                      ? 'Optional remark'
                      : 'e.g. Cash note in box'
                  }
                  className="field-input text-sm"
                />
                {proofNoteError && (
                  <p className="mt-1 text-xs text-danger-light">{proofNoteError}</p>
                )}
              </div>
            ) : (
              <div>
                <label
                  htmlFor="gullak-proof-note"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  12-Digit UTR / UPI Ref *
                </label>
                <input
                  id="gullak-proof-note"
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={proofNoteInput}
                  placeholder="Upload screenshot to auto-detect UTR"
                  className="field-input tabular-nums-mono cursor-not-allowed text-sm opacity-70"
                />
                {duplicateNoteError && (
                  <p className="mt-1 text-xs text-danger-light">{duplicateNoteError}</p>
                )}
              </div>
            )}

            {(!paidInCash || cashType === 'note' || cashType === 'coin') && (
              <div>
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  {paidInCash
                    ? cashType === 'note'
                      ? 'Currency Note Photo * (Serial OCR)'
                      : 'Coin Photo *'
                    : 'Payment Screenshot * (OCR Verified)'}
                </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="btn-secondary cursor-pointer px-3 py-2 text-xs">
                  <ImagePlus size={14} />
                  <span>
                    {ocrScanning
                      ? 'Scanning photo…'
                      : proofImageInput
                      ? 'Replace Image'
                      : paidInCash
                      ? cashType === 'note'
                        ? 'Upload Note Photo'
                        : 'Upload Coin Photo'
                      : 'Upload Screenshot'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={ocrScanning}
                    onChange={handleProofImageChange}
                    className="hidden"
                  />
                </label>
                {proofImageInput && !ocrScanning && (
                  <button
                    type="button"
                    onClick={() => {
                      scanIdRef.current += 1;
                      setProofImageInput('');
                      setProofHashInput('');
                      setProofImageError('');
                      setOcrExtractedText('');
                      setNeedsAmountConfirm(false);
                      setAmountConfirmed(false);
                      setNoteDenomHint('');
                      setOcrValid(true);
                    }}
                    className="btn-danger px-2.5 py-2 text-xs"
                  >
                    Remove
                  </button>
                )}
              </div>
              {ocrScanning && (
                <p className="mt-1.5 text-xs text-ink-muted">
                  {paidInCash && cashType === 'note'
                    ? 'Scanning note serial number…'
                    : `Scanning proof… verifying payment keywords & ₹${proofCell.amount}`}
                </p>
              )}
              {proofImageError && (
                <div className="mt-1.5 space-y-1.5">
                  <p className={needsAmountConfirm ? 'text-xs text-ink-muted' : 'text-xs text-danger-light'}>
                    {proofImageError}
                  </p>
                  {needsAmountConfirm &&
                    !paidInCash &&
                    proofImageInput &&
                    !ocrScanning &&
                    isValidUtrDigits(stripToUtrDigits(proofNoteInput.trim())) && (
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink select-none">
                        <input
                          type="checkbox"
                          checked={amountConfirmed}
                          onChange={(e) => setAmountConfirmed(e.target.checked)}
                          className="h-3.5 w-3.5 accent-white"
                        />
                        <span>
                          I confirm this receipt is for{' '}
                          <strong className="tabular-nums-mono">
                            {formatInr(actualAmountInput !== '' ? actualAmountInput : proofCell.amount)}
                          </strong>
                        </span>
                      </label>
                    )}
                  {ocrExtractedText !== '' && (
                    <details className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs">
                      <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
                        OCR Detected Text
                      </summary>
                      <pre className="tabular-nums-mono mt-1.5 max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-ink-muted">
                        {ocrExtractedText}
                      </pre>
                    </details>
                  )}
                </div>
              )}
              {proofImageInput && !ocrScanning && ocrValid && !proofImageError && (
                <p className="mt-1.5 text-xs text-success-light">
                  {paidInCash ? 'Photo ready ✓' : 'Screenshot verified ✓'}
                </p>
              )}
              {proofImageInput && (
                <img
                  src={proofImageInput}
                  alt="Payment proof preview"
                  className="mt-2 max-h-36 w-full rounded-lg border border-line bg-canvas object-contain"
                />
              )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              {(proofCell.verified || proofCell.status === 'mismatch') ? (
                <button
                  type="button"
                  onClick={handleResetCellToPending}
                  disabled={saving}
                  className="btn-secondary px-3 py-2 text-xs text-ink-muted"
                >
                  Reset Pending
                </button>
              ) : (
                <span className="text-[11px] text-ink-muted">
                  {paidInCash
                    ? cashType === 'note'
                      ? 'Note photo + valid serial required'
                      : cashType === 'coin'
                      ? 'Coin photo + descriptive note required'
                      : 'Descriptive cash note required'
                    : 'OCR-verified screenshot required'}
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setProofCell(null)}
                  disabled={saving}
                  className="btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !proofCanSubmit}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  {saving ? 'Saving…' : 'Submit & Verify'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Completion / Verification Logs Modal */}
      {logsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLogsOpen(false)}
        >
          <div
            className="surface-panel flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <History size={16} className="text-ink" />
                <h2 className="text-base font-bold text-ink">Completion &amp; Verification Logs</h2>
              </div>
              <button
                type="button"
                onClick={() => setLogsOpen(false)}
                aria-label="Close logs"
                className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted hover:bg-elevated hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {!gullak?.logs || gullak.logs.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-muted">No logs recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {gullak.logs.map((log, idx) => (
                    <div
                      key={`${log.timestamp}-${idx}`}
                      className="surface-subtle space-y-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums-mono font-bold text-ink">
                            {log.cellKey}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                              log.action === 'mismatch'
                                ? 'border-danger/40 bg-danger/10 text-danger-light'
                                : log.action === 'verified'
                                ? 'border-success/35 bg-success/10 text-success-light'
                                : 'border-line bg-surface text-ink'
                            }`}
                          >
                            {formatActionLabel(log.action)}
                          </span>
                          <span className="tabular-nums-mono font-semibold text-ink">
                            {formatInr(log.amount)}
                          </span>
                          {log.actualAmount !== null &&
                            log.actualAmount !== undefined &&
                            log.actualAmount !== log.amount && (
                              <span className="tabular-nums-mono text-danger-light">
                                (Paid {formatInr(log.actualAmount)} ·{' '}
                                {formatMismatchBadge(log.mismatchDiff)})
                              </span>
                            )}
                        </div>
                        <span className="shrink-0 text-[11px] text-ink-muted">
                          {log.timestamp ? new Date(log.timestamp).toLocaleString('en-IN') : '—'}
                        </span>
                      </div>

                      {(log.proofNote || log.serialNumber) && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                          {log.serialNumber && (
                            <span className="tabular-nums-mono rounded border border-line bg-surface px-1.5 py-0.5 font-semibold text-ink">
                              Serial: {log.serialNumber}
                            </span>
                          )}
                          {log.proofNote && (
                            <span>
                              Proof: <span className="text-ink">{log.proofNote}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {(() => {
                        const proofLookupKey =
                          log.proofId || (log.hasProofImage ? log.cellKey : '');
                        const resolvedImg =
                          log.proofImage || (proofLookupKey ? proofCache[proofLookupKey] : '');

                        if (resolvedImg) {
                          return (
                            <a
                              href={resolvedImg}
                              target="_blank"
                              rel="noreferrer"
                              className="block"
                              title="Open proof screenshot"
                            >
                              <img
                                src={resolvedImg}
                                alt={`Proof for ${log.cellKey}`}
                                className="max-h-28 rounded border border-line bg-canvas object-contain"
                              />
                            </a>
                          );
                        }

                        if (proofLookupKey) {
                          const isFetching = loadingProofKey === proofLookupKey;
                          return (
                            <button
                              type="button"
                              onClick={() => fetchProofImage(proofLookupKey)}
                              disabled={isFetching}
                              className="btn-secondary px-2.5 py-1 text-[11px]"
                            >
                              <ImagePlus size={12} />
                              <span>{isFetching ? 'Loading…' : 'View Screenshot'}</span>
                            </button>
                          );
                        }

                        return null;
                      })()}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
