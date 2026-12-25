import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Grid3X3,
  History,
  KeyRound,
  LogOut,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Rows3,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '../api.js';

const SESSION_KEY = 'eitherhub_admin_key';
const DENOMINATIONS = [500, 400, 300, 200, 100];
const MILESTONES = [
  { amount: 5000, label: '₹5K' },
  { amount: 10000, label: '₹10K' },
  { amount: 15000, label: '₹15K' },
  { amount: 20000, label: '₹20K' },
];

function formatInr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
}

function formatActionLabel(action) {
  switch (action) {
    case 'verified':
      return 'Verified';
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
    default:
      return action || 'Updated';
  }
}

const MatrixCell = memo(function MatrixCell({
  cell,
  verifyMode,
  isEditing,
  onToggleVerify,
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
          aria-label={`Amount for R${cell.row + 1}C${cell.col + 1}`}
          className="tabular-nums-mono w-full bg-transparent text-center text-sm font-bold text-ink focus:outline-none"
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() =>
        verifyMode ? onToggleVerify(cell.row, cell.col, !cell.verified) : onStartEdit(cell.row, cell.col)
      }
      title={
        verifyMode
          ? `R${cell.row + 1}C${cell.col + 1}: Click to ${cell.verified ? 'unverify' : 'verify'}`
          : `R${cell.row + 1}C${cell.col + 1}: Click to edit amount`
      }
      className={`group relative flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 transition-colors ${
        large ? 'h-14 px-3.5' : 'h-10'
      } ${
        cell.verified
          ? 'border-success/40 bg-success/10 text-success-light hover:border-success/60'
          : 'border-line bg-canvas text-ink hover:border-accent/50 hover:bg-elevated'
      }`}
    >
      <span className={`tabular-nums-mono font-semibold ${large ? 'text-base' : 'text-xs sm:text-sm'}`}>
        {cell.amount > 0 ? `₹${cell.amount}` : '₹0'}
      </span>
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
          cell.verified
            ? 'border-success/50 bg-success/20 text-success-light'
            : 'border-line bg-surface text-transparent group-hover:text-ink-muted/50'
        }`}
      >
        <Check size={11} />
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
  const [verifyMode, setVerifyMode] = useState(true);
  const [editingCell, setEditingCell] = useState(null); // { row, col } | null
  const [logsOpen, setLogsOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(''); // '' | 'reset' | 'clear'

  function flashNotice(message) {
    setNotice(message);
    setTimeout(() => setNotice((prev) => (prev === message ? '' : prev)), 2500);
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

  const rowsCount = gullak?.rows || 10;
  const colsCount = gullak?.cols || 7;

  const matrix = useMemo(() => {
    const grid = Array.from({ length: rowsCount }, (_, r) =>
      Array.from({ length: colsCount }, (_, c) => ({
        row: r,
        col: c,
        amount: 0,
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
            amount: Number(cell.amount) || 0,
            verified: Boolean(cell.verified),
            completedAt: cell.completedAt || null,
          };
        }
      }
    }
    return grid;
  }, [gullak, rowsCount, colsCount]);

  const stats = useMemo(() => {
    const totalCells = rowsCount * colsCount;
    let grandTotal = 0;
    let filledCells = 0;
    let verifiedCells = 0;
    let verifiedAmount = 0;
    const denomCounts = { 500: 0, 400: 0, 300: 0, 200: 0, 100: 0 };
    const rowSums = Array(rowsCount).fill(0);
    const rowVerifiedCounts = Array(rowsCount).fill(0);
    const colSums = Array(colsCount).fill(0);

    for (let r = 0; r < rowsCount; r += 1) {
      for (let c = 0; c < colsCount; c += 1) {
        const cell = matrix[r][c];
        const amt = Number(cell.amount) || 0;
        grandTotal += amt;
        rowSums[r] += amt;
        colSums[c] += amt;
        if (amt > 0) filledCells += 1;
        if (cell.verified) {
          verifiedCells += 1;
          verifiedAmount += amt;
          rowVerifiedCounts[r] += 1;
        }
        if (denomCounts[amt] !== undefined) {
          denomCounts[amt] += 1;
        }
      }
    }

    const remainingAmount = Math.max(0, grandTotal - verifiedAmount);
    const progressPercent =
      grandTotal > 0 ? Math.min(100, Math.round((verifiedAmount / grandTotal) * 100)) : 0;

    return {
      totalCells,
      grandTotal,
      filledCells,
      verifiedCells,
      verifiedAmount,
      remainingAmount,
      progressPercent,
      denomCounts,
      rowSums,
      rowVerifiedCounts,
      colSums,
    };
  }, [matrix, rowsCount, colsCount]);

  const handleToggleVerify = useCallback(
    async (row, col, nextVerified) => {
      setSaving(true);
      setError('');
      // Optimistic update
      setGullak((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          cells: prev.cells.map((c) =>
            c.row === row && c.col === col
              ? { ...c, verified: nextVerified, completedAt: nextVerified ? new Date().toISOString() : null }
              : c
          ),
        };
      });

      try {
        const data = await api.updateGullakCell(adminKeyRef.current, {
          row,
          col,
          verified: nextVerified,
        });
        if (data?.state) setGullak(data.state);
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
        flashNotice(`R${row + 1}C${col + 1} updated to ${formatInr(nextAmount)}.`);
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
      flashNotice(!allVerified ? 'All cells verified.' : 'All cells unverified.');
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
      flashNotice('Cleared all amounts and checks.');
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

  function handleExportCsv() {
    const headers = [
      'Row',
      ...Array.from({ length: colsCount }, (_, c) => `C${c + 1}`),
      'RowSum',
      'Verified',
    ];
    const lines = [headers.join(',')];

    for (let r = 0; r < rowsCount; r += 1) {
      const cells = matrix[r].map((cell) => `${cell.amount}${cell.verified ? ' (✓)' : ''}`);
      lines.push(
        [`R${r + 1}`, ...cells, stats.rowSums[r], `${stats.rowVerifiedCounts[r]}/${colsCount}`].join(
          ','
        )
      );
    }
    lines.push(['ColSum', ...stats.colSums, stats.grandTotal, `${stats.verifiedCells}/${stats.totalCells}`].join(','));

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'eitherhub-gullak-10x7.csv';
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

  return (
    <div className="space-y-5">
      {/* Header + Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Digital Gullak
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            10×7 cash matrix with instant MongoDB auto-save and verification logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            onClick={() => handleToggleNag({ nagEnabled: !(gullak?.nagEnabled !== false) })}
            disabled={saving || !gullak}
            title="Toggle Discord Nag Mode (21:00–22:30 IST)"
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
              Grand Total
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-ink">
              {formatInr(stats.grandTotal)}
            </span>
          </div>

          <div className="surface-subtle px-4 py-3">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Filled Cells
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-ink">
              {stats.filledCells} / {stats.totalCells}
            </span>
          </div>

          <div className="surface-subtle px-4 py-3">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Verified Cells
            </span>
            <span className="tabular-nums-mono mt-1 block text-xl font-bold text-success-light">
              {stats.verifiedCells} / {stats.totalCells}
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

        {/* 4 Milestone Checkpoints (₹5K, ₹10K, ₹15K, ₹20K) */}
        {(() => {
          const nextMilestone = MILESTONES.find((m) => stats.verifiedAmount < m.amount) || null;
          const toNext = nextMilestone ? Math.max(0, nextMilestone.amount - stats.verifiedAmount) : 0;
          return (
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-0.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Milestones:
                </span>
                {MILESTONES.map((milestone) => {
                  const unlocked = stats.verifiedAmount >= milestone.amount;
                  return (
                    <span
                      key={milestone.amount}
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
                  : 'All milestones unlocked'}
              </span>
            </div>
          );
        })()}

        {/* Value Breakdown Pills + Bulk Actions */}
        <div className="flex flex-col gap-3 border-t border-line pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Breakdown:
            </span>
            {DENOMINATIONS.map((denom) => (
              <span
                key={denom}
                className="tabular-nums-mono rounded-md border border-line bg-canvas px-2.5 py-1 text-xs text-ink"
              >
                ₹{denom} <span className="text-ink-muted">× {stats.denomCounts[denom]}</span>
              </span>
            ))}
          </div>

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

            {confirmAction === 'reset' ? (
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

      {/* Matrix Area: Table Grid vs Row Focus */}
      {viewMode === 'grid' ? (
        <section className="surface-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              10×7 Matrix {verifyMode ? '· Tap cell to verify' : '· Tap cell to edit amount'}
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
                            onToggleVerify={handleToggleVerify}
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
                {verifyMode ? 'Tap cell to verify' : 'Tap cell to edit amount'}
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
                  onToggleVerify={handleToggleVerify}
                  onStartEdit={(row, col) => setEditingCell({ row, col })}
                  onSaveAmount={handleSaveAmount}
                  onCancelEdit={() => setEditingCell(null)}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Completion / Verification Logs Modal */}
      {logsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLogsOpen(false)}
        >
          <div
            className="surface-panel flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden"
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
                <div className="space-y-2">
                  {gullak.logs.map((log, idx) => (
                    <div
                      key={`${log.timestamp}-${idx}`}
                      className="surface-subtle flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums-mono font-bold text-ink">
                            {log.cellKey}
                          </span>
                          <span className="rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink">
                            {formatActionLabel(log.action)}
                          </span>
                          <span className="tabular-nums-mono font-semibold text-success-light">
                            {formatInr(log.amount)}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-ink-muted">
                        {log.timestamp ? new Date(log.timestamp).toLocaleString('en-IN') : '—'}
                      </span>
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
