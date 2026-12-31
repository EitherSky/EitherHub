import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api.js';

const SESSION_KEY = 'eitherhub_admin_key';

const REASONS = ['No Response', 'COD Reject', 'Fake Order', 'Phone Off', 'Other'];

function reasonBadgeClass(reason) {
  if (reason === 'COD Reject' || reason === 'Fake Order') {
    return 'border-danger/35 bg-danger/10 text-danger-light';
  }
  return 'border-line bg-elevated text-ink';
}

function normalizeDigits(value) {
  return String(value || '').replace(/\D+/g, '');
}

function parseQuickPasteLine(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  // Support delimiter-separated: "Name | Phone | Area | Reason | Note" or comma-separated
  if (trimmed.includes('|') || trimmed.includes(',')) {
    const sep = trimmed.includes('|') ? '|' : ',';
    const parts = trimmed.split(sep).map((p) => p.trim());
    const [name = '', phone = '', area = '', reasonRaw = '', ...rest] = parts;
    const matchedReason =
      REASONS.find((r) => r.toLowerCase() === reasonRaw.toLowerCase()) || '';
    const note = matchedReason
      ? rest.join(', ').trim()
      : [reasonRaw, ...rest].filter(Boolean).join(', ').trim();

    return {
      name,
      phone,
      area,
      reason: matchedReason || 'No Response',
      note,
    };
  }

  // Space-separated fallback: find a phone-like token (7+ digits)
  const phoneMatch = trimmed.match(/(?:\+?\d[\d\s-]{6,}\d)/);
  if (phoneMatch) {
    const phone = phoneMatch[0].trim();
    const idx = phoneMatch.index ?? 0;
    const before = trimmed.slice(0, idx).trim();
    const after = trimmed.slice(idx + phoneMatch[0].length).trim();

    let reason = 'No Response';
    let area = after;
    for (const r of REASONS) {
      const rRegex = new RegExp(`\\b${r}\\b`, 'i');
      if (rRegex.test(after)) {
        reason = r;
        area = after.replace(rRegex, '').trim();
        break;
      }
    }

    return {
      name: before || phone,
      phone,
      area,
      reason,
      note: '',
    };
  }

  return {
    name: trimmed,
    phone: '',
    area: '',
    reason: 'No Response',
    note: '',
  };
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

const BlacklistCard = memo(function BlacklistCard({
  entry,
  busy,
  onIncrementStrike,
  onUpdateEntry,
  onDeleteEntry,
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const [draft, setDraft] = useState({
    name: entry.name || '',
    phone: entry.phone || '',
    area: entry.area || '',
    reason: entry.reason || 'No Response',
    strikes: entry.strikes || 1,
    note: entry.note || '',
  });

  useEffect(() => {
    if (!editing) {
      setDraft({
        name: entry.name || '',
        phone: entry.phone || '',
        area: entry.area || '',
        reason: entry.reason || 'No Response',
        strikes: entry.strikes || 1,
        note: entry.note || '',
      });
    }
  }, [entry, editing]);

  async function handleCopyPhone() {
    if (!entry.phone) return;
    try {
      await copyText(entry.phone);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // ignore clipboard errors silently
    }
  }

  function handleSaveEdit(e) {
    e.preventDefault();
    const trimmedName = draft.name.trim();
    if (!trimmedName) return;
    onUpdateEntry(
      entry._id,
      {
        name: trimmedName,
        phone: draft.phone.trim(),
        area: draft.area.trim(),
        reason: draft.reason,
        strikes: Math.max(1, Math.floor(Number(draft.strikes) || 1)),
        note: draft.note.trim(),
      },
      () => setEditing(false)
    );
  }

  if (editing) {
    return (
      <form onSubmit={handleSaveEdit} className="surface-panel space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Name *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              className="field-input py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Phone
            </label>
            <input
              type="tel"
              maxLength={32}
              value={draft.phone}
              onChange={(e) => setDraft((prev) => ({ ...prev, phone: e.target.value }))}
              className="field-input tabular-nums-mono py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Area / Landmark
            </label>
            <input
              type="text"
              maxLength={160}
              value={draft.area}
              onChange={(e) => setDraft((prev) => ({ ...prev, area: e.target.value }))}
              className="field-input py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-[1fr_76px] gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Reason
              </label>
              <select
                value={draft.reason}
                onChange={(e) => setDraft((prev) => ({ ...prev, reason: e.target.value }))}
                className="field-input py-2 text-sm"
              >
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Strikes
              </label>
              <input
                type="number"
                min={1}
                value={draft.strikes}
                onChange={(e) => setDraft((prev) => ({ ...prev, strikes: e.target.value }))}
                className="field-input tabular-nums-mono py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Note
          </label>
          <input
            type="text"
            maxLength={1000}
            value={draft.note}
            onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
            placeholder="Optional note"
            className="field-input py-2 text-sm"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setEditing(false)}
            disabled={busy}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !draft.name.trim()}
            className="btn-primary px-3.5 py-1.5 text-xs"
          >
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="surface-panel p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Name, Phone, Area, Reason, Note */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-ink">{entry.name}</span>

            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${reasonBadgeClass(
                entry.reason
              )}`}
            >
              {entry.reason || 'No Response'}
            </span>

            <span className="tabular-nums-mono rounded border border-line bg-elevated px-2 py-0.5 text-[11px] font-bold text-ink">
              {entry.strikes || 1}x
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            {entry.phone && (
              <div className="flex items-center gap-1.5">
                <a
                  href={`tel:${entry.phone}`}
                  className="tabular-nums-mono inline-flex items-center gap-1 font-medium text-ink hover:underline"
                >
                  <Phone size={12} className="text-ink-muted" />
                  <span>{entry.phone}</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  title="Copy phone number"
                  aria-label={`Copy phone ${entry.phone}`}
                  className="rounded p-1 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
                >
                  {copiedPhone ? (
                    <Check size={12} className="text-success-light" />
                  ) : (
                    <Copy size={12} />
                  )}
                </button>
              </div>
            )}

            {entry.area && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} className="shrink-0" />
                <span>{entry.area}</span>
              </span>
            )}
          </div>

          {entry.note && <p className="text-xs text-ink-muted">{entry.note}</p>}
        </div>

        {/* Right: +1 Strike, Edit, Delete */}
        <div className="flex shrink-0 items-center gap-1.5">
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
                type="button"
                onClick={() => onIncrementStrike(entry._id)}
                disabled={busy}
                title="Add +1 strike"
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent/60 hover:bg-elevated disabled:opacity-40"
              >
                <Plus size={13} />
                <span>1</span>
              </button>

              <button
                type="button"
                onClick={() => setEditing(true)}
                disabled={busy}
                title={`Edit ${entry.name}`}
                aria-label={`Edit ${entry.name}`}
                className="rounded-lg border border-line bg-canvas p-2 text-ink-muted transition-colors hover:bg-elevated hover:text-ink disabled:opacity-40"
              >
                <Pencil size={14} />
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
  );
});

export default function Blacklist() {
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const adminKeyRef = useRef(adminKey);
  const [keyInput, setKeyInput] = useState('');
  const [authChecking, setAuthChecking] = useState(Boolean(sessionStorage.getItem(SESSION_KEY)));
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    adminKeyRef.current = adminKey;
  }, [adminKey]);

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState('');

  // Quick Add state
  const [quickPaste, setQuickPaste] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [reason, setReason] = useState('No Response');
  const [note, setNote] = useState('');
  const [incrementOnMatch, setIncrementOnMatch] = useState(true);
  const [saving, setSaving] = useState(false);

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

  const loadBlacklist = useCallback(
    async (activeKey) => {
      const key = activeKey || adminKeyRef.current;
      if (!key) return;
      setLoading(true);
      setError('');
      try {
        const data = await api.getBlacklist(key);
        setEntries(Array.isArray(data?.entries) ? data.entries : []);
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
          loadBlacklist(saved);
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
  }, [loadBlacklist]);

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
      flashNotice('Unlocked Blacklist.');
      loadBlacklist(trimmed);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthChecking(false);
    }
  }

  function handleQuickPasteChange(value) {
    setQuickPaste(value);
    const parsed = parseQuickPasteLine(value);
    if (!parsed) return;
    setName(parsed.name);
    setPhone(parsed.phone);
    setArea(parsed.area);
    setReason(parsed.reason);
    setNote(parsed.note);
  }

  async function handleAddEntry(e) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Customer name is required.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const data = await api.createBlacklist(adminKeyRef.current, {
        name: trimmedName,
        phone: phone.trim(),
        area: area.trim(),
        reason,
        note: note.trim(),
        incrementOnMatch,
      });

      const saved = data?.entry;
      if (saved) {
        setEntries((prev) => {
          const filtered = prev.filter((item) => item._id !== saved._id);
          return [saved, ...filtered];
        });
        if (data?.merged) {
          flashNotice(`Merged into existing entry for ${saved.name} (${saved.strikes}x strikes).`);
        } else {
          flashNotice(`Added ${saved.name} to blacklist.`);
        }
      }

      setQuickPaste('');
      setName('');
      setPhone('');
      setArea('');
      setReason('No Response');
      setNote('');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const handleIncrementStrike = useCallback(
    async (id) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.updateBlacklist(adminKeyRef.current, id, {
          incrementStrikes: 1,
        });
        if (data?.entry) {
          setEntries((prev) => {
            const filtered = prev.filter((item) => item._id !== id);
            return [data.entry, ...filtered];
          });
          flashNotice(`${data.entry.name} → ${data.entry.strikes}x strikes.`);
        }
      } catch (err) {
        if (!handleUnauthorized(err)) setError(err.message);
      } finally {
        setBusyId('');
      }
    },
    [handleUnauthorized]
  );

  const handleUpdateEntry = useCallback(
    async (id, payload, onSuccess) => {
      setBusyId(id);
      setError('');
      try {
        const data = await api.updateBlacklist(adminKeyRef.current, id, payload);
        if (data?.entry) {
          setEntries((prev) => {
            const filtered = prev.filter((item) => item._id !== id);
            return [data.entry, ...filtered];
          });
          flashNotice(`Updated ${data.entry.name}.`);
          onSuccess?.();
        }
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
        await api.deleteBlacklist(adminKeyRef.current, id);
        setEntries((prev) => prev.filter((item) => item._id !== id));
        flashNotice('Entry deleted.');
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
    const qDigits = normalizeDigits(q);

    return entries.filter((entry) => {
      const nameMatch = String(entry.name || '').toLowerCase().includes(q);
      const phoneStr = String(entry.phone || '').toLowerCase();
      const phoneMatch =
        phoneStr.includes(q) || (qDigits.length >= 3 && normalizeDigits(phoneStr).includes(qDigits));
      const areaMatch = String(entry.area || '').toLowerCase().includes(q);
      const reasonMatch = String(entry.reason || '').toLowerCase().includes(q);
      const noteMatch = String(entry.note || '').toLowerCase().includes(q);
      return nameMatch || phoneMatch || areaMatch || reasonMatch || noteMatch;
    });
  }, [entries, searchQuery]);

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="surface-panel p-6 sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-elevated">
              <ShieldCheck className="text-accent" size={20} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-ink">Blacklist Unlock</h1>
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
                htmlFor="blacklist-admin-key-input"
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
                  id="blacklist-admin-key-input"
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
              {authChecking ? 'Verifying…' : 'Unlock Blacklist'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Blacklisted Customers
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Instant phone/name lookup for repeat COD rejects, fake orders, and no-shows.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => loadBlacklist()}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw size={15} />
            <span>{loading ? 'Syncing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleLogout('')}
            className="btn-secondary text-ink-muted"
          >
            <LogOut size={15} />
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

      {/* Fast Search Bar */}
      <div className="surface-panel p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              id="blacklist-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, area, or reason…"
              autoComplete="off"
              className="field-input h-[46px] pl-10 pr-10 text-base"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <span className="tabular-nums-mono shrink-0 text-xs text-ink-muted sm:px-2">
            {filteredEntries.length} / {entries.length} entries
          </span>
        </div>
      </div>

      {/* Quick Add Card */}
      <section className="surface-panel space-y-4 p-5" aria-label="Quick add blacklisted customer">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <UserPlus size={14} className="text-ink" />
            <span>Quick Add</span>
          </h2>
          <span className="text-[11px] text-ink-muted">
            Paste one line or fill fields below
          </span>
        </div>

        {/* Single-line Quick Paste */}
        <div className="relative">
          <Zap
            size={14}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            id="blacklist-quick-paste"
            type="text"
            value={quickPaste}
            onChange={(e) => handleQuickPasteChange(e.target.value)}
            placeholder="Quick paste: Ramesh, 9876543210, Station Road, COD Reject, refused parcel"
            autoComplete="off"
            className="field-input pl-9 pr-9 text-sm"
          />
          {quickPaste && (
            <button
              type="button"
              onClick={() => setQuickPaste('')}
              aria-label="Clear quick paste"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Structured Quick Add Form */}
        <form onSubmit={handleAddEntry} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="bl-name"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Name *
              </label>
              <input
                id="bl-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer name"
                className="field-input py-2 text-sm"
              />
              {name.trim() &&
                entries.some(
                  (entry) =>
                    entry.name?.trim().toLowerCase() === name.trim().toLowerCase()
                ) && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Already exists — will add to existing record
                  </p>
                )}
            </div>

            <div>
              <label
                htmlFor="bl-phone"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Phone
              </label>
              <input
                id="bl-phone"
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className="field-input tabular-nums-mono py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="bl-area"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Area / Landmark
              </label>
              <input
                id="bl-area"
                type="text"
                maxLength={160}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Village / Colony / Landmark"
                className="field-input py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="bl-reason"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Reason
              </label>
              <select
                id="bl-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="field-input py-2 text-sm"
              >
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              id="bl-note"
              type="text"
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (order ID, details, etc.)"
              className="field-input flex-1 py-2 text-sm"
            />

            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted select-none">
              <input
                type="checkbox"
                checked={incrementOnMatch}
                onChange={(e) => setIncrementOnMatch(e.target.checked)}
                className="h-3.5 w-3.5 accent-white"
              />
              <span>+1 strike if phone exists</span>
            </label>

            <button
              id="bl-add-btn"
              type="submit"
              disabled={saving || !name.trim()}
              className="btn-primary shrink-0 px-5 py-2"
            >
              <Plus size={15} />
              <span>{saving ? 'Adding…' : 'Add'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Blacklist Entries List */}
      <div className="space-y-2.5">
        {loading && entries.length === 0 ? (
          <div className="surface-panel px-5 py-10 text-center text-sm text-ink-muted">
            Loading blacklist entries…
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="surface-panel px-5 py-10 text-center text-sm text-ink-muted">
            {searchQuery.trim()
              ? `No entries match "${searchQuery.trim()}".`
              : 'No blacklisted customers yet. Use Quick Add above to log one.'}
          </div>
        ) : (
          filteredEntries.map((entry) => (
            <BlacklistCard
              key={entry._id}
              entry={entry}
              busy={busyId === entry._id}
              onIncrementStrike={handleIncrementStrike}
              onUpdateEntry={handleUpdateEntry}
              onDeleteEntry={handleDeleteEntry}
            />
          ))
        )}
      </div>
    </div>
  );
}
