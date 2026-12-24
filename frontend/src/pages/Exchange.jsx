import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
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
  { id: 'I2C', label: 'I2C' },
  { id: 'C2I', label: 'C2I' },
  { id: 'C2C', label: 'C2C' },
];

const DEFAULT_RATES = {
  i2cRate: 105,
  c2iRate: 102,
  c2cFeePercent: 6,
  baseMarketRate: 94,
};

function fmtDisplay(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.00';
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
  const [quickPaste, setQuickPaste] = useState('');
  const [i2cCoin, setI2cCoin] = useState('LTC');
  const [c2iCoin, setC2iCoin] = useState('LTC');
  const [c2cFrom, setC2cFrom] = useState('LTC');
  const [c2cTo, setC2cTo] = useState('USDT');

  // Base input amounts per mode (outputs are derived cleanly from live rates)
  const [i2cInr, setI2cInr] = useState(10500);
  const [c2iUsd, setC2iUsd] = useState(100);
  const [c2cInUsd, setC2cInUsd] = useState(100);

  const [copiedKey, setCopiedKey] = useState('');

  const loadData = useCallback(
    async (activeFilter = tradeFilter, force = false) => {
      const cachedRates = !force ? cache.getRates() : null;
      const cachedTrades = !force ? cache.getTrades(activeFilter) : null;

      if (cachedRates && cachedTrades) {
        setRates(cachedRates);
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
        setRates(rateData);
        setTrades(tradeData);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [tradeFilter, cache]
  );

  useEffect(() => {
    loadData(tradeFilter, false);
  }, [loadData, tradeFilter]);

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

    if (parsed.hasPrefix) {
      setTab(parsed.mode);
    }

    if (parsed.mode === 'I2C') {
      setI2cInr(parsed.total);
    } else if (parsed.mode === 'C2I') {
      setC2iUsd(parsed.total);
    } else {
      setC2cInUsd(parsed.total);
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

  const calc = useMemo(() => {
    const i2cUsd = rates.i2cRate > 0 ? i2cInr / rates.i2cRate : 0;
    const c2iInr = c2iUsd * rates.c2iRate;
    const c2cFactor = Math.max(0, 1 - rates.c2cFeePercent / 100);
    const c2cOutUsd = c2cInUsd * c2cFactor;
    const c2cFeeUsd = Math.max(0, c2cInUsd - c2cOutUsd);
    const c2cApproxInr = c2cOutUsd * rates.baseMarketRate;
    return { i2cUsd, c2iInr, c2cOutUsd, c2cFeeUsd, c2cApproxInr };
  }, [i2cInr, c2iUsd, c2cInUsd, rates]);

  const activeRateBadge = useMemo(() => {
    if (tab === 'I2C') {
      return {
        label: `₹${rates.i2cRate} / $1`,
        className: 'border-success/30 bg-success/10 text-success-light',
      };
    }
    if (tab === 'C2I') {
      return {
        label: `₹${rates.c2iRate} / $1`,
        className: 'border-accent/35 bg-accent/10 text-accent-hover',
      };
    }
    return {
      label: `${rates.c2cFeePercent}% fee · Base ₹${rates.baseMarketRate}`,
      className: 'border-line bg-elevated text-ink',
    };
  }, [tab, rates]);

  const summary = useMemo(() => {
    if (tab === 'I2C') {
      return {
        type: 'I2C',
        sent: `₹${fmtDisplay(i2cInr)} INR`,
        received: `$${fmtDisplay(calc.i2cUsd)} ${i2cCoin}`,
        asset: i2cCoin,
        rateLabel: `₹${rates.i2cRate} / $1`,
        vouch: `+REP <@${DISCORD_USER_ID}> Legit I2C exchange | ₹${fmtDisplay(i2cInr)} INR -> $${fmtDisplay(calc.i2cUsd)} ${i2cCoin} | Fast & smooth!`,
      };
    }
    if (tab === 'C2I') {
      return {
        type: 'C2I',
        sent: `$${fmtDisplay(c2iUsd)} ${c2iCoin}`,
        received: `₹${fmtDisplay(calc.c2iInr)} INR`,
        asset: c2iCoin,
        rateLabel: `₹${rates.c2iRate} / $1`,
        vouch: `+REP <@${DISCORD_USER_ID}> Legit C2I exchange | $${fmtDisplay(c2iUsd)} ${c2iCoin} -> ₹${fmtDisplay(calc.c2iInr)} INR | Fast & smooth!`,
      };
    }
    return {
      type: 'C2C',
      sent: `$${fmtDisplay(c2cInUsd)} ${c2cFrom}`,
      received: `$${fmtDisplay(calc.c2cOutUsd)} ${c2cTo}`,
      asset: `${c2cFrom} → ${c2cTo}`,
      rateLabel: `${rates.c2cFeePercent}% fee (Base ₹${rates.baseMarketRate})`,
      vouch: `+REP <@${DISCORD_USER_ID}> Legit C2C swap | $${fmtDisplay(c2cInUsd)} ${c2cFrom} -> $${fmtDisplay(calc.c2cOutUsd)} ${c2cTo} | Fast & smooth!`,
    };
  }, [tab, i2cInr, i2cCoin, c2iUsd, c2iCoin, c2cInUsd, c2cFrom, c2cTo, calc, rates]);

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Exchange Calculator
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Paste a trade line for instant conversion, trade slip, and Discord vouch.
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

      {/* Quick Paste Calculator + Slip/Vouch */}
      <div className="grid gap-5 lg:grid-cols-5">
        <section className="surface-panel space-y-5 p-5 sm:p-6 lg:col-span-3">
          {/* 1. Quick Paste Box */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="exchange-quick-paste"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                <Zap size={13} className="text-ink" />
                <span>Quick Paste</span>
              </label>
              <span className="text-[11px] text-ink-muted">
                i2c 5000 · c2i 20+30 · c2c 50+50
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
                className="field-input h-[48px] pr-10 text-base"
              />
              {quickPaste && (
                <button
                  type="button"
                  onClick={() => setQuickPaste('')}
                  aria-label="Clear quick paste"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
                >
                  <X size={15} />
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

          {/* 2. Mode Toggle + Active Rate Badge */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-canvas p-1 sm:w-[260px]">
              {TABS.map(({ id, label }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    id={`tab-${id.toLowerCase()}`}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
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

            <span
              className={`tabular-nums-mono inline-flex self-start rounded-md border px-2.5 py-1.5 text-xs font-medium sm:self-auto ${activeRateBadge.className}`}
            >
              {activeRateBadge.label}
            </span>
          </div>

          {/* 3. Instant Calculated Output (You Send / You Receive / Asset) */}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-stretch">
            <div className="surface-subtle flex flex-col justify-center px-4 py-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                You Send
              </span>
              <p className="tabular-nums-mono mt-1 text-xl font-bold text-ink">
                {summary.sent}
              </p>
            </div>

            <div className="surface-subtle flex flex-col justify-center px-4 py-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                You Receive
              </span>
              <p className="tabular-nums-mono mt-1 text-xl font-bold text-success-light">
                {summary.received}
              </p>
            </div>

            {tab !== 'C2C' ? (
              <div className="surface-subtle flex flex-col justify-center px-3 py-2.5 sm:min-w-[110px]">
                <label
                  htmlFor={tab === 'I2C' ? 'i2c-coin' : 'c2i-coin'}
                  className="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted"
                >
                  Asset
                </label>
                <select
                  id={tab === 'I2C' ? 'i2c-coin' : 'c2i-coin'}
                  value={tab === 'I2C' ? i2cCoin : c2iCoin}
                  onChange={(e) =>
                    tab === 'I2C' ? setI2cCoin(e.target.value) : setC2iCoin(e.target.value)
                  }
                  className="field-input h-[36px] py-1 text-sm font-semibold"
                >
                  {COINS.map((coin) => (
                    <option key={coin} value={coin} className="bg-surface text-ink">
                      {coin}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="surface-subtle flex flex-col justify-center px-3 py-2.5 sm:min-w-[190px]">
                <span className="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Asset Pair
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    id="c2c-from"
                    value={c2cFrom}
                    onChange={(e) => handleC2cFromChange(e.target.value)}
                    aria-label="From coin"
                    className="field-input h-[36px] py-1 text-xs font-semibold"
                  >
                    {COINS.map((coin) => (
                      <option key={coin} value={coin} className="bg-surface text-ink">
                        {coin}
                      </option>
                    ))}
                  </select>
                  <button
                    id="c2c-swap-btn"
                    type="button"
                    onClick={handleC2cSwap}
                    title="Swap coins"
                    aria-label="Swap source and destination coins"
                    className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-ink transition-colors hover:border-accent/60 hover:bg-elevated"
                  >
                    <ArrowLeftRight size={14} />
                  </button>
                  <select
                    id="c2c-to"
                    value={c2cTo}
                    onChange={(e) => handleC2cToChange(e.target.value)}
                    aria-label="To coin"
                    className="field-input h-[36px] py-1 text-xs font-semibold"
                  >
                    {COINS.map((coin) => (
                      <option key={coin} value={coin} className="bg-surface text-ink">
                        {coin}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {tab === 'C2C' && (
            <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-ink-muted">
              <span>
                Fee ({rates.c2cFeePercent}%):{' '}
                <strong className="tabular-nums-mono text-ink">
                  ${fmtDisplay(calc.c2cFeeUsd)}
                </strong>
              </span>
              <span>
                Approx. INR value:{' '}
                <strong className="tabular-nums-mono text-ink">
                  ₹{fmtDisplay(calc.c2cApproxInr)}
                </strong>
              </span>
            </div>
          )}

          {/* Copy Actions */}
          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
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
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <ReceiptText size={15} className="text-ink" />
              <span>Trade Slip</span>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Type</span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${typeBadgeClass(
                    summary.type
                  )}`}
                >
                  {summary.type}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Send</span>
                <span className="tabular-nums-mono font-medium text-ink">{summary.sent}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Receive</span>
                <span className="tabular-nums-mono font-semibold text-success-light">
                  {summary.received}
                </span>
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
                <MessageSquareQuote size={15} className="text-ink" />
                <span>Discord Vouch</span>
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
