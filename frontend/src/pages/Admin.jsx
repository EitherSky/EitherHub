import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import { api } from '../api.js';

const SESSION_KEY = 'eitherhub_admin_key';

function fmtDisplay(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function typeBadgeClass(type) {
  if (type === 'I2C') return 'border-sage/30 bg-sage/10 text-sage-light';
  if (type === 'C2I') return 'border-accent/35 bg-accent/10 text-accent-hover';
  return 'border-line bg-elevated text-ink';
}

export default function Admin() {
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const adminKeyRef = useRef(adminKey);
  const [keyInput, setKeyInput] = useState('');
  const [authChecking, setAuthChecking] = useState(Boolean(sessionStorage.getItem(SESSION_KEY)));
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    adminKeyRef.current = adminKey;
  }, [adminKey]);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Rates state
  const [ratesForm, setRatesForm] = useState({
    i2cRate: '105',
    c2iRate: '102',
    c2cFeePercent: '6',
    baseMarketRate: '94',
  });
  const [savingRates, setSavingRates] = useState(false);

  // Stats / Vouch state
  const [stats, setStats] = useState({ followCount: 0, vouchCount: 0 });
  const [customVouch, setCustomVouch] = useState('');
  const [updatingVouch, setUpdatingVouch] = useState(false);

  // Log trade form
  const [tradeForm, setTradeForm] = useState({
    type: 'I2C',
    fromCurrency: 'INR',
    toCurrency: 'LTC',
    inputAmount: '',
    outputAmount: '',
    rateUsed: '105',
    note: '',
  });
  const [creatingTrade, setCreatingTrade] = useState(false);

  // Trades list
  const [trades, setTrades] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [deletingId, setDeletingId] = useState('');

  // SMM Provider Balance state
  const [smmBalance, setSmmBalance] = useState(null);
  const [loadingSmmBalance, setLoadingSmmBalance] = useState(false);
  const [smmBalanceError, setSmmBalanceError] = useState('');

  function flashNotice(message) {
    setNotice(message);
    setTimeout(() => setNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  function handleLogout(message = '') {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminKey('');
    setIsAuthenticated(false);
    setKeyInput('');
    setSmmBalance(null);
    setSmmBalanceError('');
    if (message) setError(message);
  }

  const handleUnauthorized = useCallback((err) => {
    if (err?.status === 401) {
      handleLogout('Your admin key was rejected or expired. Please sign in again.');
      return true;
    }
    return false;
  }, []);

  const loadSmmBalance = useCallback(
    async (activeKey) => {
      const key = activeKey || adminKeyRef.current;
      if (!key) return;
      setLoadingSmmBalance(true);
      setSmmBalanceError('');
      try {
        const data = await api.getSmmBalance(key);
        setSmmBalance(data);
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setSmmBalanceError(err.message);
        }
      } finally {
        setLoadingSmmBalance(false);
      }
    },
    [handleUnauthorized]
  );

  const loadDashboard = useCallback(
    async (activeKey) => {
      setLoadingData(true);
      setError('');
      const keyToUse = activeKey || adminKeyRef.current;
      if (keyToUse) {
        loadSmmBalance(keyToUse);
      }
      try {
        const [statsData, tradeData] = await Promise.all([
          api.getStats(),
          api.getTrades({ limit: 100 }),
        ]);
        setStats({
          followCount: statsData.followCount ?? 0,
          vouchCount: statsData.vouchCount ?? 0,
        });
        setCustomVouch(String(statsData.vouchCount ?? 0));
        setRatesForm({
          i2cRate: String(statsData.i2cRate ?? 105),
          c2iRate: String(statsData.c2iRate ?? 102),
          c2cFeePercent: String(statsData.c2cFeePercent ?? 6),
          baseMarketRate: String(statsData.baseMarketRate ?? 94),
        });
        setTrades(tradeData);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingData(false);
      }
    },
    [loadSmmBalance]
  );

  // Verify any saved sessionStorage key on mount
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
          loadDashboard(saved);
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
  }, [loadDashboard]);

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
      flashNotice('Authenticated successfully.');
      loadDashboard(trimmed);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthChecking(false);
    }
  }

  async function handleSaveRates(e) {
    e.preventDefault();
    setSavingRates(true);
    setError('');
    try {
      const updated = await api.updateRates(adminKey, {
        i2cRate: Number(ratesForm.i2cRate),
        c2iRate: Number(ratesForm.c2iRate),
        c2cFeePercent: Number(ratesForm.c2cFeePercent),
        baseMarketRate: Number(ratesForm.baseMarketRate),
      });
      setRatesForm({
        i2cRate: String(updated.i2cRate),
        c2iRate: String(updated.c2iRate),
        c2cFeePercent: String(updated.c2cFeePercent),
        baseMarketRate: String(updated.baseMarketRate),
      });
      flashNotice('Exchange rates updated.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSavingRates(false);
    }
  }

  async function handleIncrementVouch() {
    setUpdatingVouch(true);
    setError('');
    try {
      const updated = await api.updateVouch(adminKey, { delta: 1 });
      setStats((prev) => ({ ...prev, vouchCount: updated.vouchCount }));
      setCustomVouch(String(updated.vouchCount));
      flashNotice('Vouch count incremented (+1).');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setUpdatingVouch(false);
    }
  }

  async function handleSetCustomVouch(e) {
    e.preventDefault();
    const parsed = Number(customVouch);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError('Custom vouch count must be a non-negative integer.');
      return;
    }

    setUpdatingVouch(true);
    setError('');
    try {
      const updated = await api.updateVouch(adminKey, { vouchCount: parsed });
      setStats((prev) => ({ ...prev, vouchCount: updated.vouchCount }));
      setCustomVouch(String(updated.vouchCount));
      flashNotice(`Vouch count set to ${updated.vouchCount}.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setUpdatingVouch(false);
    }
  }

  function handleTradeTypeChange(nextType) {
    if (nextType === 'I2C') {
      setTradeForm((prev) => ({
        ...prev,
        type: 'I2C',
        fromCurrency: 'INR',
        toCurrency: 'LTC',
        rateUsed: ratesForm.i2cRate,
      }));
    } else if (nextType === 'C2I') {
      setTradeForm((prev) => ({
        ...prev,
        type: 'C2I',
        fromCurrency: 'LTC',
        toCurrency: 'INR',
        rateUsed: ratesForm.c2iRate,
      }));
    } else {
      setTradeForm((prev) => ({
        ...prev,
        type: 'C2C',
        fromCurrency: 'LTC',
        toCurrency: 'USDT',
        rateUsed: ratesForm.c2cFeePercent,
      }));
    }
  }

  async function handleCreateTrade(e) {
    e.preventDefault();
    setCreatingTrade(true);
    setError('');
    try {
      const created = await api.createTrade(adminKey, {
        type: tradeForm.type,
        fromCurrency: tradeForm.fromCurrency,
        toCurrency: tradeForm.toCurrency,
        inputAmount: Number(tradeForm.inputAmount),
        outputAmount: Number(tradeForm.outputAmount),
        rateUsed: Number(tradeForm.rateUsed),
        note: tradeForm.note,
      });
      setTrades((prev) => [created, ...prev]);
      setTradeForm((prev) => ({
        ...prev,
        inputAmount: '',
        outputAmount: '',
        note: '',
      }));
      flashNotice('Trade logged successfully.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setCreatingTrade(false);
    }
  }

  async function handleDeleteTrade(id) {
    setDeletingId(id);
    setError('');
    try {
      await api.deleteTrade(adminKey, id);
      setTrades((prev) => prev.filter((item) => item._id !== id));
      setConfirmDeleteId('');
      flashNotice('Trade deleted.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setDeletingId('');
    }
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="surface-panel p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-canvas text-accent">
            <KeyRound size={22} />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-ink">Admin Console</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Enter your <code className="rounded border border-line bg-elevated px-1.5 py-0.5 text-xs text-ink">ADMIN_KEY</code> to
            manage exchange rates, vouches, and trades. Stored in sessionStorage only.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-terracotta/35 bg-terracotta/10 px-3.5 py-2.5 text-xs text-terracotta-light">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-key-input" className="mb-1.5 block text-xs font-medium text-ink-muted">
                Admin Key
              </label>
              <input
                id="admin-key-input"
                type="password"
                autoComplete="current-password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Enter ADMIN_KEY"
                className="field-input"
                required
              />
            </div>
            <button id="admin-login-btn" type="submit" disabled={authChecking} className="btn-primary w-full">
              <ShieldCheck size={17} />
              <span>{authChecking ? 'Verifying…' : 'Unlock Admin Console'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Admin Console</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Authenticated via <code className="rounded border border-line bg-elevated px-1.5 py-0.5 text-xs text-ink">x-admin-key</code>.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => loadDashboard()} className="btn-secondary">
            <RefreshCw size={15} className={loadingData || loadingSmmBalance ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button id="admin-logout-btn" type="button" onClick={() => handleLogout()} className="btn-secondary">
            <LogOut size={15} />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-sage/30 bg-sage/10 px-4 py-3 text-sm text-sage-light">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-terracotta/35 bg-terracotta/10 px-4 py-3 text-sm text-terracotta-light">
          {error}
        </div>
      )}

      {/* SMM Provider Balance */}
      <section className="surface-panel flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-accent">
            <Wallet size={18} />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              SMM Provider Balance
            </p>
            {smmBalanceError ? (
              <p className="mt-0.5 text-xs text-terracotta-light">{smmBalanceError}</p>
            ) : (
              <p className="tabular-nums-mono mt-0.5 text-2xl font-bold text-ink">
                {loadingSmmBalance && !smmBalance
                  ? '…'
                  : smmBalance
                  ? `${smmBalance.balance} `
                  : '—'}
                {smmBalance?.currency && (
                  <span className="text-sm font-medium text-accent">{smmBalance.currency}</span>
                )}
              </p>
            )}
          </div>
        </div>

        <button
          id="admin-refresh-smm-balance-btn"
          type="button"
          onClick={() => loadSmmBalance()}
          disabled={loadingSmmBalance}
          className="btn-secondary self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loadingSmmBalance ? 'animate-spin' : ''} />
          <span>{loadingSmmBalance ? 'Checking…' : 'Check Balance'}</span>
        </button>
      </section>

      {/* Rate Editor & Vouch Manager */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-panel p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Rate Editor</h2>
          <p className="mt-1 text-xs text-ink-muted">Updates apply immediately across the Exchange calculator.</p>

          <form onSubmit={handleSaveRates} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rate-i2c" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  I2C Rate (₹ / $1)
                </label>
                <input
                  id="rate-i2c"
                  type="number"
                  step="any"
                  min="0.01"
                  value={ratesForm.i2cRate}
                  onChange={(e) => setRatesForm((p) => ({ ...p, i2cRate: e.target.value }))}
                  className="field-input tabular-nums-mono"
                  required
                />
              </div>

              <div>
                <label htmlFor="rate-c2i" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  C2I Rate (₹ / $1)
                </label>
                <input
                  id="rate-c2i"
                  type="number"
                  step="any"
                  min="0.01"
                  value={ratesForm.c2iRate}
                  onChange={(e) => setRatesForm((p) => ({ ...p, c2iRate: e.target.value }))}
                  className="field-input tabular-nums-mono"
                  required
                />
              </div>

              <div>
                <label htmlFor="rate-fee" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  C2C Fee (%)
                </label>
                <input
                  id="rate-fee"
                  type="number"
                  step="any"
                  min="0"
                  max="99.99"
                  value={ratesForm.c2cFeePercent}
                  onChange={(e) => setRatesForm((p) => ({ ...p, c2cFeePercent: e.target.value }))}
                  className="field-input tabular-nums-mono"
                  required
                />
              </div>

              <div>
                <label htmlFor="rate-base" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  Base Market Rate (₹ / $1)
                </label>
                <input
                  id="rate-base"
                  type="number"
                  step="any"
                  min="0.01"
                  value={ratesForm.baseMarketRate}
                  onChange={(e) => setRatesForm((p) => ({ ...p, baseMarketRate: e.target.value }))}
                  className="field-input tabular-nums-mono"
                  required
                />
              </div>
            </div>

            <button id="save-rates-btn" type="submit" disabled={savingRates} className="btn-primary">
              <Save size={16} />
              <span>{savingRates ? 'Saving…' : 'Save Rates'}</span>
            </button>
          </form>
        </section>

        <section className="surface-panel flex flex-col justify-between p-5 sm:p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">Vouches &amp; Followers</h2>
              <Award size={20} className="text-accent" />
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Increment vouches by 1 or override with an exact count.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="surface-subtle p-4">
                <span className="text-xs text-ink-muted">Current Vouches</span>
                <p className="tabular-nums-mono mt-1 text-3xl font-bold text-ink">
                  {stats.vouchCount}
                </p>
              </div>
              <div className="surface-subtle p-4">
                <span className="text-xs text-ink-muted">Followers</span>
                <p className="tabular-nums-mono mt-1 text-3xl font-bold text-accent">
                  {stats.followCount}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <button
              id="admin-plus-vouch-btn"
              type="button"
              onClick={handleIncrementVouch}
              disabled={updatingVouch}
              className="btn-primary w-full"
            >
              <Plus size={17} />
              <span>{updatingVouch ? 'Updating…' : '+1 Vouch'}</span>
            </button>

            <form onSubmit={handleSetCustomVouch} className="flex gap-2">
              <input
                id="custom-vouch-input"
                type="number"
                min="0"
                step="1"
                value={customVouch}
                onChange={(e) => setCustomVouch(e.target.value)}
                placeholder="Custom vouch count"
                className="field-input tabular-nums-mono"
                required
              />
              <button type="submit" disabled={updatingVouch} className="btn-secondary shrink-0">
                Set Count
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* Log New Trade Form */}
      <section className="surface-panel p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Log New Trade</h2>
        <p className="mt-1 text-xs text-ink-muted">Record a completed trade into MongoDB history.</p>

        <form onSubmit={handleCreateTrade} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="trade-type" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Trade Type
            </label>
            <select
              id="trade-type"
              value={tradeForm.type}
              onChange={(e) => handleTradeTypeChange(e.target.value)}
              className="field-input"
            >
              <option value="I2C" className="bg-surface text-ink">
                I2C (INR → Crypto)
              </option>
              <option value="C2I" className="bg-surface text-ink">
                C2I (Crypto → INR)
              </option>
              <option value="C2C" className="bg-surface text-ink">
                C2C (Crypto → Crypto)
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="trade-from" className="mb-1.5 block text-xs font-medium text-ink-muted">
              From Currency
            </label>
            <input
              id="trade-from"
              type="text"
              value={tradeForm.fromCurrency}
              onChange={(e) => setTradeForm((p) => ({ ...p, fromCurrency: e.target.value.toUpperCase() }))}
              placeholder="INR / LTC / USDT"
              className="field-input uppercase"
              required
            />
          </div>

          <div>
            <label htmlFor="trade-to" className="mb-1.5 block text-xs font-medium text-ink-muted">
              To Currency
            </label>
            <input
              id="trade-to"
              type="text"
              value={tradeForm.toCurrency}
              onChange={(e) => setTradeForm((p) => ({ ...p, toCurrency: e.target.value.toUpperCase() }))}
              placeholder="LTC / USDT / INR"
              className="field-input uppercase"
              required
            />
          </div>

          <div>
            <label htmlFor="trade-input-amt" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Input Amount
            </label>
            <input
              id="trade-input-amt"
              type="number"
              step="any"
              min="0"
              value={tradeForm.inputAmount}
              onChange={(e) => setTradeForm((p) => ({ ...p, inputAmount: e.target.value }))}
              placeholder="10500"
              className="field-input tabular-nums-mono"
              required
            />
          </div>

          <div>
            <label htmlFor="trade-output-amt" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Output Amount
            </label>
            <input
              id="trade-output-amt"
              type="number"
              step="any"
              min="0"
              value={tradeForm.outputAmount}
              onChange={(e) => setTradeForm((p) => ({ ...p, outputAmount: e.target.value }))}
              placeholder="100"
              className="field-input tabular-nums-mono"
              required
            />
          </div>

          <div>
            <label htmlFor="trade-rate-used" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Rate / Fee Used
            </label>
            <input
              id="trade-rate-used"
              type="number"
              step="any"
              min="0"
              value={tradeForm.rateUsed}
              onChange={(e) => setTradeForm((p) => ({ ...p, rateUsed: e.target.value }))}
              placeholder="105"
              className="field-input tabular-nums-mono"
              required
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="trade-note" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Note (optional)
            </label>
            <input
              id="trade-note"
              type="text"
              maxLength={500}
              value={tradeForm.note}
              onChange={(e) => setTradeForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="e.g. Discord ticket #42 — fast release"
              className="field-input"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <button id="log-trade-btn" type="submit" disabled={creatingTrade} className="btn-primary">
              <Plus size={16} />
              <span>{creatingTrade ? 'Logging…' : 'Log Trade'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Manage Trades Table */}
      <section className="surface-panel overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold text-ink">Manage Trades</h2>
          <p className="text-xs text-ink-muted">
            Showing {trades.length} logged {trades.length === 1 ? 'trade' : 'trades'}.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Sent</th>
                <th className="px-5 py-3">Received</th>
                <th className="px-5 py-3">Rate</th>
                <th className="px-5 py-3">Note</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            {trades.length > 0 && (
              <tbody className="divide-y divide-line">
                {trades.map((trade) => (
                  <tr key={trade._id} className="transition-colors hover:bg-elevated">
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${typeBadgeClass(
                          trade.type
                        )}`}
                      >
                        {trade.type}
                      </span>
                    </td>
                    <td className="tabular-nums-mono px-5 py-3.5 text-ink">
                      {fmtDisplay(trade.inputAmount)}{' '}
                      <span className="text-ink-muted">{trade.fromCurrency}</span>
                    </td>
                    <td className="tabular-nums-mono px-5 py-3.5 text-accent-hover">
                      {fmtDisplay(trade.outputAmount)}{' '}
                      <span className="text-accent/80">{trade.toCurrency}</span>
                    </td>
                    <td className="tabular-nums-mono px-5 py-3.5 text-ink">
                      {trade.rateUsed}
                    </td>
                    <td className="max-w-[180px] truncate px-5 py-3.5 text-ink-muted" title={trade.note || ''}>
                      {trade.note || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">
                      {trade.createdAt ? new Date(trade.createdAt).toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {confirmDeleteId === trade._id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteTrade(trade._id)}
                            disabled={deletingId === trade._id}
                            className="btn-danger"
                          >
                            {deletingId === trade._id ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId('')}
                            className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(trade._id)}
                          className="btn-danger"
                        >
                          <Trash2 size={13} />
                          <span>Delete</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
        {trades.length === 0 && (
          <div className="px-5 py-8 text-center text-sm text-ink-muted">
            {loadingData
              ? 'Loading trades…'
              : 'No trades logged yet. Use the form above to record your first trade.'}
          </div>
        )}
      </section>
    </div>
  );
}
