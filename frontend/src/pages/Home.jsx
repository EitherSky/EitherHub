import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  RefreshCw,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';

const QUICK_LINKS = [
  {
    to: '/exchange',
    title: 'Exchange Calculator',
    subtitle: 'I2C, C2I & C2C live quotes',
    icon: ArrowLeftRight,
  },
  {
    to: '/smm',
    title: 'SMM Services',
    subtitle: 'Live catalog & order desk',
    icon: Share2,
  },
  {
    to: '/admin',
    title: 'Admin Console',
    subtitle: 'Rates, vouches & SMM pricing',
    icon: ShieldCheck,
  },
];

export default function Home({ health, onRefreshHealth }) {
  const cache = useDataCache();
  const [rates, setRates] = useState(() => cache.getRates(true));
  const [loading, setLoading] = useState(() => !cache.getRates());
  const [error, setError] = useState('');

  const loadRates = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = cache.getRates();
        if (cached) {
          setRates(cached);
          setLoading(false);
          return;
        }
      }

      setLoading(true);
      setError('');
      try {
        const data = await api.getRates();
        cache.setRates(data);
        setRates(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [cache]
  );

  useEffect(() => {
    loadRates(false);
  }, [loadRates]);

  function handleRefreshAll() {
    onRefreshHealth();
    loadRates(true);
  }

  const isOnline = health.status === 'online';
  const statusLabel = isOnline
    ? 'Online'
    : health.status === 'checking'
    ? 'Checking'
    : 'Offline';

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-ink">EitherHub</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOnline
                  ? 'bg-success'
                  : health.status === 'checking'
                  ? 'bg-ink-muted'
                  : 'bg-danger'
              }`}
            />
            {statusLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={loading}
          title="Refresh rates and status"
          aria-label="Refresh rates and status"
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-elevated hover:text-ink disabled:opacity-50"
        >
          <RefreshCw size={13} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </header>

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-2.5 text-xs text-danger-light">
          {error}
        </div>
      )}

      {/* Top 3 Compact Navigation Cards */}
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Quick navigation">
        {QUICK_LINKS.map(({ to, title, subtitle, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="surface-panel group flex items-center justify-between gap-3 p-4 transition-colors hover:border-accent/50 hover:bg-elevated"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-ink">
                <Icon size={17} />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
                <p className="truncate text-xs text-ink-muted">{subtitle}</p>
              </div>
            </div>
            <ArrowRight size={15} className="shrink-0 text-ink-muted group-hover:text-ink" />
          </Link>
        ))}
      </section>

      {/* Full-Width Live Rate Preview */}
      <section className="surface-panel p-5" aria-label="Live rates">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Live Rates
          </h2>
          <Link
            to="/exchange"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
          >
            <span>Calculator</span>
            <ArrowRight size={12} />
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="surface-subtle px-4 py-3.5">
            <span className="block text-xs text-ink-muted">I2C</span>
            <p className="tabular-nums-mono mt-1 text-xl font-bold text-ink">
              {loading && !rates ? '…' : `₹${rates?.i2cRate ?? '—'}`}
              {!loading && rates?.i2cRate !== undefined && (
                <span className="ml-1 text-xs font-normal text-ink-muted">/ $1</span>
              )}
            </p>
          </div>
          <div className="surface-subtle px-4 py-3.5">
            <span className="block text-xs text-ink-muted">C2I</span>
            <p className="tabular-nums-mono mt-1 text-xl font-bold text-ink">
              {loading && !rates ? '…' : `₹${rates?.c2iRate ?? '—'}`}
              {!loading && rates?.c2iRate !== undefined && (
                <span className="ml-1 text-xs font-normal text-ink-muted">/ $1</span>
              )}
            </p>
          </div>
          <div className="surface-subtle px-4 py-3.5">
            <span className="block text-xs text-ink-muted">C2C Fee</span>
            <p className="tabular-nums-mono mt-1 text-xl font-bold text-ink">
              {loading && !rates ? '…' : `${rates?.c2cFeePercent ?? '—'}%`}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
