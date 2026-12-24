import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../api.js';

const SESSION_KEY = 'eitherhub_admin_key';
const ALLOWED_CHARS_REGEX = /^[0-9+\-.\s]+$/;
const SPACE_BETWEEN_DIGITS_REGEX = /\d\s+\d/;
const TOKEN_REGEX = /([+-]?)(\d+(?:\.\d+)?|\.\d+)/y;
const RAW_LINE_REGEX = /^([^\d+-]+?)(?:\s*[:=]\s*|\s+)([+-]?\s*(?:\d|\.\d)[0-9+\-.\s]*)$/;

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'lena', label: 'Lena' },
  { id: 'dena', label: 'Dena' },
];

function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Number(num.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

// Safe sequential parser for +/- expressions (no eval, no new Function)
function evaluateExpression(raw) {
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

function parseRawPaste(rawText) {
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

function formatInr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function typeLabel(type) {
  return type === 'dena' ? 'Dena' : 'Lena';
}

function typeBadgeClass(type) {
  return type === 'dena'
    ? 'border-danger/35 bg-danger/10 text-danger-light'
    : 'border-success/30 bg-success/10 text-success-light';
}

const UdhaarRow = memo(function UdhaarRow({
  entry,
  busy,
  onSaveEntry,
  onDeleteEntry,
}) {
  const entryType = entry.type === 'dena' ? 'dena' : 'lena';
  const [exprDraft, setExprDraft] = useState(entry.expression || '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setExprDraft(entry.expression || '');
  }, [entry._id, entry.expression, entry.updatedAt]);

  const preview = useMemo(() => evaluateExpression(exprDraft), [exprDraft]);
  const isDirty = exprDraft.replace(/\s+/g, '') !== (entry.expression || '');
  const displayTotal = isDirty && preview.total !== null ? preview.total : entry.total;

  function handleSave(e) {
    e.preventDefault();
    if (!preview.valid || !isDirty) return;
    onSaveEntry(entry._id, { expression: exprDraft.trim() });
  }

  function handleToggleType() {
    const nextType = entryType === 'lena' ? 'dena' : 'lena';
    onSaveEntry(entry._id, { type: nextType });
  }

  return (
    <form onSubmit={handleSave} className="surface-panel p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Name + Type Pill + Inline Editable Expression */}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-ink">{entry.name}</span>
            <button
              type="button"
              onClick={handleToggleType}
              disabled={busy}
              title={`Switch to ${entryType === 'lena' ? 'Dena' : 'Lena'}`}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition-colors hover:opacity-80 disabled:opacity-50 ${typeBadgeClass(
                entryType
              )}`}
            >
              {typeLabel(entryType)}
            </button>
            {isDirty && (
              <span className="rounded border border-line bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-ink">
                Unsaved
              </span>
            )}
          </div>

          <div>
            <input
              id={`udhaar-expr-${entry._id}`}
              type="text"
              inputMode="text"
              maxLength={5000}
              value={exprDraft}
              onChange={(e) => setExprDraft(e.target.value)}
              placeholder="500+200-100"
              aria-label={`Expression for ${entry.name}`}
              className={`field-input tabular-nums-mono py-2 text-xs sm:text-sm ${
                !preview.valid && !preview.partial ? 'border-danger focus:border-danger' : ''
              }`}
            />
            {preview.error && (
              <p className="mt-1 text-xs text-danger-light">{preview.error}</p>
            )}
          </div>
        </div>

        {/* Total Box + Save / Delete */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
          <div className="surface-subtle px-3.5 py-2 sm:min-w-[116px] sm:text-right">
            <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              Total
            </span>
            <span
              className={`tabular-nums-mono block text-base font-bold sm:text-lg ${
                entryType === 'dena' ? 'text-danger-light' : 'text-success-light'
              }`}
            >
              {formatInr(displayTotal)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(entry._id)}
                  disabled={busy}
                  className="btn-danger px-2.5 py-2 text-xs"
                >
                  {busy ? '…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                  className="rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink-muted hover:bg-elevated hover:text-ink"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={busy || !preview.valid || !isDirty}
                  className={
                    isDirty
                      ? 'btn-primary px-3 py-2 text-xs'
                      : 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-elevated hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'
                  }
                >
                  <Save size={13} />
                  <span>{busy ? 'Saving…' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  title={`Delete ${entry.name}`}
                  aria-label={`Delete ${entry.name}`}
                  className="rounded-lg border border-danger/30 bg-danger/10 p-2 text-danger-light transition-colors hover:bg-danger/20 disabled:opacity-40"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </form>
  );
});

export default function Udhaar() {
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const adminKeyRef = useRef(adminKey);
  const [keyInput, setKeyInput] = useState('');
  const [authChecking, setAuthChecking] = useState(Boolean(sessionStorage.getItem(SESSION_KEY)));
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    adminKeyRef.current = adminKey;
  }, [adminKey]);

  const [entries, setEntries] = useState([]);
  const [totals, setTotals] = useState({ totalLena: 0, totalDena: 0, netBalance: 0 });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Quick-paste box + type toggle
  const [pasteType, setPasteType] = useState('lena');
  const [pasteInput, setPasteInput] = useState('');
  const [savingPaste, setSavingPaste] = useState(false);

  // Filter & search
  const [filterType, setFilterType] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState('');

  const parsedLines = useMemo(() => parseRawPaste(pasteInput), [pasteInput]);
  const hasInvalidLine = useMemo(
    () => parsedLines.some((item) => !item.valid),
    [parsedLines]
  );

  function applyTotals(data) {
    setTotals({
      totalLena: Number.isFinite(Number(data?.totalLena)) ? Number(data.totalLena) : 0,
      totalDena: Number.isFinite(Number(data?.totalDena)) ? Number(data.totalDena) : 0,
      netBalance: Number.isFinite(Number(data?.netBalance)) ? Number(data.netBalance) : 0,
    });
  }

  function flashNotice(message) {
    setNotice(message);
    setTimeout(() => setNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  const handleLogout = useCallback((message = '') => {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminKey('');
    setIsAuthenticated(false);
    setKeyInput('');
    setEntries([]);
    setTotals({ totalLena: 0, totalDena: 0, netBalance: 0 });
    setPasteInput('');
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

  const loadUdhaar = useCallback(
    async (activeKey) => {
      const key = activeKey || adminKeyRef.current;
      if (!key) return;
      setLoading(true);
      setError('');
      try {
        const data = await api.getUdhaar(key);
        setEntries(Array.isArray(data?.entries) ? data.entries : []);
        applyTotals(data);
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setError(err.message);
        }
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
          loadUdhaar(saved);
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
  }, [loadUdhaar]);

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
      flashNotice('Unlocked Udhaar Tracker.');
      loadUdhaar(trimmed);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthChecking(false);
    }
  }

  async function handleSavePaste(e) {
    e?.preventDefault();
    if (parsedLines.length === 0 || hasInvalidLine) return;

    setSavingPaste(true);
    setError('');
    try {
      const data = await api.createUdhaar(adminKeyRef.current, {
        raw: pasteInput,
        type: pasteType,
      });
      const savedList = Array.isArray(data?.entries)
        ? data.entries
        : data?.entry
        ? [data.entry]
        : [];
      setEntries((prev) => [...[...savedList].reverse(), ...prev]);
      applyTotals(data);
      setPasteInput('');
      flashNotice(
        savedList.length === 1
          ? `Saved ${savedList[0].name} → ${formatInr(savedList[0].total)} [${typeLabel(savedList[0].type)}].`
          : `Saved ${savedList.length} ${typeLabel(pasteType)} entries.`
      );
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSavingPaste(false);
    }
  }

  const handleSaveEntry = useCallback(
    async (id, payload) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.updateUdhaar(adminKeyRef.current, id, payload);
        setEntries((prev) => {
          const updatedList = prev.map((item) => (item._id === id ? data.entry : item));
          return [...updatedList].sort(
            (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
          );
        });
        applyTotals(data);
        flashNotice(
          `Saved ${data.entry.name} → ${formatInr(data.entry.total)} [${typeLabel(data.entry.type)}].`
        );
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setBusyId('');
      }
    },
    [handleUnauthorized]
  );

  const handleDeleteEntry = useCallback(
    async (id) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.deleteUdhaar(adminKeyRef.current, id);
        setEntries((prev) => prev.filter((item) => item._id !== id));
        applyTotals(data);
        flashNotice('Entry deleted.');
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setBusyId('');
      }
    },
    [handleUnauthorized]
  );

  const counts = useMemo(() => {
    let lena = 0;
    let dena = 0;
    for (const entry of entries) {
      if (entry.type === 'dena') dena += 1;
      else lena += 1;
    }
    return { all: entries.length, lena, dena };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      const entryType = entry.type === 'dena' ? 'dena' : 'lena';
      if (filterType !== 'all' && entryType !== filterType) return false;
      if (!q) return true;
      return String(entry.name || '').toLowerCase().includes(q);
    });
  }, [entries, filterType, searchQuery]);

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="surface-panel p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-canvas text-accent">
            <KeyRound size={22} />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-ink">Udhaar Tracker</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Private ledger. Enter your{' '}
            <code className="rounded border border-line bg-elevated px-1.5 py-0.5 text-xs text-ink">
              ADMIN_KEY
            </code>{' '}
            to view and edit Lena / Dena entries.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-light">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label htmlFor="udhaar-admin-key" className="mb-1.5 block text-xs font-medium text-ink-muted">
                Admin Key
              </label>
              <input
                id="udhaar-admin-key"
                type="password"
                autoComplete="current-password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Enter ADMIN_KEY"
                className="field-input"
                required
              />
            </div>
            <button id="udhaar-login-btn" type="submit" disabled={authChecking} className="btn-primary w-full">
              <ShieldCheck size={17} />
              <span>{authChecking ? 'Verifying…' : 'Unlock Udhaar Tracker'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Udhaar</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadUdhaar()}
            disabled={loading}
            className="btn-secondary py-2 text-xs sm:text-sm"
          >
            <RefreshCw size={14} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleLogout()}
            className="btn-secondary py-2 text-xs sm:text-sm"
          >
            <LogOut size={14} />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-2.5 text-sm text-success-light">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-2.5 text-sm text-danger-light">
          {error}
        </div>
      )}

      {/* Top 3-Card Summary Row */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Udhaar summary">
        <div className="surface-panel p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Lena (To Receive)
            </span>
            <span className="tabular-nums-mono rounded border border-success/30 bg-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-success-light">
              {counts.lena}
            </span>
          </div>
          <p className="tabular-nums-mono mt-2 text-2xl font-bold text-success-light">
            {loading && entries.length === 0 ? '…' : formatInr(totals.totalLena)}
          </p>
        </div>

        <div className="surface-panel p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Dena (To Pay)
            </span>
            <span className="tabular-nums-mono rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-danger-light">
              {counts.dena}
            </span>
          </div>
          <p className="tabular-nums-mono mt-2 text-2xl font-bold text-danger-light">
            {loading && entries.length === 0 ? '…' : formatInr(totals.totalDena)}
          </p>
        </div>

        <div className="surface-panel p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Net Balance
            </span>
            <span className="text-[11px] text-ink-muted">Lena − Dena</span>
          </div>
          <p
            className={`tabular-nums-mono mt-2 text-2xl font-bold ${
              totals.netBalance > 0
                ? 'text-success-light'
                : totals.netBalance < 0
                ? 'text-danger-light'
                : 'text-ink'
            }`}
          >
            {loading && entries.length === 0 ? '…' : formatInr(totals.netBalance)}
          </p>
        </div>
      </section>

      {/* Single Quick-Paste Box with Lena/Dena Toggle */}
      <section className="surface-panel p-5">
        <form onSubmit={handleSavePaste} className="space-y-3">
          {/* 2-Button Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-grid grid-cols-2 gap-1 rounded-lg border border-line bg-canvas p-1">
              <button
                id="udhaar-type-lena"
                type="button"
                onClick={() => setPasteType('lena')}
                className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  pasteType === 'lena'
                    ? 'bg-accent text-canvas'
                    : 'text-ink-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                <span>Lena (Diya)</span>
              </button>
              <button
                id="udhaar-type-dena"
                type="button"
                onClick={() => setPasteType('dena')}
                className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  pasteType === 'dena'
                    ? 'bg-accent text-canvas'
                    : 'text-ink-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                <span>Dena (Liya)</span>
              </button>
            </div>

            <span className="text-[11px] text-ink-muted">
              One person per line · Paste multiple lines at once
            </span>
          </div>

          <textarea
            id="udhaar-paste-box"
            rows={3}
            value={pasteInput}
            onChange={(e) => setPasteInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                handleSavePaste(e);
              }
            }}
            placeholder={pasteType === 'lena' ? 'Siba 720+335+15-400...' : 'Rahul 500+200-100...'}
            aria-label="Quick paste box"
            className="field-input tabular-nums-mono resize-y py-3 text-sm leading-relaxed"
          />

          {/* Live Parsed Preview */}
          {parsedLines.length > 0 && (
            <div className="surface-subtle divide-y divide-line overflow-hidden">
              {parsedLines.map((item) => (
                <div
                  key={`${item.lineNumber}-${item.name || item.raw}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs sm:text-sm"
                >
                  {item.valid ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">
                          {item.name} <span className="text-ink-muted">→</span>{' '}
                          <span
                            className={`tabular-nums-mono font-bold ${
                              pasteType === 'dena' ? 'text-danger-light' : 'text-success-light'
                            }`}
                          >
                            {formatInr(item.total)}
                          </span>
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${typeBadgeClass(
                            pasteType
                          )}`}
                        >
                          {typeLabel(pasteType)}
                        </span>
                      </div>
                      <span className="tabular-nums-mono truncate text-[11px] text-ink-muted">
                        {item.expression.replace(/\s+/g, '')}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-danger-light">
                      {parsedLines.length > 1 ? `Line ${item.lineNumber}: ` : ''}
                      {item.name ? `${item.name}: ` : ''}
                      {item.error}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              id="udhaar-save-btn"
              type="submit"
              disabled={savingPaste || parsedLines.length === 0 || hasInvalidLine}
              className="btn-primary px-5 py-2"
            >
              <Save size={15} />
              <span>
                {savingPaste
                  ? 'Saving…'
                  : parsedLines.length > 1
                  ? `Add ${typeLabel(pasteType)} (${parsedLines.length})`
                  : `Add ${typeLabel(pasteType)}`}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Filter Tabs, Search & Entries List */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex items-center gap-1 self-start rounded-lg border border-line bg-surface p-1">
            {FILTER_TABS.map(({ id, label }) => {
              const active = filterType === id;
              return (
                <button
                  key={id}
                  id={`udhaar-filter-${id}`}
                  type="button"
                  onClick={() => setFilterType(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-accent text-canvas'
                      : 'text-ink-muted hover:bg-elevated hover:text-ink'
                  }`}
                >
                  {label} <span className="tabular-nums-mono opacity-75">({counts[id]})</span>
                </button>
              );
            })}
          </div>

          {entries.length > 0 && (
            <div className="relative sm:w-56">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                id="udhaar-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name"
                className="field-input py-1.5 pl-8 text-xs sm:text-sm"
              />
            </div>
          )}
        </div>

        {loading && entries.length === 0 ? (
          <div className="surface-panel px-5 py-8 text-center text-sm text-ink-muted">
            Loading…
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="surface-panel px-5 py-8 text-center text-sm text-ink-muted">
            {entries.length === 0
              ? 'No entries yet. Paste a line like "Rahul 500+200-100" above.'
              : 'No matching entries.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredEntries.map((entry) => (
              <UdhaarRow
                key={entry._id}
                entry={entry}
                busy={busyId === entry._id}
                onSaveEntry={handleSaveEntry}
                onDeleteEntry={handleDeleteEntry}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
