import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  MessageSquareQuote,
  ReceiptText,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api.js';

const COINS = ['LTC', 'USDT', 'BTC', 'SOL'];
const DISCORD_USER_ID = '1130089558734803025';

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
  if (type === 'I2C') return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300';
  if (type === 'C2I') return 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300';
  return 'border-slate-500/30 bg-slate-500/15 text-slate-200';
}

export default function Exchange() {
  const [rates, setRates] = useState(DEFAULT_RATES);
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tradeFilter, setTradeFilter] = useState('ALL');

  const [tab, setTab] = useState('I2C');
  const [i2cCoin, setI2cCoin] = useState('LTC');
  const [c2iCoin, setC2iCoin] = useState('LTC');
  const [c2cFrom, setC2cFrom] = useState('LTC');
  const [c2cTo, setC2cTo] = useState('USDT');

  // Two-way input states per tab
  const [i2cInr, setI2cInr] = useState('10500');
  const [i2cUsd, setI2cUsd] = useState('100');

  const [c2iUsd, setC2iUsd] = useState('100');
  const [c2iInr, setC2iInr] = useState('10200');

  const [c2cInUsd, setC2cInUsd] = useState('100');
  const [c2cOutUsd, setC2cOutUsd] = useState('94');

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

  const loadData = useCallback(async (activeFilter = tradeFilter) => {
    setError('');
    try {
      const [rateData, tradeData] = await Promise.all([
        api.getRates(),
        api.getTrades({ limit: 50, type: activeFilter }),
      ]);
      setRates(rateData);
      setTrades(tradeData);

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
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [tradeFilter]);

  useEffect(() => {
    loadData(tradeFilter);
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
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Exchange Calculator
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Two-way live quotes with instant trade slips and Discord vouch formatting.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadData(tradeFilter);
          }}
          className="btn-secondary self-start sm:self-auto"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          <span>Sync Rates</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Calculator + Slip Preview */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="glass-panel p-5 sm:p-6 lg:col-span-3">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
            {TABS.map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  id={`tab-${id.toLowerCase()}`}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? 'bg-gradient-to-r from-emerald-500/25 to-cyan-500/25 text-white ring-1 ring-emerald-400/40'
                      : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  <span className="sm:hidden">{id}</span>
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {/* I2C Tab */}
          {tab === 'I2C' && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>Active I2C Rate</span>
                <span className="tabular-nums-mono rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-300">
                  ₹{rates.i2cRate} / $1
                </span>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="i2c-inr" className="mb-1.5 block text-xs font-medium text-slate-300">
                    You Send (INR)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      ₹
                    </span>
                    <input
                      id="i2c-inr"
                      type="number"
                      min="0"
                      step="any"
                      value={i2cInr}
                      onChange={(e) => handleI2cInrChange(e.target.value)}
                      className="glass-input tabular-nums-mono pl-8 text-base"
                      placeholder="10500"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[1000, 2500, 5000, 10000, 25000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleI2cInrChange(String(preset))}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 transition hover:border-emerald-400/40 hover:text-white"
                      >
                        ₹{preset.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1fr_130px]">
                  <div>
                    <label htmlFor="i2c-usd" className="mb-1.5 block text-xs font-medium text-slate-300">
                      You Receive (USD Value)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                        $
                      </span>
                      <input
                        id="i2c-usd"
                        type="number"
                        min="0"
                        step="any"
                        value={i2cUsd}
                        onChange={(e) => handleI2cUsdChange(e.target.value)}
                        className="glass-input tabular-nums-mono pl-8 text-base"
                        placeholder="100"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="i2c-coin" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Asset
                    </label>
                    <select
                      id="i2c-coin"
                      value={i2cCoin}
                      onChange={(e) => setI2cCoin(e.target.value)}
                      className="glass-input h-[46px]"
                    >
                      {COINS.map((coin) => (
                        <option key={coin} value={coin} className="bg-slate-900 text-slate-100">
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
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>Active C2I Rate</span>
                <span className="tabular-nums-mono rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 font-medium text-cyan-300">
                  ₹{rates.c2iRate} / $1
                </span>
              </div>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_130px]">
                  <div>
                    <label htmlFor="c2i-usd" className="mb-1.5 block text-xs font-medium text-slate-300">
                      You Send (USD Value)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                        $
                      </span>
                      <input
                        id="c2i-usd"
                        type="number"
                        min="0"
                        step="any"
                        value={c2iUsd}
                        onChange={(e) => handleC2iUsdChange(e.target.value)}
                        className="glass-input tabular-nums-mono pl-8 text-base"
                        placeholder="100"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="c2i-coin" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Asset
                    </label>
                    <select
                      id="c2i-coin"
                      value={c2iCoin}
                      onChange={(e) => setC2iCoin(e.target.value)}
                      className="glass-input h-[46px]"
                    >
                      {COINS.map((coin) => (
                        <option key={coin} value={coin} className="bg-slate-900 text-slate-100">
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
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
                    >
                      ${preset}
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="c2i-inr" className="mb-1.5 block text-xs font-medium text-slate-300">
                    You Receive (INR)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      ₹
                    </span>
                    <input
                      id="c2i-inr"
                      type="number"
                      min="0"
                      step="any"
                      value={c2iInr}
                      onChange={(e) => handleC2iInrChange(e.target.value)}
                      className="glass-input tabular-nums-mono pl-8 text-base"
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
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>Swap Fee &amp; Base Market Rate</span>
                <span className="tabular-nums-mono rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-medium text-slate-200">
                  {rates.c2cFeePercent}% Fee · Base ₹{rates.baseMarketRate}/$
                </span>
              </div>

              <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <div>
                  <label htmlFor="c2c-from" className="mb-1.5 block text-xs font-medium text-slate-300">
                    From Coin
                  </label>
                  <select
                    id="c2c-from"
                    value={c2cFrom}
                    onChange={(e) => handleC2cFromChange(e.target.value)}
                    className="glass-input h-[46px]"
                  >
                    {COINS.map((coin) => (
                      <option key={coin} value={coin} className="bg-slate-900 text-slate-100">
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
                  className="flex h-[46px] w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 text-emerald-300 transition hover:border-emerald-400/50 hover:bg-emerald-500/15 sm:w-[46px]"
                >
                  <ArrowLeftRight size={18} />
                </button>

                <div>
                  <label htmlFor="c2c-to" className="mb-1.5 block text-xs font-medium text-slate-300">
                    To Coin
                  </label>
                  <select
                    id="c2c-to"
                    value={c2cTo}
                    onChange={(e) => handleC2cToChange(e.target.value)}
                    className="glass-input h-[46px]"
                  >
                    {COINS.map((coin) => (
                      <option key={coin} value={coin} className="bg-slate-900 text-slate-100">
                        {coin}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="c2c-in" className="mb-1.5 block text-xs font-medium text-slate-300">
                    You Send ({c2cFrom} in USD)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      $
                    </span>
                    <input
                      id="c2c-in"
                      type="number"
                      min="0"
                      step="any"
                      value={c2cInUsd}
                      onChange={(e) => handleC2cInChange(e.target.value)}
                      className="glass-input tabular-nums-mono pl-8 text-base"
                      placeholder="100"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="c2c-out" className="mb-1.5 block text-xs font-medium text-slate-300">
                    You Receive ({c2cTo} in USD)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      $
                    </span>
                    <input
                      id="c2c-out"
                      type="number"
                      min="0"
                      step="any"
                      value={c2cOutUsd}
                      onChange={(e) => handleC2cOutChange(e.target.value)}
                      className="glass-input tabular-nums-mono pl-8 text-base"
                      placeholder="94"
                    />
                  </div>
                </div>
              </div>

              <div className="glass-subtle flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-300">
                <span>
                  Fee ({rates.c2cFeePercent}%):{' '}
                  <strong className="tabular-nums-mono text-white">${fmtDisplay(c2cFeeAmount)}</strong>
                </span>
                <span>
                  Approx. INR value:{' '}
                  <strong className="tabular-nums-mono text-cyan-300">
                    ₹{fmtDisplay((parseFloat(c2cOutUsd) || 0) * rates.baseMarketRate)}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-6 flex flex-wrap gap-3 border-t border-white/10 pt-5">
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
                <Check size={16} className="text-emerald-400" />
              ) : (
                <Copy size={16} />
              )}
              <span>{copiedKey === 'vouch' ? 'Vouch Copied!' : 'Copy Discord Vouch'}</span>
            </button>
          </div>
        </section>

        {/* Live Slip & Discord Vouch Preview */}
        <section className="flex flex-col gap-4 lg:col-span-2">
          <div className="glass-panel flex-1 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <ReceiptText size={15} />
              <span>Trade Slip Preview</span>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-2 border-b border-white/[0.06] pb-2">
                <span className="text-slate-400">Type</span>
                <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${typeBadgeClass(summary.type)}`}>
                  {summary.type}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-white/[0.06] pb-2">
                <span className="text-slate-400">Send</span>
                <span className="tabular-nums-mono font-medium text-white">{summary.sent}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-white/[0.06] pb-2">
                <span className="text-slate-400">Receive</span>
                <span className="tabular-nums-mono font-semibold text-emerald-300">{summary.received}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Rate / Fee</span>
                <span className="tabular-nums-mono text-xs text-slate-200">{summary.rateLabel}</span>
              </div>
            </div>
          </div>

          <div className="glass-panel p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <MessageSquareQuote size={15} />
                <span>Discord Vouch Format</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('vouch-mini', summary.vouch)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                title="Copy vouch"
                aria-label="Copy Discord vouch"
              >
                {copiedKey === 'vouch-mini' ? (
                  <Check size={14} className="text-emerald-400" />
                ) : (
                  <Copy size={14} />
                )}
              </button>
            </div>
            <pre className="tabular-nums-mono mt-3 whitespace-pre-wrap break-words rounded-xl border border-white/[0.08] bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-200">
              {summary.vouch}
            </pre>
          </div>
        </section>
      </div>

      {/* Recent Trades Table */}
      <section className="glass-panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Recent Trades</h2>
            <p className="text-xs text-slate-400">Verified exchange history fetched live from the API.</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'I2C', 'C2I', 'C2C'].map((filterType) => (
              <button
                key={filterType}
                type="button"
                onClick={() => setTradeFilter(filterType)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tradeFilter === filterType
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/35'
                    : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200'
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
              <tr className="border-b border-white/[0.08] bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Sent</th>
                <th className="px-5 py-3">Received</th>
                <th className="px-5 py-3">Rate Used</th>
                <th className="px-5 py-3">Note</th>
                <th className="px-5 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading && trades.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                    Loading recent trades…
                  </td>
                </tr>
              ) : trades.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                    No trades logged yet{tradeFilter !== 'ALL' ? ` for ${tradeFilter}` : ''}.
                  </td>
                </tr>
              ) : (
                trades.map((trade) => (
                  <tr key={trade._id} className="transition hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${typeBadgeClass(
                          trade.type
                        )}`}
                      >
                        {trade.type}
                      </span>
                    </td>
                    <td className="tabular-nums-mono px-5 py-3.5 text-slate-200">
                      {fmtDisplay(trade.inputAmount)}{' '}
                      <span className="text-slate-400">{trade.fromCurrency}</span>
                    </td>
                    <td className="tabular-nums-mono px-5 py-3.5 text-emerald-300">
                      {fmtDisplay(trade.outputAmount)}{' '}
                      <span className="text-emerald-400/70">{trade.toCurrency}</span>
                    </td>
                    <td className="tabular-nums-mono px-5 py-3.5 text-slate-300">
                      {trade.rateUsed}
                    </td>
                    <td className="max-w-[220px] truncate px-5 py-3.5 text-slate-400" title={trade.note || ''}>
                      {trade.note || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-400">
                      {trade.createdAt ? new Date(trade.createdAt).toLocaleString('en-IN') : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
