import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  IndianRupee,
  KeyRound,
  LogOut,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';

const SESSION_KEY = 'eitherhub_admin_key';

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

function fmtDisplay(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function typeBadgeClass(type) {
  if (type === 'I2C') return 'border-success/30 bg-success/10 text-success-light';
  if (type === 'C2I') return 'border-accent/35 bg-accent/10 text-accent-hover';
  return 'border-line bg-elevated text-ink';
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

  // SMM Pricing & Rates state
  const [smmMarkupInput, setSmmMarkupInput] = useState('20');
  const [smmCustomRates, setSmmCustomRates] = useState({});
  const [loadingSmmPricing, setLoadingSmmPricing] = useState(false);
  const [savingSmmPricing, setSavingSmmPricing] = useState(false);
  const [smmPricingNotice, setSmmPricingNotice] = useState('');
  const [smmPricingError, setSmmPricingError] = useState('');
  const [customRateServiceId, setCustomRateServiceId] = useState('');
  const [customRateValue, setCustomRateValue] = useState('');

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

  function flashSmmPricingNotice(message) {
    setSmmPricingNotice(message);
    setTimeout(() => setSmmPricingNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  function flashFeaturedNotice(message) {
    setFeaturedNotice(message);
    setTimeout(() => setFeaturedNotice((prev) => (prev === message ? '' : prev)), 3000);
  }

  function handleLogout(message = '') {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminKey('');
    setIsAuthenticated(false);
    setKeyInput('');
    setSmmBalance(null);
    setSmmBalanceError('');
    setSmmCustomRates({});
    setSmmPricingError('');
    setSmmPricingNotice('');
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

  const loadSmmPricing = useCallback(
    async (activeKey) => {
      const key = activeKey || adminKeyRef.current;
      if (!key) return;
      setLoadingSmmPricing(true);
      setSmmPricingError('');
      try {
        const data = await api.getSmmPricing(key);
        setSmmMarkupInput(String(data?.markupPercent ?? 20));
        setSmmCustomRates(data?.customRates && typeof data.customRates === 'object' ? data.customRates : {});
      } catch (err) {
        if (!handleUnauthorized(err)) {
          setSmmPricingError(err.message);
        }
      } finally {
        setLoadingSmmPricing(false);
      }
    },
    [handleUnauthorized]
  );

  async function handleSaveSmmMarkup(e) {
    e.preventDefault();
    const parsed = Number(smmMarkupInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
      setSmmPricingError('Global markup % must be a number between 0 and 1000.');
      return;
    }

    setSavingSmmPricing(true);
    setSmmPricingError('');
    try {
      const updated = await api.updateSmmPricing(adminKeyRef.current, { markupPercent: parsed });
      setSmmMarkupInput(String(updated.markupPercent));
      setSmmCustomRates(updated.customRates || {});
      cache.invalidate('smmServices');
      flashSmmPricingNotice(`Global markup saved (+${updated.markupPercent}%).`);
    } catch (err) {
      if (!handleUnauthorized(err)) setSmmPricingError(err.message);
    } finally {
      setSavingSmmPricing(false);
    }
  }

  async function handleSaveCustomRate(e) {
    e.preventDefault();
    const serviceId = String(customRateServiceId).trim();
    const rate = Number(customRateValue);
    if (!/^\d+$/.test(serviceId) || Number(serviceId) <= 0) {
      setSmmPricingError('Service ID must be a positive integer.');
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      setSmmPricingError('Custom rate per 1K must be a positive number.');
      return;
    }

    setSavingSmmPricing(true);
    setSmmPricingError('');
    try {
      const updated = await api.updateSmmPricing(adminKeyRef.current, {
        setCustomRate: { serviceId: Number(serviceId), rate },
      });
      setSmmMarkupInput(String(updated.markupPercent));
      setSmmCustomRates(updated.customRates || {});
      setCustomRateServiceId('');
      setCustomRateValue('');
      cache.invalidate('smmServices');
      flashSmmPricingNotice(`Custom rate saved for service #${serviceId}.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setSmmPricingError(err.message);
    } finally {
      setSavingSmmPricing(false);
    }
  }

  async function handleDeleteCustomRate(serviceId) {
    setSavingSmmPricing(true);
    setSmmPricingError('');
    try {
      const updated = await api.updateSmmPricing(adminKeyRef.current, {
        deleteCustomRate: Number(serviceId),
      });
      setSmmMarkupInput(String(updated.markupPercent));
      setSmmCustomRates(updated.customRates || {});
      cache.invalidate('smmServices');
      flashSmmPricingNotice(`Removed custom rate for service #${serviceId}.`);
    } catch (err) {
      if (!handleUnauthorized(err)) setSmmPricingError(err.message);
    } finally {
      setSavingSmmPricing(false);
    }
  }

  const loadFeaturedRates = useCallback(async () => {
    setLoadingFeaturedRates(true);
    setFeaturedError('');
    try {
      const data = await api.getSmmFeaturedRates();
      const list = Array.isArray(data?.rates) && data.rates.length > 0 ? data.rates : DEFAULT_FEATURED_RATES;
      setFeaturedRates(list.map((item) => ({ key: item.key, label: item.label, rate: Number(item.rate) })));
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
      setFeaturedRates(nextList.map((item) => ({ key: item.key, label: item.label, rate: Number(item.rate) })));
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
    const saved = await persistFeaturedRates(nextRates, `Saved "${label}" (₹${Number(parsedRate.toFixed(4))} / 1K).`);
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
    const saved = await persistFeaturedRates(nextRates, `Added "${label}" (₹${Number(parsedRate.toFixed(4))} / 1K).`);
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
      setLoadingData(true);
      setError('');
      const keyToUse = activeKey || adminKeyRef.current;
      if (keyToUse) {
        loadSmmBalance(keyToUse);
        loadSmmPricing(keyToUse);
      }
      loadFeaturedRates();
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
    [loadSmmBalance, loadSmmPricing, loadFeaturedRates]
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

  async function handleIncrementVouch() {
    setUpdatingVouch(true);
    setError('');
    try {
      const updated = await api.updateVouch(adminKey, { delta: 1 });
      setStats((prev) => ({ ...prev, vouchCount: updated.vouchCount }));
      setCustomVouch(String(updated.vouchCount));
      cache.invalidate('stats');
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
      cache.invalidate('stats');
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
      cache.invalidate('trades');
      cache.invalidate('stats');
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
      cache.invalidate('trades');
      cache.invalidate('stats');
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
            <div className="mt-4 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-light">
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
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/udhaar" className="btn-secondary">
            <IndianRupee size={15} />
            <span>Udhaar</span>
          </Link>
          <button type="button" onClick={() => loadDashboard()} className="btn-secondary">
            <RefreshCw size={15} />
            <span>{loadingData || loadingSmmBalance ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button id="admin-logout-btn" type="button" onClick={() => handleLogout()} className="btn-secondary">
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

      {/* Rate Editor & Vouch Manager */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-panel p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Exchange Rates</h2>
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

      {/* Featured Instagram Rates Editor */}
      <section className="surface-panel p-5 sm:p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Featured Instagram Rates (₹ / 1K)</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Displayed at the top of <code className="rounded border border-line bg-elevated px-1 py-0.5 text-[11px] text-ink">/smm</code>. Edit inline, add, or remove services — synced live via MongoDB.
            </p>
          </div>
          <span className="tabular-nums-mono text-xs text-ink-muted">
            {loadingFeaturedRates ? 'Loading…' : `${featuredRates.length} ${featuredRates.length === 1 ? 'service' : 'services'}`}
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

        {/* Inline Editable Service Rows */}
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
                    disabled={savingFeaturedRates || loadingFeaturedRates || featuredRates.length <= 1}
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

        {/* Add New Featured Service */}
        <form
          onSubmit={handleAddFeaturedRate}
          className="mt-4 grid gap-2.5 border-t border-line pt-4 sm:grid-cols-[1fr_160px_auto] sm:items-end"
        >
          <div>
            <label htmlFor="new-featured-label" className="mb-1.5 block text-xs font-medium text-ink-muted">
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
            <label htmlFor="new-featured-rate" className="mb-1.5 block text-xs font-medium text-ink-muted">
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

      {/* SMM Provider Balance & Pricing */}
      <div className="grid gap-6 lg:grid-cols-3">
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

        <section className="surface-panel p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">SMM Pricing &amp; Rates</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Public <code className="rounded border border-line bg-elevated px-1 py-0.5 text-[11px] text-ink">/smm</code> rates apply custom overrides first, then global markup %.
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-accent">
              <Percent size={17} />
            </div>
          </div>

          {smmPricingNotice && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success-light">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>{smmPricingNotice}</span>
            </div>
          )}

          {smmPricingError && (
            <div className="mt-3 rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger-light">
              {smmPricingError}
            </div>
          )}

          {/* Global Markup % */}
          <form onSubmit={handleSaveSmmMarkup} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 sm:max-w-[220px]">
              <label htmlFor="smm-markup-input" className="mb-1.5 block text-xs font-medium text-ink-muted">
                Global Markup (%)
              </label>
              <div className="relative">
                <input
                  id="smm-markup-input"
                  type="number"
                  step="any"
                  min="0"
                  max="1000"
                  value={smmMarkupInput}
                  onChange={(e) => setSmmMarkupInput(e.target.value)}
                  className="field-input tabular-nums-mono pr-8"
                  placeholder="20"
                  required
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted">
                  %
                </span>
              </div>
            </div>
            <button
              id="save-smm-markup-btn"
              type="submit"
              disabled={savingSmmPricing || loadingSmmPricing}
              className="btn-primary shrink-0"
            >
              <Save size={15} />
              <span>{savingSmmPricing ? 'Saving…' : 'Save Markup'}</span>
            </button>
          </form>

          {/* Custom Rate per 1K Override */}
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-2.5 text-xs font-medium text-ink-muted">
              Custom Rate Override per 1K
            </p>
            <form onSubmit={handleSaveCustomRate} className="grid gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
              <input
                id="smm-custom-service-id"
                type="number"
                min="1"
                step="1"
                value={customRateServiceId}
                onChange={(e) => setCustomRateServiceId(e.target.value)}
                placeholder="Service ID"
                className="field-input tabular-nums-mono py-2 text-sm"
                required
              />
              <input
                id="smm-custom-rate-value"
                type="number"
                min="0.0001"
                step="any"
                value={customRateValue}
                onChange={(e) => setCustomRateValue(e.target.value)}
                placeholder="Custom rate / 1K"
                className="field-input tabular-nums-mono py-2 text-sm"
                required
              />
              <button
                id="save-smm-custom-rate-btn"
                type="submit"
                disabled={savingSmmPricing || loadingSmmPricing}
                className="btn-secondary shrink-0 py-2"
              >
                <Plus size={15} />
                <span>Set Rate</span>
              </button>
            </form>

            {Object.keys(smmCustomRates).length > 0 ? (
              <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {Object.entries(smmCustomRates)
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([serviceId, rate]) => (
                    <div
                      key={serviceId}
                      className="surface-subtle flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="tabular-nums-mono font-semibold text-accent">
                          #{serviceId}
                        </span>
                        <span className="tabular-nums-mono text-ink">
                          {rate} <span className="text-ink-muted">/ 1K</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomRateServiceId(serviceId);
                            setCustomRateValue(String(rate));
                          }}
                          title={`Edit custom rate for #${serviceId}`}
                          aria-label={`Edit custom rate for #${serviceId}`}
                          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomRate(serviceId)}
                          disabled={savingSmmPricing}
                          title={`Remove custom rate for #${serviceId}`}
                          aria-label={`Remove custom rate for #${serviceId}`}
                          className="rounded-md p-1.5 text-danger-light transition-colors hover:bg-danger/15 disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-ink-muted">
                {loadingSmmPricing
                  ? 'Loading pricing settings…'
                  : 'No custom overrides yet. All services use the global markup %.'}
              </p>
            )}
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
