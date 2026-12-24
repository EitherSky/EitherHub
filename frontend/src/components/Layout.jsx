import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowLeftRight,
  Home,
  Menu,
  RefreshCw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Hub Home', icon: Home, end: true },
  { to: '/exchange', label: 'Exchange', icon: ArrowLeftRight },
  { to: '/smm', label: 'SMM', icon: Share2 },
  { to: '/admin', label: 'Admin Console', icon: ShieldCheck },
];

function StatusDot({ status }) {
  if (status === 'online') {
    return <span className="h-2 w-2 rounded-full bg-sage" />;
  }
  if (status === 'checking') {
    return <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />;
  }
  return <span className="h-2 w-2 rounded-full bg-terracotta" />;
}

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-elevated">
        <ArrowLeftRight className="text-accent" size={18} />
      </div>
      <div className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-ink">EitherHub</span>
        <span className="block text-[11px] font-medium text-ink-muted">Personal Hub &amp; Exchange</span>
      </div>
    </div>
  );
}

function ApiStatusBar({ status, statusText, onRefreshHealth }) {
  return (
    <div className="surface-subtle flex items-center justify-between gap-2 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <StatusDot status={status} />
        <span className="truncate text-xs font-medium text-ink-muted">{statusText}</span>
      </div>
      <button
        type="button"
        onClick={onRefreshHealth}
        title="Refresh API status"
        aria-label="Refresh API status"
        className="rounded-md p-1 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
      >
        <RefreshCw size={13} />
      </button>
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

  useEffect(() => {
    if (!mobileOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen]);

  const navLinkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm transition-colors ${
      isActive
        ? 'bg-accent font-semibold text-canvas'
        : 'font-medium text-ink-muted hover:bg-elevated hover:text-ink'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-line lg:bg-surface">
        <div className="border-b border-line px-5 py-5">
          <NavLink to="/">
            <BrandMark />
          </NavLink>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navLinkClass}>
              <Icon size={18} className="shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line p-4">
          <ApiStatusBar
            status={health.status}
            statusText={statusText}
            onRefreshHealth={onRefreshHealth}
          />
        </div>
      </aside>

      {/* Mobile Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <NavLink to="/" onClick={() => setMobileOpen(false)}>
            <BrandMark />
          </NavLink>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted">
              <StatusDot status={health.status} />
              <span className="hidden sm:inline">{statusText}</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              className="rounded-lg border border-line bg-canvas p-2 text-ink transition-colors hover:bg-elevated"
            >
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Backdrop */}
      <div
        aria-hidden="true"
        onClick={() => setMobileOpen(false)}
        className={`fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 lg:hidden ${
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Mobile Slide-In Side Drawer */}
      <aside
        id="mobile-nav-drawer"
        aria-label="Mobile navigation drawer"
        aria-hidden={!mobileOpen}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[82vw] flex-col border-r border-line bg-surface transition-transform duration-200 ease-out lg:hidden ${
          mobileOpen ? 'translate-x-0' : 'pointer-events-none -translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-4">
          <NavLink to="/" onClick={() => setMobileOpen(false)}>
            <BrandMark />
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg border border-line bg-canvas p-2 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Mobile navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={18} className="shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line p-4">
          <ApiStatusBar
            status={health.status}
            statusText={statusText}
            onRefreshHealth={onRefreshHealth}
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
          {children}
        </main>
        <footer className="border-t border-line px-4 py-4 text-center text-xs text-ink-muted sm:px-6 lg:px-10">
          EitherHub &mdash; Live INR &amp; Crypto Exchange Hub
        </footer>
      </div>
    </div>
  );
}
