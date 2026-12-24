import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  MessageSquareQuote,
  ReceiptText,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';
import { evaluateExpression } from '../utils/parseExpression.js';

const COINS = ['LTC', 'USDT', 'BTC', 'SOL'];
const DISCORD_USER_ID = '1130089558734803025';
const EXCHANGE_PREFIX_REGEX = /^(i2c|c2i|c2c)(?:\s*[:=]\s*|\s+)(.+)$/i;
const EXCHANGE_MODE_ONLY_REGEX = /^(i2c|c2i|c2c)$/i;

const TABS = [
  { id: 'I2C', label: 'I2C (INR → Crypto)' },
  { id: 'C2I', label: 'C2I (Crypto → INR)' },
  { id: 'C2C', label: 'C2C (Crypto → Crypto)' },
];

const DEFAULT_RATES = {
  i2cRate: 105,
  c2iRate: 102,
  c2cFeePercent: 6,
  baseMarketRate: 94,
};

function fmt(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return Number(num.toFixed(decimals)).toString();
}

function fmtDisplay(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatQuickAmount(mode, value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const sign = num < 0 ? '-' : '';
  const symbol = mode === 'I2C' ? '₹' : '$';
  return `${sign}${symbol}${formatted}`;
}

function parseExchangeQuickPaste(raw, currentTab) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  if (EXCHANGE_MODE_ONLY_REGEX.test(trimmed)) {
    const mode = trimmed.toUpperCase();
    return {
      valid: false,
      partial: true,
      hasPrefix: true,
      mode,
      total: null,
      error: `Add an amount, e.g. ${mode.toLowerCase()} ${mode === 'I2C' ? '5000' : '50'}`,
    };
  }

  const prefixMatch = EXCHANGE_PREFIX_REGEX.exec(trimmed);
  const hasPrefix = Boolean(prefixMatch);
  const mode = hasPrefix ? prefixMatch[1].toUpperCase() : currentTab;
  const expr = hasPrefix ? prefixMatch[2].trim() : trimmed;
  const parsed = evaluateExpression(expr);

  if (!parsed.valid && !parsed.partial) {
    return { valid: false, partial: false, hasPrefix, mode, total: null, error: parsed.error };
  }
  if (parsed.total !== null && parsed.total < 0) {
    return {
      valid: false,
      partial: false,
      hasPrefix,
      mode,
      total: parsed.total,
      error: 'Amount cannot be negative.',
    };
  }

  return {
    valid: parsed.valid,
    partial: parsed.partial,
    hasPrefix,
    mode,
    total: parsed.total,
    error: parsed.error,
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

function typeBadgeClass(type) {
  if (type === 'I2C') return 'border-success/30 bg-success/10 text-success-light';
  if (type === 'C2I') return 'border-accent/35 bg-accent/10 text-accent-hover';
  return 'border-line bg-elevated text-ink';
}

const TradeRow = memo(function TradeRow({ trade }) {
  return (
    <tr className="hover:bg-elevated">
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
      <td className="max-w-[220px] truncate px-5 py-3.5 text-ink-muted" title={trade.note || ''}>
        {trade.note || '—'}
      </td>
      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">
        {trade.createdAt ? new Date(trade.createdAt).toLocaleString('en-IN') : '—'}
      </td>
    </tr>
  );
});

export default function Exchange() {
  const cache = useDataCache();
  const [rates, setRates] = useState(() => cache.getRates(true) || DEFAULT_RATES);
  const [trades, setTrades] = useState(() => cache.getTrades('ALL', true) || []);
  const [loading, setLoading] = useState(() => !(cache.getRates() && cache.getTrades('ALL')));
  const [error, setError] = useState('');
  const [tradeFilter, setTradeFilter] = useState('ALL');

  const [tab, setTab] = useState('I2C');
  const [i2cCoin, setI2cCoin] = useState('LTC');
  const [c2iCoin, setC2iCoin] = useState('LTC');
  const [c2cFrom, setC2cFrom] = useState('LTC');
  const [c2cTo, setC2cTo] = useState('USDT');

  // Two-way input states per tab
  const [i2cInr, setI2cInr] = useState('10500');
  const [i2cUsd, setI2cUsd] = useState(() => {
    const r = cache.getRates(true) || DEFAULT_RATES;
    return r.i2cRate > 0 ? fmt(10500 / r.i2cRate, 2) : '100';
  });

  const [c2iUsd, setC2iUsd] = useState('100');
  const [c2iInr, setC2iInr] = useState(() => {
    const r = cache.getRates(true) || DEFAULT_RATES;
    return fmt(100 * r.c2iRate, 2);
  });

  const [c2cInUsd, setC2cInUsd] = useState('100');
  const [c2cOutUsd, setC2cOutUsd] = useState(() => {
    const r = cache.getRates(true) || DEFAULT_RATES;
    return fmt(100 * (1 - r.c2cFeePercent / 100), 2);
  });

  const i2cInrRef = useRef(i2cInr);
  const c2iUsdRef = useRef(c2iUsd);
  const c2cInUsdRef = useRef(c2cInUsd);

  useEffect(() => {
    i2cInrRef.current = i2cInr;
  }, [i2cInr]);
  useEffect(() => {
    c2iUsdRef.current = c2iUsd;
  }, [c2iUsd]);
  useEffect(() => {
    c2cInUsdRef.current = c2cInUsd;
  }, [c2cInUsd]);

  const [copiedKey, setCopiedKey] = useState('');
  const [quickPaste, setQuickPaste] = useState('');

  const applyRates = useCallback((rateData) => {
    setRates(rateData);
    const i2cVal = parseFloat(i2cInrRef.current);
    if (Number.isFinite(i2cVal) && rateData.i2cRate > 0) {
      setI2cUsd(fmt(i2cVal / rateData.i2cRate, 2));
    }

    const c2iVal = parseFloat(c2iUsdRef.current);
    if (Number.isFinite(c2iVal)) {
      setC2iInr(fmt(c2iVal * rateData.c2iRate, 2));
    }

    const c2cVal = parseFloat(c2cInUsdRef.current);
    const factor = 1 - rateData.c2cFeePercent / 100;
    if (Number.isFinite(c2cVal) && factor > 0) {
      setC2cOutUsd(fmt(c2cVal * factor, 2));
    }
  }, []);

  const loadData = useCallback(
    async (activeFilter = tradeFilter, force = false) => {
      const cachedRates = !force ? cache.getRates() : null;
      const cachedTrades = !force ? cache.getTrades(activeFilter) : null;

      if (cachedRates && cachedTrades) {
        applyRates(cachedRates);
        setTrades(cachedTrades);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      try {
        const [rateData, tradeData] = await Promise.all([
          cachedRates ? Promise.resolve(cachedRates) : api.getRates(),
          cachedTrades
            ? Promise.resolve(cachedTrades)
            : api.getTrades({ limit: 50, type: activeFilter }),
        ]);
        if (!cachedRates) cache.setRates(rateData);
        if (!cachedTrades) cache.setTrades(activeFilter, tradeData);
        applyRates(rateData);
        setTrades(tradeData);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [tradeFilter, cache, applyRates]
  );

  useEffect(() => {
    loadData(tradeFilter, false);
  }, [loadData, tradeFilter]);

  // Two-way conversion handlers
  function handleI2cInrChange(value) {
    setI2cInr(value);
    const num = parseFloat(value);
    if (!Number.isFinite(num) || value === '') {
      setI2cUsd('');
      return;
    }
    setI2cUsd(fmt(num / rates.i2cRate, 2));
  }

  function handleI2cUsdChange(value) {
    setI2cUsd(value);
    const num = parseFloat(value);
    if (!Number.isFinite(num) || value === '') {
      setI2cInr('');
      return;
    }
    setI2cInr(fmt(num * rates.i2cRate, 2));
  }

  function handleC2iUsdChange(value) {
    setC2iUsd(value);
    const num = parseFloat(value);
    if (!Number.isFinite(num) || value === '') {
      setC2iInr('');
      return;
    }
    setC2iInr(fmt(num * rates.c2iRate, 2));
  }

  function handleC2iInrChange(value) {
    setC2iInr(value);
    const num = parseFloat(value);
    if (!Number.isFinite(num) || value === '') {
      setC2iUsd('');
      return;
    }
    setC2iUsd(fmt(num / rates.c2iRate, 2));
  }

  function handleC2cInChange(value) {
    setC2cInUsd(value);
    const num = parseFloat(value);
    const factor = 1 - rates.c2cFeePercent / 100;
    if (!Number.isFinite(num) || value === '' || factor <= 0) {
      setC2cOutUsd('');
      return;
    }
    setC2cOutUsd(fmt(num * factor, 2));
  }

  function handleC2cOutChange(value) {
    setC2cOutUsd(value);
    const num = parseFloat(value);
    const factor = 1 - rates.c2cFeePercent / 100;
    if (!Number.isFinite(num) || value === '' || factor <= 0) {
      setC2cInUsd('');
      return;
    }
    setC2cInUsd(fmt(num / factor, 2));
  }

  const quickPreview = useMemo(
    () => parseExchangeQuickPaste(quickPaste, tab),
    [quickPaste, tab]
  );

  function handleQuickPasteChange(value) {
    setQuickPaste(value);
    const parsed = parseExchangeQuickPaste(value, tab);
    if (!parsed || !parsed.valid || parsed.total === null || parsed.total < 0) {
      return;
    }

    const valStr = String(parsed.total);
    if (parsed.hasPrefix) {
      setTab(parsed.mode);
    }

    if (parsed.mode === 'I2C') {
      handleI2cInrChange(valStr);
    } else if (parsed.mode === 'C2I') {
      handleC2iUsdChange(valStr);
    } else {
      handleC2cInChange(valStr);
    }
  }

  function handleC2cSwap() {
    setC2cFrom(c2cTo);
    setC2cTo(c2cFrom);
  }

  function handleC2cFromChange(nextCoin) {
    if (nextCoin === c2cTo) {
      setC2cTo(c2cFrom);
    }
    setC2cFrom(nextCoin);
  }

  function handleC2cToChange(nextCoin) {
    if (nextCoin === c2cFrom) {
      setC2cFrom(c2cTo);
    }
    setC2cTo(nextCoin);
  }

  const c2cFeeAmount = useMemo(() => {
    const inVal = parseFloat(c2cInUsd) || 0;
    const outVal = parseFloat(c2cOutUsd) || 0;
    return Math.max(0, inVal - outVal);
  }, [c2cInUsd, c2cOutUsd]);

  const summary = useMemo(() => {
    if (tab === 'I2C') {
      const inVal = parseFloat(i2cInr) || 0;
      const outVal = parseFloat(i2cUsd) || 0;
      return {
        type: 'I2C',
        sent: `₹${fmtDisplay(inVal)} INR`,
        received: `$${fmtDisplay(outVal)} ${i2cCoin}`,
        rateLabel: `₹${rates.i2cRate} / $1`,
        vouch: `+REP <@${DISCORD_USER_ID}> Legit I2C exchange | ₹${fmtDisplay(inVal)} INR -> $${fmtDisplay(outVal)} ${i2cCoin} | Fast & smooth!`,
      };
    }
    if (tab === 'C2I') {
      const inVal = parseFloat(c2iUsd) || 0;
      const outVal = parseFloat(c2iInr) || 0;
      return {
        type: 'C2I',
        sent: `$${fmtDisplay(inVal)} ${c2iCoin}`,
        received: `₹${fmtDisplay(outVal)} INR`,
        rateLabel: `₹${rates.c2iRate} / $1`,
        vouch: `+REP <@${DISCORD_USER_ID}> Legit C2I exchange | $${fmtDisplay(inVal)} ${c2iCoin} -> ₹${fmtDisplay(outVal)} INR | Fast & smooth!`,
      };
    }
    const inVal = parseFloat(c2cInUsd) || 0;
    const outVal = parseFloat(c2cOutUsd) || 0;
    return {
      type: 'C2C',
      sent: `$${fmtDisplay(inVal)} ${c2cFrom}`,
      received: `$${fmtDisplay(outVal)} ${c2cTo}`,
      rateLabel: `${rates.c2cFeePercent}% fee (Base ₹${rates.baseMarketRate})`,
      vouch: `+REP <@${DISCORD_USER_ID}> Legit C2C swap | $${fmtDisplay(inVal)} ${c2cFrom} -> $${fmtDisplay(outVal)} ${c2cTo} | Fast & smooth!`,
    };
  }, [tab, i2cInr, i2cUsd, i2cCoin, c2iUsd, c2iInr, c2iCoin, c2cInUsd, c2cOutUsd, c2cFrom, c2cTo, rates]);

  const tradeSlip = useMemo(
    () =>
      [
        'EitherHub Exchange Slip',
        '-----------------------',
        `Type     : ${summary.type}`,
        `You Send : ${summary.sent}`,
        `Receive  : ${summary.received}`,
        `Rate/Fee : ${summary.rateLabel}`,
        `Time     : ${new Date().toLocaleString('en-IN')}`,
      ].join('\n'),
    [summary]
  );

  async function handleCopy(key, text) {
    try {
      await copyText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
    } catch {
      setError('Clipboard copy failed. Please copy the text manually.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Exchange Calculator
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Two-way live quotes with instant trade slips and Discord vouch formatting.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadData(tradeFilter, true)}
          disabled={loading}
          className="btn-secondary self-start sm:self-auto"
        >
          <RefreshCw size={15} />
          <span>{loading ? 'Syncing…' : 'Sync Rates'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger-light">
          {error}
        </div>
      )}

      {/* Calculator + Slip Preview */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="surface-panel p-5 sm:p-6 lg:col-span-3">
          {/* Quick Paste */}
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="exchange-quick-paste"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                <Zap size={13} className="text-ink" />
                <span>Quick Paste</span>
              </label>
              <span className="text-[11px] text-ink-muted">
                e.g. i2c 1000+2500
              </span>
            </div>

            <div className="relative">
              <input
                id="exchange-quick-paste"
                type="text"
                value={quickPaste}
                onChange={(e) => handleQuickPasteChange(e.target.value)}
                placeholder="i2c 5000, c2i 20+30, c2c 50+50, or 500+1200-200"
                autoComplete="off"
                spellCheck={false}
                className="field-input h-[42px] pr-9 text-sm"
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

            {quickPreview && (
              <div className="mt-1.5 min-h-[18px] text-xs">
                {quickPreview.total !== null && (quickPreview.valid || quickPreview.partial) ? (
                  <p className="tabular-nums-mono text-ink-muted">
                    <span className="font-semibold text-ink">{quickPreview.mode}</span>
                    {' → '}
                    <span className="font-semibold text-success-light">
                      {formatQuickAmount(quickPreview.mode, quickPreview.total)}
                    </span>
                    {quickPreview.partial && (
                      <span className="ml-2 font-sans text-ink-muted">
                        (keep typing after + / -)
                      </span>
                    )}
                  </p>
                ) : (
                  <p className={quickPreview.partial ? 'text-ink-muted' : 'text-danger-light'}>
                    {quickPreview.error}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-canvas p-1">
            {TABS.map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  id={`tab-${id.toLowerCase()}`}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`whitespace-nowrap rounded-md px-2 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? 'bg-accent text-canvas'
                      : 'text-ink-muted hover:bg-elevated hover:text-ink'
                  }`}
                >
                  <span className="sm:hidden lg:inline">{id}</span>
                  <span className="hidden sm:inline lg:hidden">{label}</span>
                </button>
              );
            })}
          </div>

          {/* I2C Tab */}
          {tab === 'I2C' && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>Active I2C Rate</span>
                <span className="tabular-nums-mono rounded-md border border-success/30 bg-success/10 px-2.5 py-1 font-medium text-success-light">
                  ₹{rates.i2cRate} / $1
                </span>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="i2c-inr" className="mb-1.5 block text-xs font-medium text-ink-muted">
                    You Send (INR)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                      ₹
                    </span>
                    <input
                      id="i2c-inr"
                      type="number"
                      min="0"
                      step="any"
                      value={i2cInr}
                      onChange={(e) => handleI2cInrChange(e.target.value)}
                      className="field-input tabular-nums-mono pl-8 text-base"
                      placeholder="10500"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[1000, 2500, 5000, 10000, 25000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleI2cInrChange(String(preset))}
                        className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs text-ink-muted transition-colors hover:border-accent/60 hover:bg-elevated hover:text-ink"
                      >
                        ₹{preset.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1fr_130px]">
                  <div>
                    <label htmlFor="i2c-usd" className="mb-1.5 block text-xs font-medium text-ink-muted">
                      You Receive (USD Value)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                        $
                      </span>
                      <input
                        id="i2c-usd"
                        type="number"
                        min="0"
                        step="any"
                        value={i2cUsd}
                        onChange={(e) => handleI2cUsdChange(e.target.value)}
                        className="field-input tabular-nums-mono pl-8 text-base"
                        placeholder="100"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="i2c-coin" className="mb-1.5 block text-xs font-medium text-ink-muted">
                      Asset
                    </label>
                    <select
                      id="i2c-coin"
                      value={i2cCoin}
                      onChange={(e) => setI2cCoin(e.target.value)}
                      className="field-input h-[46px]"
                    >
                      {COINS.map((coin) => (
                        <option key={coin} value={coin} className="bg-surface text-ink">
                          {coin}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* C2I Tab */}
          {tab === 'C2I' && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>Active C2I Rate</span>
                <span className="tabular-nums-mono rounded-md border border-accent/35 bg-accent/10 px-2.5 py-1 font-medium text-accent-hover">
                  ₹{rates.c2iRate} / $1
                </span>
              </div>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_130px]">
                  <div>
                    <label htmlFor="c2i-usd" className="mb-1.5 block text-xs font-medium text-ink-muted">
                      You Send (USD Value)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                        $
                      </span>
                      <input
                        id="c2i-usd"
                        type="number"
                        min="0"
                        step="any"
                        value={c2iUsd}
                        onChange={(e) => handleC2iUsdChange(e.target.value)}
                        className="field-input tabular-nums-mono pl-8 text-base"
                        placeholder="100"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="c2i-coin" className="mb-1.5 block text-xs font-medium text-ink-muted">
                      Asset
                    </label>
                    <select
                      id="c2i-coin"
                      value={c2iCoin}
                      onChange={(e) => setC2iCoin(e.target.value)}
                      className="field-input h-[46px]"
                    >
                      {COINS.map((coin) => (
                        <option key={coin} value={coin} className="bg-surface text-ink">
                          {coin}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[10, 25, 50, 100, 250, 500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleC2iUsdChange(String(preset))}
                      className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs text-ink-muted transition-colors hover:border-accent/60 hover:bg-elevated hover:text-ink"
                    >
                      ${preset}
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="c2i-inr" className="mb-1.5 block text-xs font-medium text-ink-muted">
                    You Receive (INR)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                      ₹
                    </span>
                    <input
                      id="c2i-inr"
                      type="number"
                      min="0"
                      step="any"
                      value={c2iInr}
                      onChange={(e) => handleC2iInrChange(e.target.value)}
                      className="field-input tabular-nums-mono pl-8 text-base"
                      placeholder="10200"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* C2C Tab */}
          {tab === 'C2C' && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>Swap Fee &amp; Base Market Rate</span>
                <span className="tabular-nums-mono rounded-md border border-line bg-elevated px-2.5 py-1 font-medium text-ink">
                  {rates.c2cFeePercent}% Fee · Base ₹{rates.baseMarketRate}/$
                </span>
              </div>

              <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <div>
                  <label htmlFor="c2c-from" className="mb-1.5 block text-xs font-medium text-ink-muted">
                    From Coin
                  </label>
                  <select
                    id="c2c-from"
                    value={c2cFrom}
                    onChange={(e) => handleC2cFromChange(e.target.value)}
                    className="field-input h-[46px]"
                  >
                    {COINS.map((coin) => (
                      <option key={coin} value={coin} className="bg-surface text-ink">
                        {coin}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  id="c2c-swap-btn"
                  type="button"
                  onClick={handleC2cSwap}
                  title="Swap coins"
                  aria-label="Swap source and destination coins"
                  className="flex h-[46px] w-full items-center justify-center rounded-lg border border-line bg-canvas px-3 text-accent transition-colors hover:border-accent/60 hover:bg-elevated sm:w-[46px]"
                >
                  <ArrowLeftRight size={18} />
                </button>

                <div>
                  <label htmlFor="c2c-to" className="mb-1.5 block text-xs font-medium text-ink-muted">
                    To Coin
                  </label>
                  <select
                    id="c2c-to"
                    value={c2cTo}
                    onChange={(e) => handleC2cToChange(e.target.value)}
                    className="field-input h-[46px]"
                  >
                    {COINS.map((coin) => (
                      <option key={coin} value={coin} className="bg-surface text-ink">
                        {coin}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="c2c-in" className="mb-1.5 block text-xs font-medium text-ink-muted">
                    You Send ({c2cFrom} in USD)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                      $
                    </span>
                    <input
                      id="c2c-in"
                      type="number"
                      min="0"
                      step="any"
                      value={c2cInUsd}
                      onChange={(e) => handleC2cInChange(e.target.value)}
                      className="field-input tabular-nums-mono pl-8 text-base"
                      placeholder="100"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="c2c-out" className="mb-1.5 block text-xs font-medium text-ink-muted">
                    You Receive ({c2cTo} in USD)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                      $
                    </span>
                    <input
                      id="c2c-out"
                      type="number"
                      min="0"
                      step="any"
                      value={c2cOutUsd}
                      onChange={(e) => handleC2cOutChange(e.target.value)}
                      className="field-input tabular-nums-mono pl-8 text-base"
                      placeholder="94"
                    />
                  </div>
                </div>
              </div>

              <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-ink-muted">
                <span>
                  Fee ({rates.c2cFeePercent}%):{' '}
                  <strong className="tabular-nums-mono text-ink">${fmtDisplay(c2cFeeAmount)}</strong>
                </span>
                <span>
                  Approx. INR value:{' '}
                  <strong className="tabular-nums-mono text-accent">
                    ₹{fmtDisplay((parseFloat(c2cOutUsd) || 0) * rates.baseMarketRate)}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-5">
            <button
              id="copy-slip-btn"
              type="button"
              onClick={() => handleCopy('slip', tradeSlip)}
              className="btn-primary flex-1 sm:flex-none"
            >
              {copiedKey === 'slip' ? <Check size={16} /> : <ReceiptText size={16} />}
              <span>{copiedKey === 'slip' ? 'Slip Copied!' : 'Copy Trade Slip'}</span>
            </button>

            <button
              id="copy-vouch-btn"
              type="button"
              onClick={() => handleCopy('vouch', summary.vouch)}
              className="btn-secondary flex-1 sm:flex-none"
            >
              {copiedKey === 'vouch' ? (
                <Check size={16} className="text-success-light" />
              ) : (
                <Copy size={16} />
              )}
              <span>{copiedKey === 'vouch' ? 'Vouch Copied!' : 'Copy Discord Vouch'}</span>
            </button>
          </div>
        </section>

        {/* Live Slip & Discord Vouch Preview */}
        <section className="flex flex-col gap-4 lg:col-span-2">
          <div className="surface-panel flex-1 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
              <ReceiptText size={15} />
              <span>Trade Slip Preview</span>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Type</span>
                <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${typeBadgeClass(summary.type)}`}>
                  {summary.type}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Send</span>
                <span className="tabular-nums-mono font-medium text-ink">{summary.sent}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Receive</span>
                <span className="tabular-nums-mono font-semibold text-accent-hover">{summary.received}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Rate / Fee</span>
                <span className="tabular-nums-mono text-xs text-ink">{summary.rateLabel}</span>
              </div>
            </div>
          </div>

          <div className="surface-panel p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <MessageSquareQuote size={15} className="text-accent" />
                <span>Discord Vouch Format</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('vouch-mini', summary.vouch)}
                className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
                title="Copy vouch"
                aria-label="Copy Discord vouch"
              >
                {copiedKey === 'vouch-mini' ? (
                  <Check size={14} className="text-success-light" />
                ) : (
                  <Copy size={14} />
                )}
              </button>
            </div>
            <pre className="tabular-nums-mono mt-3 whitespace-pre-wrap break-words rounded-lg border border-line bg-input p-3 text-xs leading-relaxed text-ink">
              {summary.vouch}
            </pre>
          </div>
        </section>
      </div>

      {/* Recent Trades Table */}
      <section className="surface-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Recent Trades</h2>
            <p className="text-xs text-ink-muted">Verified exchange history fetched live from the API.</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'I2C', 'C2I', 'C2C'].map((filterType) => (
              <button
                key={filterType}
                type="button"
                onClick={() => setTradeFilter(filterType)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tradeFilter === filterType
                    ? 'border-accent bg-accent text-canvas'
                    : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                {filterType}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Sent</th>
                <th className="px-5 py-3">Received</th>
                <th className="px-5 py-3">Rate Used</th>
                <th className="px-5 py-3">Note</th>
                <th className="px-5 py-3">Date</th>
              </tr>
            </thead>
            {trades.length > 0 && (
              <tbody className="divide-y divide-line">
                {trades.map((trade) => (
                  <TradeRow key={trade._id} trade={trade} />
                ))}
              </tbody>
            )}
          </table>
        </div>
        {trades.length === 0 && (
          <div className="px-5 py-8 text-center text-sm text-ink-muted">
            {loading
              ? 'Loading recent trades…'
              : `No trades logged yet${tradeFilter !== 'ALL' ? ` for ${tradeFilter}` : ''}.`}
          </div>
        )}
      </section>
    </div>
  );
}
