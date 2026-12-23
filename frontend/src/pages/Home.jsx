import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  Award,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api.js';

function formatNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString('en-IN') : '—';
}

export default function Home({ health, onRefreshHealth }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [following, setFollowing] = useState(false);
  const [followedJustNow, setFollowedJustNow] = useState(false);

  const loadStats = useCallback(async () => {
    setError('');
    try {
      const data = await api.getStats();
      setStats(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  async function handleFollow() {
    if (following) return;
    setFollowing(true);
    setError('');
    try {
      const updated = await api.incrementFollow();
      setStats((prev) => ({
        ...(prev || {}),
        followCount: updated.followCount,
        vouchCount: updated.vouchCount,
        updatedAt: updated.updatedAt,
      }));
      setFollowedJustNow(true);
      setTimeout(() => setFollowedJustNow(false), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setFollowing(false);
    }
  }

  function handleRefreshAll() {
    setLoading(true);
    onRefreshHealth();
    loadStats();
  }

  const isOnline = health.status === 'online';
  const dbConnected = Boolean(health.db?.connected);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="glass-panel relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl space-y-3">
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              EitherHub
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              Personal hub and live exchange desk for fast I2C, C2I, and C2C quotes, formatted trade
              slips, Discord vouches, and transparent rates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              id="home-follow-btn"
              type="button"
              onClick={handleFollow}
              disabled={following}
              className="btn-primary"
            >
              {followedJustNow ? <CheckCircle2 size={17} /> : <UserPlus size={17} />}
              <span>{following ? 'Adding…' : followedJustNow ? 'Followed!' : '+1 Follow'}</span>
            </button>
            <button
              type="button"
              onClick={handleRefreshAll}
              className="btn-secondary"
              title="Refresh live status and stats"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Live Status & Core Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="glass-panel p-5">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>API Status</span>
            <Activity size={16} className={isOnline ? 'text-emerald-400' : 'text-rose-400'} />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isOnline
                  ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.75)]'
                  : health.status === 'checking'
                  ? 'animate-pulse bg-amber-400'
                  : 'bg-rose-400'
              }`}
            />
            <span className="text-xl font-semibold text-white">
              {isOnline ? 'Online' : health.status === 'checking' ? 'Checking' : 'Offline'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            {isOnline
              ? dbConnected
                ? 'MongoDB connected'
                : `DB state: ${health.db?.state || 'unavailable'}`
              : health.error || 'Waiting for backend response'}
          </p>
        </div>

        <div className="glass-panel p-5">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Followers</span>
            <Users size={16} className="text-cyan-400" />
          </div>
          <p className="tabular-nums-mono mt-3 text-2xl font-semibold text-white">
            {loading && !stats ? '…' : formatNumber(stats?.followCount ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">Community supporters</p>
        </div>

        <div className="glass-panel p-5">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Vouches</span>
            <Award size={16} className="text-emerald-400" />
          </div>
          <p className="tabular-nums-mono mt-3 text-2xl font-semibold text-white">
            {loading && !stats ? '…' : formatNumber(stats?.vouchCount ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">Verified completed trades</p>
        </div>

        <div className="glass-panel p-5">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Logged Trades</span>
            <ArrowLeftRight size={16} className="text-cyan-300" />
          </div>
          <p className="tabular-nums-mono mt-3 text-2xl font-semibold text-white">
            {loading && !stats ? '…' : formatNumber(stats?.tradeCount ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">
            C2C fee: {stats?.c2cFeePercent ?? '—'}%
          </p>
        </div>
      </section>

      {/* Live Rate Preview */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Live Rate Preview</h2>
          <Link
            to="/exchange"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-300 transition hover:text-emerald-200"
          >
            <span>Open Calculator</span>
            <ArrowRight size={15} />
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="glass-panel p-5">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-300">
              <TrendingUp size={15} />
              <span>I2C (Buy Crypto)</span>
            </div>
            <p className="tabular-nums-mono mt-3 text-3xl font-bold text-white">
              ₹{stats?.i2cRate ?? '—'}
              <span className="ml-1 text-sm font-normal text-slate-400">/ $1</span>
            </p>
            <p className="mt-2 text-xs text-slate-400">INR to LTC, USDT, BTC, or SOL</p>
          </div>

          <div className="glass-panel p-5">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-cyan-300">
              <TrendingDown size={15} />
              <span>C2I (Sell Crypto)</span>
            </div>
            <p className="tabular-nums-mono mt-3 text-3xl font-bold text-white">
              ₹{stats?.c2iRate ?? '—'}
              <span className="ml-1 text-sm font-normal text-slate-400">/ $1</span>
            </p>
            <p className="mt-2 text-xs text-slate-400">LTC, USDT, BTC, or SOL to INR</p>
          </div>

          <div className="glass-panel p-5">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-300">
              <ArrowLeftRight size={15} />
              <span>C2C Swap Fee</span>
            </div>
            <p className="tabular-nums-mono mt-3 text-3xl font-bold text-white">
              {stats?.c2cFeePercent ?? '—'}%
              <span className="ml-2 text-sm font-normal text-slate-400">
                (Base ₹{stats?.baseMarketRate ?? '—'})
              </span>
            </p>
            <p className="mt-2 text-xs text-slate-400">Instant crypto-to-crypto swaps</p>
          </div>
        </div>
      </section>

      {/* Quick Navigation Cards */}
      <section className="grid gap-4 md:grid-cols-2">
        <Link
          to="/exchange"
          className="glass-panel group flex items-start justify-between gap-4 p-6 transition hover:border-emerald-400/40 hover:bg-slate-900/75"
        >
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25">
              <ArrowLeftRight size={20} />
            </div>
            <h3 className="text-lg font-semibold text-white">Exchange Calculator</h3>
            <p className="text-sm text-slate-400">
              Two-way I2C, C2I, and C2C calculator with coin swap, trade slip export, Discord vouch
              copying, and live trade history.
            </p>
          </div>
          <ArrowRight
            size={20}
            className="mt-1 shrink-0 text-slate-500 transition group-hover:translate-x-1 group-hover:text-emerald-300"
          />
        </Link>

        <Link
          to="/admin"
          className="glass-panel group flex items-start justify-between gap-4 p-6 transition hover:border-cyan-400/40 hover:bg-slate-900/75"
        >
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25">
              <ShieldCheck size={20} />
            </div>
            <h3 className="text-lg font-semibold text-white">Admin Console</h3>
            <p className="text-sm text-slate-400">
              Protected console to update exchange rates, increment or set vouch counts, log new
              trades, and manage history.
            </p>
          </div>
          <ArrowRight
            size={20}
            className="mt-1 shrink-0 text-slate-500 transition group-hover:translate-x-1 group-hover:text-cyan-300"
          />
        </Link>
      </section>
    </div>
  );
}
