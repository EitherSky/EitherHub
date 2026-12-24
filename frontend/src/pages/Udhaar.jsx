import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';

const SESSION_KEY = 'eitherhub_admin_key';

function todayDateInput() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDateInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatInr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function formatShortDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function isOverdue(entry) {
  if (entry.status === 'paid' || !entry.dueDate) return false;
  const due = new Date(entry.dueDate);
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return due < today;
}

function sortEntriesClient(list) {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'pending' ? -1 : 1;
    }
    const dateDiff = new Date(b.dateGiven || 0) - new Date(a.dateGiven || 0);
    if (dateDiff !== 0) return dateDiff;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
}

const UdhaarRow = memo(function UdhaarRow({
  entry,
  busy,
  confirmDelete,
  onToggleStatus,
  onStartEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}) {
  const isPaid = entry.status === 'paid';
  const overdue = isOverdue(entry);

  return (
    <div className="surface-subtle flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`truncate text-sm font-semibold ${isPaid ? 'text-ink-muted line-through' : 'text-ink'}`}>
            {entry.name}
          </span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              isPaid
                ? 'border-success/30 bg-success/10 text-success-light'
                : overdue
                ? 'border-danger/35 bg-danger/10 text-danger-light'
                : 'border-line bg-surface text-ink-muted'
            }`}
          >
            {isPaid ? 'Paid' : overdue ? 'Overdue' : 'Pending'}
          </span>
        </div>

        {entry.note && (
          <p className="break-words text-xs text-ink-muted">{entry.note}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
          <span>Given: {formatShortDate(entry.dateGiven) || '—'}</span>
          {entry.dueDate && (
            <span className={overdue ? 'text-danger-light' : ''}>
              Due: {formatShortDate(entry.dueDate)}
            </span>
          )}
          {isPaid && entry.paidAt && (
            <span className="text-success-light">
              Paid: {formatShortDate(entry.paidAt)}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-col sm:items-end sm:gap-2">
        <span className={`tabular-nums-mono text-lg font-bold ${isPaid ? 'text-ink-muted' : 'text-ink'}`}>
          ₹{formatInr(entry.amount)}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {confirmDelete ? (
            <>
              <button
                type="button"
                onClick={() => onConfirmDelete(entry._id)}
                disabled={busy}
                className="btn-danger px-2.5 py-1 text-xs"
              >
                {busy ? 'Deleting…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={onCancelDelete}
                disabled={busy}
                className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs text-ink-muted hover:bg-elevated hover:text-ink"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onToggleStatus(entry)}
                disabled={busy}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                  isPaid
                    ? 'border-line bg-surface text-ink-muted hover:bg-elevated hover:text-ink'
                    : 'border-success/30 bg-success/10 text-success-light hover:bg-success/20'
                }`}
              >
                {isPaid ? <RotateCcw size={12} /> : <Check size={12} />}
                <span>{isPaid ? 'Undo' : 'Mark Paid'}</span>
              </button>
              <button
                type="button"
                onClick={() => onStartEdit(entry)}
                disabled={busy}
                title={`Edit ${entry.name}`}
                aria-label={`Edit ${entry.name}`}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-elevated disabled:opacity-50"
              >
                <Pencil size={12} />
                <span className="hidden sm:inline">Edit</span>
              </button>
              <button
                type="button"
                onClick={() => onRequestDelete(entry._id)}
                disabled={busy}
                title={`Delete ${entry.name}`}
                aria-label={`Delete ${entry.name}`}
                className="rounded-md border border-danger/30 bg-danger/10 p-1.5 text-danger-light transition-colors hover:bg-danger/20 disabled:opacity-50"
              >
                <Trash2 size={12} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

const FILTER_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'paid', label: 'Paid' },
  { id: 'all', label: 'All' },
];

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
  const [summary, setSummary] = useState({ totalPending: 0, totalPaid: 0, pendingCount: 0 });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Add form state
  const [form, setForm] = useState(() => ({
    name: '',
    amount: '',
    note: '',
    dateGiven: todayDateInput(),
    dueDate: '',
  }));
  const [creating, setCreating] = useState(false);

  // Filter & search
  const [filter, setFilter] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline edit state
  const [editingId, setEditingId] = useState('');
  const [editForm, setEditForm] = useState({
    name: '',
    amount: '',
    note: '',
    dateGiven: '',
    dueDate: '',
  });
  const [busyId, setBusyId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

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
    setSummary({ totalPending: 0, totalPaid: 0, pendingCount: 0 });
    setEditingId('');
    setConfirmDeleteId('');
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
        if (data?.summary) {
          setSummary(data.summary);
        }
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
    const name = form.name.trim();
    const amount = Number(form.amount);
    if (!name) {
      setError('Please enter a person\'s name.');
      return;
    }
    if (!Number.isFinite(amount) || amount < 1) {
      setError('Amount must be at least ₹1.');
      return;
    }

    setCreating(true);
    setError('');
    try {
      const data = await api.createUdhaar(adminKeyRef.current, {
        name,
        amount,
        note: form.note.trim(),
        dateGiven: form.dateGiven || undefined,
        dueDate: form.dueDate || null,
      });
      setEntries((prev) => sortEntriesClient([data.entry, ...prev]));
      if (data.summary) setSummary(data.summary);
      setForm({
        name: '',
        amount: '',
        note: '',
        dateGiven: todayDateInput(),
        dueDate: '',
      });
      flashNotice(`Added ₹${formatInr(data.entry.amount)} for ${data.entry.name}.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  const handleToggleStatus = useCallback(
    async (entry) => {
      const nextStatus = entry.status === 'paid' ? 'pending' : 'paid';
      setBusyId(entry._id);
      setError('');
      try {
        const data = await api.updateUdhaar(adminKeyRef.current, entry._id, {
          status: nextStatus,
        });
        setEntries((prev) =>
          sortEntriesClient(prev.map((item) => (item._id === entry._id ? data.entry : item)))
        );
        if (data.summary) setSummary(data.summary);
        flashNotice(
          nextStatus === 'paid'
            ? `Marked ${entry.name} (₹${formatInr(entry.amount)}) as paid.`
            : `Moved ${entry.name} back to pending.`
        );
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setBusyId('');
      }
    },
    [handleUnauthorized]
  );

  const handleStartEdit = useCallback((entry) => {
    setError('');
    setConfirmDeleteId('');
    setEditingId(entry._id);
    setEditForm({
      name: entry.name || '',
      amount: String(entry.amount ?? ''),
      note: entry.note || '',
      dateGiven: toDateInputValue(entry.dateGiven),
      dueDate: toDateInputValue(entry.dueDate),
    });
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingId('');
  }, []);

  async function handleSaveEdit(e, id) {
    e.preventDefault();
    const name = editForm.name.trim();
    const amount = Number(editForm.amount);
    if (!name) {
      setError('Name cannot be empty.');
      return;
    }
    if (!Number.isFinite(amount) || amount < 1) {
      setError('Amount must be at least ₹1.');
      return;
    }

    setBusyId(id);
    setError('');
    try {
      const data = await api.updateUdhaar(adminKeyRef.current, id, {
        name,
        amount,
        note: editForm.note.trim(),
        dateGiven: editForm.dateGiven || undefined,
        dueDate: editForm.dueDate || null,
      });
      setEntries((prev) =>
        sortEntriesClient(prev.map((item) => (item._id === id ? data.entry : item)))
      );
      if (data.summary) setSummary(data.summary);
      setEditingId('');
      flashNotice(`Updated entry for ${data.entry.name}.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  const handleRequestDelete = useCallback((id) => {
    setEditingId('');
    setConfirmDeleteId(id);
  }, []);

  const handleCancelDelete = useCallback(() => {
    setConfirmDeleteId('');
  }, []);

  const handleConfirmDelete = useCallback(
    async (id) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.deleteUdhaar(adminKeyRef.current, id);
        setEntries((prev) => prev.filter((item) => item._id !== id));
        if (data.summary) setSummary(data.summary);
        setConfirmDeleteId('');
        flashNotice('Udhaar entry deleted.');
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
    return entries.filter((entry) => {
      if (filter !== 'all' && entry.status !== filter) return false;
      if (!q) return true;
      return (
        String(entry.name || '').toLowerCase().includes(q) ||
        String(entry.note || '').toLowerCase().includes(q)
      );
    });
  }, [entries, filter, searchQuery]);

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
            to view and manage udhaar entries.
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
            Private ledger for tracking money lent and repayments.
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

      {/* Top Summary Row (2 compact cards) */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4" aria-label="Udhaar summary">
        <div className="surface-panel p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Total Pending
            </span>
            <span className="tabular-nums-mono rounded border border-line bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-ink-muted">
              {summary.pendingCount}
            </span>
          </div>
          <p className="tabular-nums-mono mt-2 text-2xl font-bold text-ink sm:text-3xl">
            ₹{formatInr(summary.totalPending)}
          </p>
        </div>

        <div className="surface-panel p-4 sm:p-5">
          <span className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
            Total Paid
          </span>
          <p className="tabular-nums-mono mt-2 text-2xl font-bold text-success-light sm:text-3xl">
            ₹{formatInr(summary.totalPaid)}
          </p>
        </div>
      </section>

      {/* Add Udhaar Form */}
      <section className="surface-panel p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
          Add Udhaar
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="udhaar-name" className="mb-1 block text-xs font-medium text-ink-muted">
              Name
            </label>
            <input
              id="udhaar-name"
              type="text"
              maxLength={120}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Person's name"
              className="field-input py-2"
              required
            />
          </div>

          <div>
            <label htmlFor="udhaar-amount" className="mb-1 block text-xs font-medium text-ink-muted">
              Amount (₹)
            </label>
            <input
              id="udhaar-amount"
              type="number"
              min="1"
              step="any"
              value={form.amount}
              onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
              placeholder="500"
              className="field-input tabular-nums-mono py-2"
              required
            />
          </div>

          <div>
            <label htmlFor="udhaar-date-given" className="mb-1 block text-xs font-medium text-ink-muted">
              Date Given
            </label>
            <input
              id="udhaar-date-given"
              type="date"
              value={form.dateGiven}
              onChange={(e) => setForm((p) => ({ ...p, dateGiven: e.target.value }))}
              className="field-input py-2"
            />
          </div>

          <div>
            <label htmlFor="udhaar-due-date" className="mb-1 block text-xs font-medium text-ink-muted">
              Due Date (opt.)
            </label>
            <input
              id="udhaar-due-date"
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
              className="field-input py-2"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-5">
            <label htmlFor="udhaar-note" className="mb-1 block text-xs font-medium text-ink-muted">
              Note (optional)
            </label>
            <input
              id="udhaar-note"
              type="text"
              maxLength={500}
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Reason or details"
              className="field-input py-2"
            />
          </div>

          <div className="flex items-end sm:col-span-2 lg:col-span-1">
            <button
              id="udhaar-add-btn"
              type="submit"
              disabled={creating}
              className="btn-primary w-full py-2"
            >
              <Plus size={16} />
              <span>{creating ? 'Adding…' : 'Add'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Filter Tabs, Search & Entries List */}
      <section className="surface-panel p-5">
        <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 rounded-lg border border-line bg-canvas p-1">
            {FILTER_TABS.map(({ id, label }) => {
              const active = filter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-accent text-canvas'
                      : 'text-ink-muted hover:bg-elevated hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="relative sm:w-60">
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

        <div className="mt-4 space-y-2.5">
          {loading && entries.length === 0 ? (
            <div className="py-8 text-center text-sm text-ink-muted">Loading entries…</div>
          ) : filteredEntries.length === 0 ? (
            <div className="py-8 text-center text-sm text-ink-muted">
              {entries.length === 0
                ? 'No udhaar entries yet.'
                : `No ${filter === 'all' ? '' : `${filter} `}entries match your search.`}
            </div>
          ) : (
            filteredEntries.map((entry) =>
              editingId === entry._id ? (
                <form
                  key={entry._id}
                  onSubmit={(e) => handleSaveEdit(e, entry._id)}
                  className="surface-subtle space-y-3 border-accent/60 p-4"
                >
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      type="text"
                      maxLength={120}
                      value={editForm.name}
                      onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Name"
                      aria-label="Edit name"
                      className="field-input py-1.5 text-sm"
                      required
                    />
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={editForm.amount}
                      onChange={(e) => setEditForm((p) => ({ ...p, amount: e.target.value }))}
                      placeholder="Amount"
                      aria-label="Edit amount"
                      className="field-input tabular-nums-mono py-1.5 text-sm"
                      required
                    />
                    <input
                      type="date"
                      value={editForm.dateGiven}
                      onChange={(e) => setEditForm((p) => ({ ...p, dateGiven: e.target.value }))}
                      aria-label="Edit date given"
                      className="field-input py-1.5 text-sm"
                    />
                    <input
                      type="date"
                      value={editForm.dueDate}
                      onChange={(e) => setEditForm((p) => ({ ...p, dueDate: e.target.value }))}
                      aria-label="Edit due date"
                      className="field-input py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={500}
                      value={editForm.note}
                      onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                      placeholder="Note (optional)"
                      aria-label="Edit note"
                      className="field-input flex-1 py-1.5 text-sm"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={busyId === entry._id}
                        className="btn-primary flex-1 px-3 py-1.5 text-xs sm:flex-none"
                      >
                        <Save size={13} />
                        <span>{busyId === entry._id ? 'Saving…' : 'Save'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        disabled={busyId === entry._id}
                        aria-label="Cancel edit"
                        className="rounded-lg border border-line bg-surface p-1.5 text-ink-muted hover:bg-elevated hover:text-ink"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <UdhaarRow
                  key={entry._id}
                  entry={entry}
                  busy={busyId === entry._id}
                  confirmDelete={confirmDeleteId === entry._id}
                  onToggleStatus={handleToggleStatus}
                  onStartEdit={handleStartEdit}
                  onRequestDelete={handleRequestDelete}
                  onCancelDelete={handleCancelDelete}
                  onConfirmDelete={handleConfirmDelete}
                />
              )
            )
          )}
        </div>
      </section>
    </div>
  );
}
