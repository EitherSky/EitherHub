import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Minus,
  Plus,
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

function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Number(num.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

// Client-side safe mirror parser for instant live preview (server always recomputes authoritatively)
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
      error: 'Only digits, decimals, +, -, and spaces are allowed.',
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

  // Allow trailing + or - cleanly during typing for live preview
  const compact = trimmed.replace(/\s+/g, '');
  const hasTrailingOp = /[+-]$/.test(compact);
  const exprToEval = hasTrailingOp ? compact.slice(0, -1) : compact;

  if (!exprToEval) {
    return { valid: false, total: 0, partial: true, error: 'Enter a number after the operator.' };
  }

  let total = 0;
  let index = 0;
  let count = 0;

  while (index < exprToEval.length) {
    TOKEN_REGEX.lastIndex = index;
    const match = TOKEN_REGEX.exec(exprToEval);
    if (!match) {
      return {
        valid: false,
        total: null,
        partial: false,
        error: 'Invalid expression format.',
      };
    }
    const sign = match[1];
    const numStr = match[2];
    if (count > 0 && sign === '') {
      return {
        valid: false,
        total: null,
        partial: false,
        error: 'Separate numbers with + or -.',
      };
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

function formatInr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function formatUpdatedDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sortByUpdatedDesc(list) {
  return [...list].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

const UdhaarLedgerCard = memo(function UdhaarLedgerCard({
  entry,
  busy,
  onSaveEntry,
  onAppendAmount,
  onDeleteEntry,
}) {
  const [nameDraft, setNameDraft] = useState(entry.name || '');
  const [exprDraft, setExprDraft] = useState(entry.expression || '');
  const [appendAmt, setAppendAmt] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Sync local drafts when server entry changes
  useEffect(() => {
    setNameDraft(entry.name || '');
    setExprDraft(entry.expression || '');
  }, [entry._id, entry.name, entry.expression, entry.updatedAt]);

  const preview = useMemo(() => evaluateExpression(exprDraft), [exprDraft]);
  const isDirty =
    nameDraft.trim() !== (entry.name || '') ||
    exprDraft.replace(/\s+/g, '') !== (entry.expression || '');

  const displayTotal = isDirty && preview.total !== null ? preview.total : entry.total;

  function handleSaveSubmit(e) {
    e.preventDefault();
    if (!preview.valid) return;
    const trimmedName = nameDraft.trim();
    if (!trimmedName) return;
    onSaveEntry(entry._id, {
      name: trimmedName,
      expression: exprDraft.trim(),
    });
  }

  function handleQuickAppend(sign) {
    const raw = appendAmt.trim();
    const num = Number(raw);
    if (!raw || !Number.isFinite(num) || num <= 0) return;
    onAppendAmount(entry._id, `${sign}${raw}`).then((ok) => {
      if (ok) setAppendAmt('');
    });
  }

  return (
    <article className="surface-panel p-4 sm:p-5">
      <form onSubmit={handleSaveSubmit} className="space-y-3">
        {/* Card Header: Name + Updated + Total Box */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <input
              type="text"
              maxLength={120}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              aria-label={`Name for ${entry.name}`}
              className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-base font-semibold text-ink transition-colors hover:border-line focus:border-accent focus:bg-input focus:outline-none"
              required
            />
            <div className="flex flex-wrap items-center gap-2 px-1.5 text-[11px] text-ink-muted">
              {entry.updatedAt && <span>Updated {formatUpdatedDate(entry.updatedAt)}</span>}
              {isDirty && (
                <span className="rounded border border-line bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-ink">
                  Unsaved
                </span>
              )}
            </div>
          </div>

          <div
            className={`surface-subtle shrink-0 px-3.5 py-2 text-left sm:min-w-[130px] sm:text-right ${
              displayTotal < 0 ? 'border-success/30' : ''
            }`}
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              {isDirty ? 'Preview Total' : 'Total'}
            </span>
            <span
              className={`tabular-nums-mono block text-xl font-bold ${
                displayTotal < 0 ? 'text-success-light' : 'text-ink'
              }`}
            >
              {formatInr(displayTotal)}
            </span>
          </div>
        </div>

        {/* Full +/- Expression Input */}
        <div>
          <label
            htmlFor={`udhaar-expr-${entry._id}`}
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted"
          >
            Ledger Expression (+ / -)
          </label>
          <input
            id={`udhaar-expr-${entry._id}`}
            type="text"
            inputMode="text"
            maxLength={5000}
            value={exprDraft}
            onChange={(e) => setExprDraft(e.target.value)}
            placeholder="e.g. 720+335+15-400"
            className={`field-input tabular-nums-mono py-2 text-sm ${
              !preview.valid && !preview.partial ? 'border-danger focus:border-danger' : ''
            }`}
          />
          {preview.error && (
            <p className="mt-1 text-xs text-danger-light">{preview.error}</p>
          )}
        </div>

        {/* Quick + / - Append & Action Row */}
        <div className="flex flex-col gap-2.5 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Quick Append */}
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="0.01"
              step="any"
              value={appendAmt}
              onChange={(e) => setAppendAmt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickAppend('+');
                }
              }}
              placeholder="Amount"
              aria-label={`Quick amount for ${entry.name}`}
              className="field-input tabular-nums-mono w-28 py-1.5 text-xs sm:w-32 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => handleQuickAppend('+')}
              disabled={busy || !appendAmt.trim() || Number(appendAmt) <= 0}
              title="Add to ledger"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus size={13} />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickAppend('-')}
              disabled={busy || !appendAmt.trim() || Number(appendAmt) <= 0}
              title="Subtract from ledger"
              className="inline-flex items-center gap-1 rounded-lg border border-success/30 bg-success/10 px-2.5 py-1.5 text-xs font-semibold text-success-light transition-colors hover:bg-success/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus size={13} />
              <span>Sub</span>
            </button>
          </div>

          {/* Save / Delete */}
          <div className="flex items-center justify-end gap-1.5">
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(entry._id)}
                  disabled={busy}
                  className="btn-danger px-3 py-1.5 text-xs"
                >
                  {busy ? 'Deleting…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                  className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-muted hover:bg-elevated hover:text-ink"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={busy || !preview.valid || !nameDraft.trim()}
                  className={
                    isDirty
                      ? 'btn-primary px-3 py-1.5 text-xs'
                      : 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-elevated hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'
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
                  className="rounded-lg border border-danger/30 bg-danger/10 p-1.5 text-danger-light transition-colors hover:bg-danger/20 disabled:opacity-40"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </div>
      </form>
    </article>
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
  const [grandTotal, setGrandTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Add person form
  const [newName, setNewName] = useState('');
  const [newExpression, setNewExpression] = useState('');
  const [creating, setCreating] = useState(false);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState('');

  const newExprPreview = useMemo(() => evaluateExpression(newExpression), [newExpression]);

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
    setGrandTotal(0);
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
        setGrandTotal(Number.isFinite(Number(data?.grandTotal)) ? Number(data.grandTotal) : 0);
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

  async function handleCreate(e) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setError('Please enter a person\'s name.');
      return;
    }
    if (!newExprPreview.valid) {
      setError(newExprPreview.error || 'Please fix the expression before adding.');
      return;
    }

    setCreating(true);
    setError('');
    try {
      const data = await api.createUdhaar(adminKeyRef.current, {
        name,
        expression: newExpression.trim(),
      });
      setEntries((prev) => sortByUpdatedDesc([data.entry, ...prev]));
      if (Number.isFinite(Number(data.grandTotal))) {
        setGrandTotal(Number(data.grandTotal));
      }
      setNewName('');
      setNewExpression('');
      flashNotice(`Added ${data.entry.name} (${formatInr(data.entry.total)}).`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  const handleSaveEntry = useCallback(
    async (id, payload) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.updateUdhaar(adminKeyRef.current, id, payload);
        setEntries((prev) =>
          sortByUpdatedDesc(prev.map((item) => (item._id === id ? data.entry : item)))
        );
        if (Number.isFinite(Number(data.grandTotal))) {
          setGrandTotal(Number(data.grandTotal));
        }
        flashNotice(`Saved ${data.entry.name} (${formatInr(data.entry.total)}).`);
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setBusyId('');
      }
    },
    [handleUnauthorized]
  );

  const handleAppendAmount = useCallback(
    async (id, appendTerm) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.updateUdhaar(adminKeyRef.current, id, { append: appendTerm });
        setEntries((prev) =>
          sortByUpdatedDesc(prev.map((item) => (item._id === id ? data.entry : item)))
        );
        if (Number.isFinite(Number(data.grandTotal))) {
          setGrandTotal(Number(data.grandTotal));
        }
        flashNotice(`Updated ${data.entry.name} (${appendTerm}) → ${formatInr(data.entry.total)}.`);
        return true;
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
        return false;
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
        if (Number.isFinite(Number(data.grandTotal))) {
          setGrandTotal(Number(data.grandTotal));
        }
        flashNotice('Ledger entry deleted.');
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setBusyId('');
      }
    },
    [handleUnauthorized]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => String(entry.name || '').toLowerCase().includes(q));
  }, [entries, searchQuery]);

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
            to view and manage balances.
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
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Udhaar Tracker
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Private running ledgers with +/- expression calculator.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadUdhaar()}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw size={15} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleLogout()}
            className="btn-secondary"
          >
            <LogOut size={15} />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-2.5 text-sm text-success-light">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-2.5 text-sm text-danger-light">
          {error}
        </div>
      )}

      {/* Prominent Top Grand Total Box */}
      <section className="surface-panel flex items-center justify-between gap-4 p-5 sm:p-6" aria-label="Grand total">
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Grand Total
          </span>
          <p className="tabular-nums-mono mt-1 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            {loading && entries.length === 0 ? '…' : formatInr(grandTotal)}
          </p>
        </div>
        <div className="surface-subtle shrink-0 px-3.5 py-2 text-right">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted">
            People
          </span>
          <span className="tabular-nums-mono block text-xl font-bold text-ink">
            {entries.length}
          </span>
        </div>
      </section>

      {/* Add Person / Expression Form */}
      <section className="surface-panel p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Add Person
        </h2>
        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-[200px_1fr_auto] sm:items-end">
            <div>
              <label htmlFor="udhaar-new-name" className="mb-1 block text-xs font-medium text-ink-muted">
                Name
              </label>
              <input
                id="udhaar-new-name"
                type="text"
                maxLength={120}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Siba"
                className="field-input py-2 text-sm"
                required
              />
            </div>

            <div>
              <label htmlFor="udhaar-new-expression" className="mb-1 block text-xs font-medium text-ink-muted">
                Expression (+ / -)
              </label>
              <input
                id="udhaar-new-expression"
                type="text"
                inputMode="text"
                maxLength={5000}
                value={newExpression}
                onChange={(e) => setNewExpression(e.target.value)}
                placeholder="720+335+15-400+272"
                className={`field-input tabular-nums-mono py-2 text-sm ${
                  !newExprPreview.valid && !newExprPreview.partial
                    ? 'border-danger focus:border-danger'
                    : ''
                }`}
              />
            </div>

            <div className="surface-subtle flex items-center justify-between gap-3 px-3.5 py-1.5 sm:min-w-[130px] sm:flex-col sm:items-end sm:gap-0">
              <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                Live Total
              </span>
              <span
                className={`tabular-nums-mono text-lg font-bold ${
                  !newExprPreview.valid && !newExprPreview.partial
                    ? 'text-danger-light'
                    : newExprPreview.total < 0
                    ? 'text-success-light'
                    : 'text-ink'
                }`}
              >
                {newExprPreview.total !== null ? formatInr(newExprPreview.total) : 'Invalid'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-h-[16px]">
              {newExprPreview.error && (
                <p className="text-xs text-danger-light">{newExprPreview.error}</p>
              )}
            </div>
            <button
              id="udhaar-add-btn"
              type="submit"
              disabled={creating || !newName.trim() || !newExprPreview.valid}
              className="btn-primary py-2"
            >
              <Plus size={16} />
              <span>{creating ? 'Adding…' : 'Add'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Search & Person Ledger Cards */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Ledgers ({filteredEntries.length})
          </h2>
          <div className="relative sm:w-64">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              id="udhaar-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name"
              className="field-input py-1.5 pl-8 text-xs sm:text-sm"
            />
          </div>
        </div>

        {loading && entries.length === 0 ? (
          <div className="surface-panel px-5 py-8 text-center text-sm text-ink-muted">
            Loading ledgers…
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="surface-panel px-5 py-8 text-center text-sm text-ink-muted">
            {entries.length === 0
              ? 'No udhaar ledgers yet. Add someone above to get started.'
              : 'No person matches your search.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredEntries.map((entry) => (
              <UdhaarLedgerCard
                key={entry._id}
                entry={entry}
                busy={busyId === entry._id}
                onSaveEntry={handleSaveEntry}
                onAppendAmount={handleAppendAmount}
                onDeleteEntry={handleDeleteEntry}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
