import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowLeftRight,
  Home,
  Menu,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Hub Home', icon: Home, end: true },
  { to: '/exchange', label: 'Exchange', icon: ArrowLeftRight },
  { to: '/admin', label: 'Admin Console', icon: ShieldCheck },
];

function StatusDot({ status }) {
  if (status === 'online') {
    return <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />;
  }
  if (status === 'checking') {
    return <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />;
  }
  return <span className="h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.7)]" />;
}

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 ring-1 ring-emerald-400/30">
        <ArrowLeftRight className="h-4.5 w-4.5 text-emerald-300" size={18} />
      </div>
      <div className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-slate-50">EitherHub</span>
        <span className="block text-[11px] font-medium text-slate-400">Personal Hub &amp; Exchange</span>
      </div>
    </div>
  );
}

export default function Layout({ children, health, onRefreshHealth }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const statusText =
    health.status === 'online'
      ? health.db?.connected
        ? 'API & DB Online'
        : 'API Online (DB Pending)'
      : health.status === 'checking'
      ? 'Checking API…'
      : 'API Offline';

  const navLinkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
      isActive
        ? 'bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30'
        : 'text-slate-300 hover:bg-white/5 hover:text-white'
    }`;

  return (
    <div className="min-h-screen lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-white/10 lg:bg-slate-950/60 lg:backdrop-blur-xl">
        <div className="border-b border-white/10 px-5 py-5">
          <NavLink to="/">
            <BrandMark />
          </NavLink>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navLinkClass}>
              <Icon size={18} className="shrink-0 opacity-90" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="glass-subtle flex items-center justify-between gap-2 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <StatusDot status={health.status} />
              <span className="truncate text-xs font-medium text-slate-300">{statusText}</span>
            </div>
            <button
              type="button"
              onClick={onRefreshHealth}
              title="Refresh API status"
              aria-label="Refresh API status"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/80 backdrop-blur-xl lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <NavLink to="/" onClick={() => setMobileOpen(false)}>
            <BrandMark />
          </NavLink>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300">
              <StatusDot status={health.status} />
              <span className="hidden sm:inline">{statusText}</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-200 transition hover:bg-white/10"
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="space-y-1 border-t border-white/10 px-4 py-3" aria-label="Mobile navigation">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={18} className="shrink-0 opacity-90" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
          {children}
        </main>
        <footer className="border-t border-white/[0.06] px-4 py-4 text-center text-xs text-slate-500 sm:px-6 lg:px-10">
          EitherHub &mdash; Live INR &amp; Crypto Exchange Hub
        </footer>
      </div>
    </div>
  );
}
