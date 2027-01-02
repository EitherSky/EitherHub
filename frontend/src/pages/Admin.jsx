import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  IndianRupee,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';

const SESSION_KEY = 'eitherhub_admin_key';
const DEFAULT_NAG_MESSAGE_TEMPLATE =
  "🔔 **Digital Gullak Reminder** — Today's deposit is still pending!\nNext cell: **{cell}** (₹{amount})\nVerify now: {url}";
const DEFAULT_DEPOSIT_MESSAGE_TEMPLATE =
  '✅ **Gullak Deposit Verified — {day}**\nAmount Paid: **{amount}**\nMethod: **{method}** (Ref: `{ref}`)\nProgress: **{done} / {total}** · **{saved} / {goal}**\nTime: {time}';

const DEFAULT_FEATURED_RATES = [
  { key: 'followers', label: 'Instagram Followers', rate: 57 },
  { key: 'comments', label: 'Instagram Comments', rate: 62 },
  { key: 'likes', label: 'Instagram Likes', rate: 58 },
  { key: 'reach', label: 'Instagram Reach', rate: 11 },
  { key: 'views', label: 'Instagram Views', rate: 4 },
  { key: 'reposts', label: 'Instagram Reposts', rate: 53 },
  { key: 'shares', label: 'Instagram Shares', rate: 3 },
];

function createUniqueFeaturedKey(label, existingRates) {
  const existingKeys = new Set(existingRates.map((item) => item.key));
  const rawSlug = String(label || '')
    .toLowerCase()
    .replace(/^instagram\s+/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34);
  const base = rawSlug || `service-${Date.now().toString(36).slice(-6)}`;
  if (!existingKeys.has(base)) return base;

  let suffix = 2;
  while (existingKeys.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`.slice(0, 40);
}

export default function Admin() {
  const cache = useDataCache();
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

  // Exchange rates state
  const [ratesForm, setRatesForm] = useState({
    i2cRate: '105',
    c2iRate: '102',
    c2cFeePercent: '6',
    baseMarketRate: '94',
  });
  const [loadingRates, setLoadingRates] = useState(false);
  const [savingRates, setSavingRates] = useState(false);

  // SMM Provider Balance state
  const [smmBalance, setSmmBalance] = useState(null);
  const [loadingSmmBalance, setLoadingSmmBalance] = useState(false);
  const [smmBalanceError, setSmmBalanceError] = useState('');

  // Gullak Reminder Settings state
  const [gullakForm, setGullakForm] = useState({
    discordWebhookUrl: '',
    discordWebhookConfigured: false,
    discordUserId: '',
    nagEnabled: true,
    nagStartTime: '21:00',
    nagEndTime: '22:30',
    nagIntervalMinutes: '5',
    nagMessageTemplate: DEFAULT_NAG_MESSAGE_TEMPLATE,
    depositMessageTemplate: DEFAULT_DEPOSIT_MESSAGE_TEMPLATE,
  });
  const [loadingGullakSettings, setLoadingGullakSettings] = useState(false);
  const [savingGullakSettings, setSavingGullakSettings] = useState(false);
  const [testingGullakPing, setTestingGullakPing] = useState(false);
  const [testingGullakDeposit, setTestingGullakDeposit] = useState(false);
  const [gullakNotice, setGullakNotice] = useState('');
  const [gullakError, setGullakError] = useState('');

  // Featured Instagram Rates state
  const [featuredRates, setFeaturedRates] = useState(() =>
    DEFAULT_FEATURED_RATES.map((item) => ({ ...item }))
  );
  const [loadingFeaturedRates, setLoadingFeaturedRates] = useState(false);
  const [savingFeaturedRates, setSavingFeaturedRates] = useState(false);
  const [featuredNotice, setFeaturedNotice] = useState('');
  const [featuredError, setFeaturedError] = useState('');
  const [editingFeaturedKey, setEditingFeaturedKey] = useState('');
  const [editFeaturedLabel, setEditFeaturedLabel] = useState('');
  const [editFeaturedRate, setEditFeaturedRate] = useState('');
  const [newFeaturedLabel, setNewFeaturedLabel] = useState('');
  const [newFeaturedRate, setNewFeaturedRate] = useState('');

  function flashNotice(message) {
    setNotice(message);
    setTimeout(() => setNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  function flashFeaturedNotice(message) {
    setFeaturedNotice(message);
    setTimeout(() => setFeaturedNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  function flashGullakNotice(message) {
    setGullakNotice(message);
    setTimeout(() => setGullakNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  function handleLogout(message = '') {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminKey('');
    setIsAuthenticated(false);
    setKeyInput('');
    setSmmBalance(null);
    setSmmBalanceError('');
    setFeaturedError('');
    setFeaturedNotice('');
    setEditingFeaturedKey('');
    setEditFeaturedLabel('');
    setEditFeaturedRate('');
    setNewFeaturedLabel('');
    setNewFeaturedRate('');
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

  const loadGullakSettings = useCallback(
    async (activeKey) => {
      const key = activeKey || adminKeyRef.current;
      if (!key) return;
      setLoadingGullakSettings(true);
      setGullakError('');
      try {
        const data = await api.getGullakSettings(key);
        const s = data?.settings;
        if (s) {
          setGullakForm({
            discordWebhookUrl: '',
            discordWebhookConfigured: Boolean(s.discordWebhookConfigured),
            discordUserId: s.discordUserId || '',
            nagEnabled: s.nagEnabled !== false,
            nagStartTime: s.nagStartTime || '21:00',
            nagEndTime: s.nagEndTime || '22:30',
            nagIntervalMinutes: String(s.nagIntervalMinutes || 5),
            nagMessageTemplate: s.nagMessageTemplate || DEFAULT_NAG_MESSAGE_TEMPLATE,
            depositMessageTemplate: s.depositMessageTemplate || DEFAULT_DEPOSIT_MESSAGE_TEMPLATE,
          });
        }
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setGullakError(err.message);
        }
      } finally {
        setLoadingGullakSettings(false);
      }
    },
    [handleUnauthorized]
  );

  async function handleSaveGullakSettings(e) {
    e.preventDefault();
    setSavingGullakSettings(true);
    setGullakError('');
    try {
      const data = await api.updateGullakSettings(adminKeyRef.current, {
        discordWebhookUrl: gullakForm.discordWebhookUrl.trim(),
        discordUserId: gullakForm.discordUserId.trim(),
        nagEnabled: gullakForm.nagEnabled,
        nagStartTime: gullakForm.nagStartTime,
        nagEndTime: gullakForm.nagEndTime,
        nagIntervalMinutes: Number(gullakForm.nagIntervalMinutes) || 5,
        nagMessageTemplate: gullakForm.nagMessageTemplate.trim() || DEFAULT_NAG_MESSAGE_TEMPLATE,
        depositMessageTemplate:
          gullakForm.depositMessageTemplate.trim() || DEFAULT_DEPOSIT_MESSAGE_TEMPLATE,
      });
      if (data?.settings) {
        setGullakForm({
          discordWebhookUrl: '',
          discordWebhookConfigured: Boolean(data.settings.discordWebhookConfigured),
          discordUserId: data.settings.discordUserId || '',
          nagEnabled: data.settings.nagEnabled !== false,
          nagStartTime: data.settings.nagStartTime || '21:00',
          nagEndTime: data.settings.nagEndTime || '22:30',
          nagIntervalMinutes: String(data.settings.nagIntervalMinutes || 5),
          nagMessageTemplate: data.settings.nagMessageTemplate || DEFAULT_NAG_MESSAGE_TEMPLATE,
          depositMessageTemplate:
            data.settings.depositMessageTemplate || DEFAULT_DEPOSIT_MESSAGE_TEMPLATE,
        });
      }
      flashGullakNotice('Gullak reminder settings saved.');
    } catch (err) {
      if (!handleUnauthorized(err)) setGullakError(err.message);
    } finally {
      setSavingGullakSettings(false);
    }
  }

  async function handleTestGullakPing() {
    setTestingGullakPing(true);
    setGullakError('');
    try {
      await api.testGullakReminder(adminKeyRef.current, {
        discordWebhookUrl: gullakForm.discordWebhookUrl.trim(),
        discordUserId: gullakForm.discordUserId.trim(),
        nagMessageTemplate: gullakForm.nagMessageTemplate.trim() || DEFAULT_NAG_MESSAGE_TEMPLATE,
      });
      flashGullakNotice('Test reminder ping sent to Discord.');
    } catch (err) {
      if (!handleUnauthorized(err)) setGullakError(err.message);
    } finally {
      setTestingGullakPing(false);
    }
  }

  async function handleTestGullakDeposit() {
    setTestingGullakDeposit(true);
    setGullakError('');
    try {
      await api.testGullakDeposit(adminKeyRef.current, {
        discordWebhookUrl: gullakForm.discordWebhookUrl.trim(),
        depositMessageTemplate:
          gullakForm.depositMessageTemplate.trim() || DEFAULT_DEPOSIT_MESSAGE_TEMPLATE,
      });
      flashGullakNotice('Test deposit notification sent to Discord.');
    } catch (err) {
      if (!handleUnauthorized(err)) setGullakError(err.message);
    } finally {
      setTestingGullakDeposit(false);
    }
  }

  const loadFeaturedRates = useCallback(async () => {
    setLoadingFeaturedRates(true);
    setFeaturedError('');
    try {
      const data = await api.getSmmFeaturedRates();
      const list =
        Array.isArray(data?.rates) && data.rates.length > 0
          ? data.rates
          : DEFAULT_FEATURED_RATES;
      setFeaturedRates(
        list.map((item) => ({ key: item.key, label: item.label, rate: Number(item.rate) }))
      );
    } catch (err) {
      setFeaturedError(err.message);
    } finally {
      setLoadingFeaturedRates(false);
    }
  }, []);

  async function persistFeaturedRates(nextRates, successMessage) {
    setSavingFeaturedRates(true);
    setFeaturedError('');
    try {
      const updated = await api.updateSmmFeaturedRates(adminKeyRef.current, nextRates);
      const nextList = Array.isArray(updated?.rates) ? updated.rates : nextRates;
      setFeaturedRates(
        nextList.map((item) => ({ key: item.key, label: item.label, rate: Number(item.rate) }))
      );
      cache.invalidate('smmFeaturedRates');
      cache.setSmmFeaturedRates(nextList);
      flashFeaturedNotice(successMessage);
      return true;
    } catch (err) {
      if (!handleUnauthorized(err)) setFeaturedError(err.message);
      return false;
    } finally {
      setSavingFeaturedRates(false);
    }
  }

  function handleStartEditFeatured(item) {
    setFeaturedError('');
    setEditingFeaturedKey(item.key);
    setEditFeaturedLabel(item.label);
    setEditFeaturedRate(String(item.rate));
  }

  function handleCancelEditFeatured() {
    setEditingFeaturedKey('');
    setEditFeaturedLabel('');
    setEditFeaturedRate('');
  }

  async function handleSaveEditFeatured(e, key) {
    e.preventDefault();
    const label = editFeaturedLabel.trim();
    const parsedRate = Number(editFeaturedRate);
    if (!label || label.length > 80) {
      setFeaturedError('Service name must be between 1 and 80 characters.');
      return;
    }
    if (editFeaturedRate === '' || !Number.isFinite(parsedRate) || parsedRate < 0) {
      setFeaturedError('Rate must be a non-negative number.');
      return;
    }

    const nextRates = featuredRates.map((item) =>
      item.key === key ? { key: item.key, label, rate: Number(parsedRate.toFixed(4)) } : item
    );
    const saved = await persistFeaturedRates(
      nextRates,
      `Saved "${label}" (₹${Number(parsedRate.toFixed(4))} / 1K).`
    );
    if (saved) {
      handleCancelEditFeatured();
    }
  }

  async function handleAddFeaturedRate(e) {
    e.preventDefault();
    const label = newFeaturedLabel.trim();
    const parsedRate = Number(newFeaturedRate);
    if (!label || label.length > 80) {
      setFeaturedError('Service name must be between 1 and 80 characters.');
      return;
    }
    if (newFeaturedRate === '' || !Number.isFinite(parsedRate) || parsedRate < 0) {
      setFeaturedError('Rate must be a non-negative number.');
      return;
    }
    if (featuredRates.length >= 50) {
      setFeaturedError('A maximum of 50 featured services is supported.');
      return;
    }

    const key = createUniqueFeaturedKey(label, featuredRates);
    const nextRates = [
      ...featuredRates,
      { key, label, rate: Number(parsedRate.toFixed(4)) },
    ];
    const saved = await persistFeaturedRates(
      nextRates,
      `Added "${label}" (₹${Number(parsedRate.toFixed(4))} / 1K).`
    );
    if (saved) {
      setNewFeaturedLabel('');
      setNewFeaturedRate('');
    }
  }

  async function handleDeleteFeaturedRate(item) {
    if (featuredRates.length <= 1) {
      setFeaturedError('Keep at least one featured service.');
      return;
    }

    const nextRates = featuredRates.filter((entry) => entry.key !== item.key);
    const saved = await persistFeaturedRates(nextRates, `Removed "${item.label}".`);
    if (saved && editingFeaturedKey === item.key) {
      handleCancelEditFeatured();
    }
  }

  const loadDashboard = useCallback(
    async (activeKey) => {
      setLoadingRates(true);
      setError('');
      const keyToUse = activeKey || adminKeyRef.current;
      if (keyToUse) {
        loadSmmBalance(keyToUse);
        loadGullakSettings(keyToUse);
      }
      loadFeaturedRates();
      try {
        const rateData = await api.getRates();
        setRatesForm({
          i2cRate: String(rateData.i2cRate ?? 105),
          c2iRate: String(rateData.c2iRate ?? 102),
          c2cFeePercent: String(rateData.c2cFeePercent ?? 6),
          baseMarketRate: String(rateData.baseMarketRate ?? 94),
        });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingRates(false);
      }
    },
    [loadSmmBalance, loadGullakSettings, loadFeaturedRates]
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
      cache.invalidate('rates');
      cache.setRates(updated);
      cache.invalidate('stats');
      flashNotice('Exchange rates updated.');
    } catch (err) {
      if (!handleUnauthorized(err)) setError(err.message);
    } finally {
      setSavingRates(false);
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
            Enter your{' '}
            <code className="rounded border border-line bg-elevated px-1.5 py-0.5 text-xs text-ink">
              ADMIN_KEY
            </code>{' '}
            to manage exchange rates, featured SMM rates, and provider balance. Stored in
            sessionStorage only.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-light">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-key-input"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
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
            <button
              id="admin-login-btn"
              type="submit"
              disabled={authChecking}
              className="btn-primary w-full"
            >
              <ShieldCheck size={17} />
              <span>{authChecking ? 'Verifying…' : 'Unlock Admin Console'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Authenticated via{' '}
            <code className="rounded border border-line bg-elevated px-1.5 py-0.5 text-xs text-ink">
              x-admin-key
            </code>
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/udhaar" className="btn-secondary">
            <IndianRupee size={15} />
            <span>Udhaar</span>
          </Link>
          <button type="button" onClick={() => loadDashboard()} className="btn-secondary">
            <RefreshCw size={15} />
            <span>
              {loadingRates || loadingSmmBalance || loadingFeaturedRates
                ? 'Refreshing…'
                : 'Refresh'}
            </span>
          </button>
          <button
            id="admin-logout-btn"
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
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success-light">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger-light">
          {error}
        </div>
      )}

      {/* 1. Exchange Rates & 3. SMM Provider Balance */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="surface-panel p-5 sm:p-6 lg:col-span-2">
          <h2 className="text-lg font-semibold text-ink">Exchange Rates</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Updates apply immediately across the Exchange calculator.
          </p>

          <form onSubmit={handleSaveRates} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="rate-i2c"
                  className="mb-1.5 block text-xs font-medium text-ink-muted"
                >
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
                <label
                  htmlFor="rate-c2i"
                  className="mb-1.5 block text-xs font-medium text-ink-muted"
                >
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
                <label
                  htmlFor="rate-fee"
                  className="mb-1.5 block text-xs font-medium text-ink-muted"
                >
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
                <label
                  htmlFor="rate-base"
                  className="mb-1.5 block text-xs font-medium text-ink-muted"
                >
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

            <button
              id="save-rates-btn"
              type="submit"
              disabled={savingRates || loadingRates}
              className="btn-primary"
            >
              <Save size={16} />
              <span>{savingRates ? 'Saving…' : 'Save Rates'}</span>
            </button>
          </form>
        </section>

        <section className="surface-panel flex flex-col justify-between gap-4 p-5 sm:p-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                SMM Provider Balance
              </p>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-accent">
                <Wallet size={17} />
              </div>
            </div>

            {smmBalanceError ? (
              <p className="text-xs leading-relaxed text-danger-light">{smmBalanceError}</p>
            ) : (
              <div>
                <p className="tabular-nums-mono text-3xl font-bold text-ink">
                  {loadingSmmBalance && !smmBalance
                    ? '…'
                    : smmBalance
                    ? `${smmBalance.balance} `
                    : '—'}
                  {smmBalance?.currency && (
                    <span className="text-sm font-medium text-accent">{smmBalance.currency}</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-ink-muted">Live EasySmmPanel account balance.</p>
              </div>
            )}
          </div>

          <button
            id="admin-refresh-smm-balance-btn"
            type="button"
            onClick={() => loadSmmBalance()}
            disabled={loadingSmmBalance}
            className="btn-secondary w-full"
          >
            <RefreshCw size={14} />
            <span>{loadingSmmBalance ? 'Checking…' : 'Check Balance'}</span>
          </button>
        </section>
      </div>

      {/* 2. Gullak Reminder Settings */}
      <section className="surface-panel p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-accent">
              <Bell size={17} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-ink">Gullak Reminder Settings</h2>
              <p className="text-xs text-ink-muted">
                Configure Discord webhook reminders for pending{' '}
                <code className="rounded border border-line bg-elevated px-1 py-0.5 text-[11px] text-ink">
                  /gullak
                </code>{' '}
                deposits and mismatches.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setGullakForm((p) => ({ ...p, nagEnabled: !p.nagEnabled }))}
            className={`self-start rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors sm:self-auto ${
              gullakForm.nagEnabled
                ? 'border-success/40 bg-success/10 text-success-light'
                : 'border-line bg-canvas text-ink-muted hover:text-ink'
            }`}
          >
            {gullakForm.nagEnabled ? 'Reminder: ON' : 'Reminder: OFF'}
          </button>
        </div>

        {gullakNotice && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs text-success-light">
            <CheckCircle2 size={15} />
            <span>{gullakNotice}</span>
          </div>
        )}

        {gullakError && (
          <div className="mt-4 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-light">
            {gullakError}
          </div>
        )}

        <form onSubmit={handleSaveGullakSettings} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_140px_140px_130px]">
            <div>
              <label
                htmlFor="gullak-webhook-url"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Discord Webhook URL
              </label>
              <input
                id="gullak-webhook-url"
                type="url"
                value={gullakForm.discordWebhookUrl}
                onChange={(e) =>
                  setGullakForm((p) => ({ ...p, discordWebhookUrl: e.target.value }))
                }
                placeholder={
                  gullakForm.discordWebhookConfigured
                    ? 'Webhook saved (leave blank to keep existing)'
                    : 'https://discord.com/api/webhooks/...'
                }
                className="field-input text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="gullak-start-time"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Start Time (IST)
              </label>
              <input
                id="gullak-start-time"
                type="time"
                required
                value={gullakForm.nagStartTime}
                onChange={(e) =>
                  setGullakForm((p) => ({ ...p, nagStartTime: e.target.value }))
                }
                className="field-input tabular-nums-mono text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="gullak-end-time"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                End Time (IST)
              </label>
              <input
                id="gullak-end-time"
                type="time"
                required
                value={gullakForm.nagEndTime}
                onChange={(e) =>
                  setGullakForm((p) => ({ ...p, nagEndTime: e.target.value }))
                }
                className="field-input tabular-nums-mono text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="gullak-interval-min"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Ping Interval (min)
              </label>
              <input
                id="gullak-interval-min"
                type="number"
                min={1}
                max={1440}
                required
                value={gullakForm.nagIntervalMinutes}
                onChange={(e) =>
                  setGullakForm((p) => ({ ...p, nagIntervalMinutes: e.target.value }))
                }
                className="field-input tabular-nums-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="gullak-discord-user-id"
              className="mb-1.5 block text-xs font-medium text-ink-muted"
            >
              Discord User ID (for real ping)
            </label>
            <input
              id="gullak-discord-user-id"
              type="text"
              inputMode="numeric"
              maxLength={32}
              value={gullakForm.discordUserId}
              onChange={(e) =>
                setGullakForm((p) => ({ ...p, discordUserId: e.target.value }))
              }
              placeholder="1130089558734803025"
              className="field-input tabular-nums-mono text-sm sm:max-w-sm"
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              Paste your Discord User ID so reminders @mention and notify you
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label
                htmlFor="gullak-message-template"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Reminder Message Template
              </label>
              <textarea
                id="gullak-message-template"
                rows={4}
                maxLength={1000}
                value={gullakForm.nagMessageTemplate}
                onChange={(e) =>
                  setGullakForm((p) => ({ ...p, nagMessageTemplate: e.target.value }))
                }
                placeholder={DEFAULT_NAG_MESSAGE_TEMPLATE}
                className="field-input resize-y text-sm"
              />
              <p className="mt-1 text-[11px] text-ink-muted">
                Placeholders: <code className="text-ink">{'{cell}'}</code>,{' '}
                <code className="text-ink">{'{amount}'}</code>,{' '}
                <code className="text-ink">{'{url}'}</code> · <code className="text-ink">@mention</code> is
                prepended automatically.
              </p>
              <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-line bg-canvas px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
                {`${
                  gullakForm.discordUserId.trim() ? `<@${gullakForm.discordUserId.trim()}> ` : ''
                }${(gullakForm.nagMessageTemplate.trim() || DEFAULT_NAG_MESSAGE_TEMPLATE)
                  .replace(/\{cell\}/gi, 'Day 2 (Jan 2)')
                  .replace(/\{amount\}/gi, '2')
                  .replace(/\{url\}/gi, 'https://eitherhub.vercel.app/gullak')}`}
              </pre>
            </div>

            <div>
              <label
                htmlFor="gullak-deposit-template"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Deposit Verified Message
              </label>
              <textarea
                id="gullak-deposit-template"
                rows={4}
                maxLength={1000}
                value={gullakForm.depositMessageTemplate}
                onChange={(e) =>
                  setGullakForm((p) => ({ ...p, depositMessageTemplate: e.target.value }))
                }
                placeholder={DEFAULT_DEPOSIT_MESSAGE_TEMPLATE}
                className="field-input resize-y text-sm"
              />
              <p className="mt-1 text-[11px] text-ink-muted">
                Placeholders: <code className="text-ink">{'{day}'}</code>,{' '}
                <code className="text-ink">{'{amount}'}</code>,{' '}
                <code className="text-ink">{'{method}'}</code>,{' '}
                <code className="text-ink">{'{ref}'}</code>,{' '}
                <code className="text-ink">{'{done}'}</code>,{' '}
                <code className="text-ink">{'{total}'}</code>,{' '}
                <code className="text-ink">{'{saved}'}</code>,{' '}
                <code className="text-ink">{'{goal}'}</code>,{' '}
                <code className="text-ink">{'{time}'}</code>
              </p>
              <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-line bg-canvas px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
                {(gullakForm.depositMessageTemplate.trim() || DEFAULT_DEPOSIT_MESSAGE_TEMPLATE)
                  .replace(/\{day\}/gi, 'Day 2 (Jan 2)')
                  .replace(/\{amount\}/gi, '₹2')
                  .replace(/\{method\}/gi, 'UPI')
                  .replace(/\{ref\}/gi, '009181742524')
                  .replace(/\{done\}/gi, '2')
                  .replace(/\{total\}/gi, '365')
                  .replace(/\{saved\}/gi, '₹3')
                  .replace(/\{goal\}/gi, '₹66,795')
                  .replace(/\{time\}/gi, '2 Jan 2027, 4:52 PM IST')}
              </pre>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              id="save-gullak-settings-btn"
              type="submit"
              disabled={savingGullakSettings || loadingGullakSettings}
              className="btn-primary"
            >
              <Save size={15} />
              <span>{savingGullakSettings ? 'Saving…' : 'Save Settings'}</span>
            </button>

            <button
              id="test-gullak-ping-btn"
              type="button"
              onClick={handleTestGullakPing}
              disabled={testingGullakPing || loadingGullakSettings}
              className="btn-secondary"
            >
              <Send size={15} />
              <span>{testingGullakPing ? 'Sending…' : 'Send Test Ping'}</span>
            </button>

            <button
              id="test-gullak-deposit-btn"
              type="button"
              onClick={handleTestGullakDeposit}
              disabled={testingGullakDeposit || loadingGullakSettings}
              className="btn-secondary"
            >
              <Send size={15} />
              <span>
                {testingGullakDeposit ? 'Sending…' : 'Send Test Deposit Notification'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. Featured Instagram Rates (₹ / 1K) */}
      <section className="surface-panel p-5 sm:p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Featured Instagram Rates (₹ / 1K)</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Displayed on{' '}
              <code className="rounded border border-line bg-elevated px-1 py-0.5 text-[11px] text-ink">
                /smm
              </code>
              . Edit inline, add, or remove services — synced live via MongoDB.
            </p>
          </div>
          <span className="tabular-nums-mono text-xs text-ink-muted">
            {loadingFeaturedRates
              ? 'Loading…'
              : `${featuredRates.length} ${featuredRates.length === 1 ? 'service' : 'services'}`}
          </span>
        </div>

        {featuredNotice && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success-light">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>{featuredNotice}</span>
          </div>
        )}

        {featuredError && (
          <div className="mt-3 rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger-light">
            {featuredError}
          </div>
        )}

        <div className="mt-4 space-y-2">
          {featuredRates.map((item) => {
            const isEditing = editingFeaturedKey === item.key;

            if (isEditing) {
              return (
                <form
                  key={item.key}
                  onSubmit={(e) => handleSaveEditFeatured(e, item.key)}
                  className="surface-subtle grid gap-2.5 border-accent/60 p-3 sm:grid-cols-[1fr_140px_auto] sm:items-center"
                >
                  <input
                    id={`edit-featured-label-${item.key}`}
                    type="text"
                    maxLength={80}
                    value={editFeaturedLabel}
                    onChange={(e) => setEditFeaturedLabel(e.target.value)}
                    placeholder="Service name"
                    aria-label="Edit service name"
                    className="field-input py-1.5 text-sm"
                    required
                  />
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted">
                      ₹
                    </span>
                    <input
                      id={`edit-featured-rate-${item.key}`}
                      type="number"
                      min="0"
                      step="any"
                      value={editFeaturedRate}
                      onChange={(e) => setEditFeaturedRate(e.target.value)}
                      placeholder="0"
                      aria-label={`Edit rate for ${item.label}`}
                      className="field-input tabular-nums-mono py-1.5 pl-7 pr-9 text-sm"
                      required
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-ink-muted">
                      /1K
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      id={`save-featured-${item.key}`}
                      type="submit"
                      disabled={savingFeaturedRates}
                      className="btn-primary flex-1 px-3 py-1.5 text-xs sm:flex-none"
                    >
                      <Save size={13} />
                      <span>{savingFeaturedRates ? 'Saving…' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelEditFeatured}
                      disabled={savingFeaturedRates}
                      title="Cancel edit"
                      aria-label="Cancel edit"
                      className="rounded-lg border border-line bg-surface p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink disabled:opacity-50"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={item.key}
                className="surface-subtle flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:justify-start">
                  <span className="truncate text-sm font-medium text-ink">{item.label}</span>
                  <span className="tabular-nums-mono shrink-0 rounded-md border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-ink">
                    ₹{item.rate}
                    <span className="ml-0.5 font-normal text-ink-muted">/1K</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    id={`edit-featured-btn-${item.key}`}
                    type="button"
                    onClick={() => handleStartEditFeatured(item)}
                    disabled={savingFeaturedRates || loadingFeaturedRates}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-elevated disabled:opacity-50"
                  >
                    <Pencil size={12} />
                    <span>Edit</span>
                  </button>
                  <button
                    id={`delete-featured-btn-${item.key}`}
                    type="button"
                    onClick={() => handleDeleteFeaturedRate(item)}
                    disabled={
                      savingFeaturedRates || loadingFeaturedRates || featuredRates.length <= 1
                    }
                    title={`Delete ${item.label}`}
                    aria-label={`Delete ${item.label}`}
                    className="rounded-md border border-danger/30 bg-danger/10 p-1.5 text-danger-light transition-colors hover:bg-danger/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddFeaturedRate}
          className="mt-4 grid gap-2.5 border-t border-line pt-4 sm:grid-cols-[1fr_160px_auto] sm:items-end"
        >
          <div>
            <label
              htmlFor="new-featured-label"
              className="mb-1.5 block text-xs font-medium text-ink-muted"
            >
              New Service Name
            </label>
            <input
              id="new-featured-label"
              type="text"
              maxLength={80}
              value={newFeaturedLabel}
              onChange={(e) => setNewFeaturedLabel(e.target.value)}
              placeholder="e.g. Instagram Story Views"
              className="field-input py-2 text-sm"
              required
            />
          </div>
          <div>
            <label
              htmlFor="new-featured-rate"
              className="mb-1.5 block text-xs font-medium text-ink-muted"
            >
              Rate (₹ / 1K)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted">
                ₹
              </span>
              <input
                id="new-featured-rate"
                type="number"
                min="0"
                step="any"
                value={newFeaturedRate}
                onChange={(e) => setNewFeaturedRate(e.target.value)}
                placeholder="15"
                className="field-input tabular-nums-mono py-2 pl-7 pr-9 text-sm"
                required
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-ink-muted">
                /1K
              </span>
            </div>
          </div>
          <button
            id="add-featured-rate-btn"
            type="submit"
            disabled={savingFeaturedRates || loadingFeaturedRates}
            className="btn-primary shrink-0 py-2"
          >
            <Plus size={15} />
            <span>Add Service</span>
          </button>
        </form>
      </section>
    </div>
  );
}
