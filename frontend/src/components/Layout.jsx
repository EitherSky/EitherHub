import React, { memo, useCallback, useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowLeftRight,
  Home,
  IndianRupee,
  Menu,
  PiggyBank,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserX,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Hub Home', icon: Home, end: true },
  { to: '/exchange', label: 'Exchange', icon: ArrowLeftRight },
  { to: '/smm', label: 'SMM', icon: Share2 },
  { to: '/udhaar', label: 'Udhaar', icon: IndianRupee },
  { to: '/blacklist', label: 'Blacklist', icon: UserX },
  { to: '/gullak', label: 'Gullak', icon: PiggyBank },
  { to: '/admin', label: 'Admin Console', icon: ShieldCheck },
];

const StatusDot = memo(function StatusDot({ status }) {
  if (status === 'online') {
    return <span className="h-2 w-2 rounded-full bg-success" />;
  }
  if (status === 'checking') {
    return <span className="h-2 w-2 rounded-full bg-ink-muted" />;
  }
  return <span className="h-2 w-2 rounded-full bg-danger" />;
});

const BrandMark = memo(function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-elevated">
        <ArrowLeftRight className="text-accent" size={16} />
      </div>
      <div className="leading-tight">
        <span className="block text-sm font-bold tracking-tight text-ink">EitherHub</span>
        <span className="block text-[11px] font-medium text-ink-muted">Exchange &amp; SMM</span>
      </div>
    </div>
  );
});

const ApiStatusBar = memo(function ApiStatusBar({ status, statusText, onRefreshHealth }) {
  return (
    <div className="surface-subtle flex items-center justify-between gap-2 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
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
});

const navLinkClass = ({ isActive }) =>
  `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm transition-colors ${
    isActive
      ? 'bg-accent font-semibold text-canvas'
      : 'font-medium text-ink-muted hover:bg-elevated hover:text-ink'
  }`;

export default function Layout({ children, health, onRefreshHealth }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const openMobile = useCallback(() => setMobileOpen(true), []);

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

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-line lg:bg-surface">
        <div className="border-b border-line px-5 py-4">
          <NavLink to="/">
            <BrandMark />
          </NavLink>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navLinkClass}>
              <Icon size={17} className="shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line p-3.5">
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
          <NavLink to="/" onClick={closeMobile}>
            <BrandMark />
          </NavLink>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted">
              <StatusDot status={health.status} />
              <span className="hidden sm:inline">{statusText}</span>
            </div>
            <button
              type="button"
              onClick={openMobile}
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

      {/* Mobile Backdrop (no opacity animation lag, instant clean overlay) */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={closeMobile}
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
        />
      )}

      {/* Mobile Slide-In Side Drawer (GPU-accelerated translateX only) */}
      <aside
        id="mobile-nav-drawer"
        aria-label="Mobile navigation drawer"
        aria-hidden={!mobileOpen}
        style={{
          transform: mobileOpen ? 'translateX(0)' : 'translateX(-100%)',
        }}
        className={`fixed inset-y-0 left-0 z-50 flex w-64 max-w-[82vw] flex-col border-r border-line bg-surface transition-transform duration-150 ease-out will-change-transform lg:hidden ${
          mobileOpen ? 'visible' : 'invisible pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <NavLink to="/" onClick={closeMobile}>
            <BrandMark />
          </NavLink>
          <button
            type="button"
            onClick={closeMobile}
            aria-label="Close navigation menu"
            className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Mobile navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={navLinkClass}
              onClick={closeMobile}
            >
              <Icon size={17} className="shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line p-3.5">
          <ApiStatusBar
            status={health.status}
            statusText={statusText}
            onRefreshHealth={onRefreshHealth}
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
        <footer className="border-t border-line px-4 py-4 text-center text-xs text-ink-muted sm:px-6 lg:px-10">
          EitherHub
        </footer>
      </div>
    </div>
  );
}
