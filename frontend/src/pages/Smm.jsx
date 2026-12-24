import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  ClipboardList,
  Home,
  Layers,
  Share2,
  TrendingUp,
} from 'lucide-react';

const PLANNED_MODULES = [
  {
    title: 'Service Catalog',
    description:
      'Browse social platforms, categories, per-1,000 rates, min/max quantities, and refill terms.',
    icon: Layers,
    status: 'Planned',
  },
  {
    title: 'Order Desk',
    description:
      'Submit target links and quantities with instant cost previews before sending orders.',
    icon: ClipboardList,
    status: 'Planned',
  },
  {
    title: 'Order Tracking',
    description:
      'Monitor start counts, remaining quantity, and live delivery status in one table.',
    icon: TrendingUp,
    status: 'Planned',
  },
];

export default function Smm() {
  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="surface-panel p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink-muted">
              <Share2 size={13} className="text-accent" />
              <span>Workspace Placeholder</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              SMM Services
            </h1>
            <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
              Dedicated space for social media marketing tools, service rates, and order tracking.
              This section is ready for provider integration without affecting Exchange or Admin
              features.
            </p>
          </div>

          <Link to="/exchange" className="btn-secondary shrink-0 self-start">
            <ArrowLeftRight size={15} />
            <span>Go to Exchange</span>
          </Link>
        </div>
      </section>

      {/* Planned Modules */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">Planned Modules</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {PLANNED_MODULES.map(({ title, description, icon: Icon, status }) => (
            <div key={title} className="surface-panel flex flex-col justify-between p-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-canvas text-accent">
                    <Icon size={18} />
                  </div>
                  <span className="rounded-md border border-line bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                    {status}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-ink">{title}</h3>
                <p className="text-sm leading-relaxed text-ink-muted">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Ready-to-wire Panel Layout */}
      <section className="surface-panel p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl space-y-2">
            <h2 className="text-lg font-semibold text-ink">Service Panel Status</h2>
            <p className="text-sm leading-relaxed text-ink-muted">
              No SMM provider is connected yet. Once backend endpoints are configured, service
              categories, pricing, and order submission controls will appear here.
            </p>
          </div>

          <div className="surface-subtle grid grid-cols-2 gap-4 p-4 sm:min-w-[280px]">
            <div>
              <span className="block text-xs text-ink-muted">Provider Status</span>
              <span className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-ink">
                <span className="h-2 w-2 rounded-full bg-accent" />
                Not Configured
              </span>
            </div>
            <div>
              <span className="block text-xs text-ink-muted">Active Services</span>
              <span className="tabular-nums-mono mt-1 block text-sm font-medium text-ink">0</span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-5">
          <Link to="/" className="btn-secondary">
            <Home size={15} />
            <span>Back to Home</span>
          </Link>
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
          >
            <span>Open Admin Console</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </div>
  );
}
