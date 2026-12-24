import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Layers,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 250;

const DEFAULT_FEATURED_RATES = [
  { key: 'followers', label: 'Instagram Followers', rate: 57 },
  { key: 'comments', label: 'Instagram Comments', rate: 62 },
  { key: 'likes', label: 'Instagram Likes', rate: 58 },
  { key: 'reach', label: 'Instagram Reach', rate: 11 },
  { key: 'views', label: 'Instagram Views', rate: 4 },
  { key: 'reposts', label: 'Instagram Reposts', rate: 53 },
  { key: 'shares', label: 'Instagram Shares', rate: 3 },
];

function formatFeaturedRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '—');
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(4)));
}

const FeaturedRateCard = memo(function FeaturedRateCard({ item, isActive, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
        isActive
          ? 'border-accent bg-elevated'
          : 'border-line bg-canvas hover:border-accent/50 hover:bg-elevated'
      }`}
    >
      <span className="truncate text-xs font-medium text-ink">{item.label}</span>
      <span className="tabular-nums-mono shrink-0 text-sm font-bold text-ink">
        ₹{formatFeaturedRate(item.rate)}
        <span className="ml-0.5 text-[10px] font-normal text-ink-muted">/1K</span>
      </span>
    </button>
  );
});

function formatRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '—');
  if (num === 0) return '0.00';
  if (num < 0.01) return num.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
  if (num < 1) return num.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function formatInt(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString('en-IN') : '—';
}

function statusBadgeClass(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized.includes('complete')) {
    return 'border-success/30 bg-success/10 text-success-light';
  }
  if (
    normalized.includes('cancel') ||
    normalized.includes('refund') ||
    normalized.includes('fail') ||
    normalized.includes('error')
  ) {
    return 'border-danger/35 bg-danger/10 text-danger-light';
  }
  return 'border-accent/35 bg-accent/10 text-accent-hover';
}

const ServiceRow = memo(function ServiceRow({ service, isSelected, onSelect }) {
  return (
    <tr className={isSelected ? 'bg-elevated' : 'hover:bg-elevated/60'}>
      <td className="tabular-nums-mono whitespace-nowrap px-5 py-3 text-xs font-semibold text-accent">
        #{service.service}
      </td>
      <td className="max-w-[380px] px-5 py-3">
        <p className="font-medium leading-snug text-ink">{service.name}</p>
        <p className="mt-0.5 truncate text-xs text-ink-muted">{service.category}</p>
      </td>
      <td className="tabular-nums-mono whitespace-nowrap px-5 py-3 font-medium text-ink">
        {formatRate(service.rate)}
      </td>
      <td className="tabular-nums-mono whitespace-nowrap px-5 py-3 text-xs text-ink-muted">
        {formatInt(service.min)} / {formatInt(service.max)}
      </td>
      <td className="whitespace-nowrap px-5 py-3">
        {service.refill ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-medium text-success-light">
            <ShieldCheck size={12} />
            Refill
          </span>
        ) : (
          <span className="text-xs text-ink-muted">—</span>
        )}
      </td>
      <td className="whitespace-nowrap px-5 py-3 text-right">
        <button
          type="button"
          onClick={() => onSelect(service)}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            isSelected
              ? 'bg-accent text-canvas hover:bg-accent-hover'
              : 'border border-line bg-canvas text-ink hover:border-accent/60 hover:bg-elevated'
          }`}
        >
          {isSelected ? 'Selected' : 'Select'}
        </button>
      </td>
    </tr>
  );
});

export default function Smm() {
  const cache = useDataCache();
  const orderSectionRef = useRef(null);
  const catalogSectionRef = useRef(null);

  const initialCache = cache.getSmmServices(true);
  const [services, setServices] = useState(() => initialCache?.services || []);
  const [cachedAt, setCachedAt] = useState(() => initialCache?.cachedAt || '');
  const [loadingServices, setLoadingServices] = useState(() => !cache.getSmmServices());
  const [servicesError, setServicesError] = useState('');
  const [featuredRates, setFeaturedRates] = useState(
    () => cache.getSmmFeaturedRates(true) || DEFAULT_FEATURED_RATES
  );

  // Filtering & pagination
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [activeFeatured, setActiveFeatured] = useState('');

  // Order form
  const [orderForm, setOrderForm] = useState(() => ({
    service: initialCache?.services?.[0] ? String(initialCache.services[0].service) : '',
    link: '',
    quantity: '',
  }));
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderResult, setOrderResult] = useState(null);

  // Order status check
  const [statusOrderId, setStatusOrderId] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusResult, setStatusResult] = useState(null);

  // 250ms debounce for search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setCurrentPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadFeaturedRates = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = cache.getSmmFeaturedRates();
        if (cached && cached.length > 0) {
          setFeaturedRates(cached);
          return;
        }
      }

      try {
        const data = await api.getSmmFeaturedRates();
        if (Array.isArray(data?.rates) && data.rates.length > 0) {
          cache.setSmmFeaturedRates(data.rates);
          setFeaturedRates(data.rates);
        }
      } catch {
        // Keep cached or default featured rates quietly if endpoint is unreachable
      }
    },
    [cache]
  );

  const loadServices = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = cache.getSmmServices();
        if (cached) {
          setServices(cached.services);
          setCachedAt(cached.cachedAt || '');
          setLoadingServices(false);
          setOrderForm((prev) => {
            if (prev.service || cached.services.length === 0) return prev;
            return { ...prev, service: String(cached.services[0].service) };
          });
          return;
        }
      }

      setLoadingServices(true);
      setServicesError('');
      try {
        const data = await api.getSmmServices();
        const list = Array.isArray(data) ? data : Array.isArray(data?.services) ? data.services : [];
        const syncedAt = data?.cachedAt || new Date().toISOString();
        cache.setSmmServices({ services: list, cachedAt: syncedAt });
        setServices(list);
        setCachedAt(syncedAt);
        setOrderForm((prev) => {
          if (prev.service || list.length === 0) return prev;
          return { ...prev, service: String(list[0].service) };
        });
      } catch (err) {
        setServicesError(err.message);
      } finally {
        setLoadingServices(false);
      }
    },
    [cache]
  );

  useEffect(() => {
    loadServices(false);
    loadFeaturedRates(false);
  }, [loadServices, loadFeaturedRates]);

  const categories = useMemo(() => {
    const set = new Set();
    for (const s of services) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = debouncedSearch;
    const hasCategory = categoryFilter !== 'ALL';
    if (!hasCategory && !q) return services;

    return services.filter((s) => {
      if (hasCategory && s.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.service).toLowerCase().includes(q) ||
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.category || '').toLowerCase().includes(q)
      );
    });
  }, [services, categoryFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const pageServices = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredServices.slice(start, start + PAGE_SIZE);
  }, [filteredServices, safePage]);

  const selectedService = useMemo(() => {
    const id = String(orderForm.service || '').trim();
    if (!id) return null;
    return services.find((s) => String(s.service) === id) || null;
  }, [services, orderForm.service]);

  const estimatedCost = useMemo(() => {
    if (!selectedService) return null;
    const qty = Number(orderForm.quantity);
    const rate = Number(selectedService.rate);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate)) return null;
    return (qty / 1000) * rate;
  }, [selectedService, orderForm.quantity]);

  const handleSelectService = useCallback((service) => {
    setOrderForm((prev) => ({
      ...prev,
      service: String(service.service),
      quantity:
        prev.quantity &&
        Number(prev.quantity) >= (service.min || 0) &&
        (!service.max || Number(prev.quantity) <= service.max)
          ? prev.quantity
          : service.min > 0
          ? String(service.min)
          : prev.quantity,
    }));
    setOrderError('');
    setOrderResult(null);
    orderSectionRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, []);

  const handleSelectFeaturedRate = useCallback(
    (item) => {
      const lowerLabel = String(item.label || '').toLowerCase();
      const keyword = String(item.key || lowerLabel.split(/\s+/).pop() || '').toLowerCase();
      setActiveFeatured(item.key || item.label);

      const matchedCategory = categories.find((cat) => {
        const lower = cat.toLowerCase();
        return lower.includes('instagram') && keyword && lower.includes(keyword);
      });

      if (matchedCategory) {
        setCategoryFilter(matchedCategory);
        setSearchInput('');
        setDebouncedSearch('');
      } else {
        setCategoryFilter('ALL');
        setSearchInput(item.label);
        setDebouncedSearch(lowerLabel);
      }
      setCurrentPage(1);

      // Select a matching loaded service if available
      const match =
        services.find((s) => {
          const name = String(s.name || '').toLowerCase();
          const cat = String(s.category || '').toLowerCase();
          return (
            (name.includes('instagram') || cat.includes('instagram')) &&
            keyword &&
            (name.includes(keyword) || cat.includes(keyword))
          );
        }) || services.find((s) => String(s.name || '').toLowerCase().includes(lowerLabel));

      if (match) {
        setOrderForm((prev) => ({
          ...prev,
          service: String(match.service),
          quantity:
            prev.quantity &&
            Number(prev.quantity) >= (match.min || 0) &&
            (!match.max || Number(prev.quantity) <= match.max)
              ? prev.quantity
              : match.min > 0
              ? String(match.min)
              : prev.quantity,
        }));
        setOrderError('');
        setOrderResult(null);
      }

      catalogSectionRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
    },
    [categories, services]
  );

  async function handleSubmitOrder(e) {
    e.preventDefault();
    setOrderError('');
    setOrderResult(null);

    const serviceId = Number(orderForm.service);
    const quantity = Number(orderForm.quantity);
    const link = orderForm.link.trim();

    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      setOrderError('Please enter a valid numeric Service ID.');
      return;
    }
    if (!link) {
      setOrderError('Please enter a target URL.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setOrderError('Quantity must be a positive whole number.');
      return;
    }
    if (selectedService) {
      if (selectedService.min > 0 && quantity < selectedService.min) {
        setOrderError(
          `Minimum quantity for service #${selectedService.service} is ${formatInt(selectedService.min)}.`
        );
        return;
      }
      if (selectedService.max > 0 && quantity > selectedService.max) {
        setOrderError(
          `Maximum quantity for service #${selectedService.service} is ${formatInt(selectedService.max)}.`
        );
        return;
      }
    }

    setSubmittingOrder(true);
    try {
      const result = await api.createSmmOrder({
        service: serviceId,
        link,
        quantity,
      });
      setOrderResult(result);
      setStatusOrderId(String(result.order));
      setOrderForm((prev) => ({ ...prev, link: '', quantity: '' }));
    } catch (err) {
      setOrderError(err.message);
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleCheckStatus(e) {
    e.preventDefault();
    const trimmed = statusOrderId.trim();
    if (!trimmed) {
      setStatusError('Please enter an Order ID.');
      return;
    }

    setCheckingStatus(true);
    setStatusError('');
    setStatusResult(null);
    try {
      const data = await api.getSmmStatus(trimmed);
      setStatusResult(data);
    } catch (err) {
      setStatusError(err.message);
    } finally {
      setCheckingStatus(false);
    }
  }

  const pageStart = filteredServices.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const pageEnd = Math.min(safePage * PAGE_SIZE, filteredServices.length);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            SMM Services
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Browse live EasySmmPanel services, place orders, and check delivery status.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          {cachedAt && (
            <span className="hidden text-xs text-ink-muted sm:inline">
              Synced {new Date(cachedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              loadServices(true);
              loadFeaturedRates(true);
            }}
            disabled={loadingServices}
            className="btn-secondary"
          >
            <RefreshCw size={15} />
            <span>{loadingServices ? 'Loading…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {servicesError && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger-light">
          {servicesError}
        </div>
      )}

      {/* Featured Instagram Rates */}
      <section className="surface-panel p-4 sm:p-5" aria-label="Featured Instagram rates">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Featured Instagram Rates
          </h2>
          <span className="text-[11px] text-ink-muted">
            All rates per 1K · Tap to filter catalog
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {featuredRates.map((item) => (
            <FeaturedRateCard
              key={item.key || item.label}
              item={item}
              isActive={activeFeatured === (item.key || item.label)}
              onSelect={handleSelectFeaturedRate}
            />
          ))}
        </div>
      </section>

      {/* Order Form & Order Status Check */}
      <div ref={orderSectionRef} className="grid gap-6 scroll-mt-20 lg:grid-cols-5">
        {/* New Order Form */}
        <section className="surface-panel p-5 sm:p-6 lg:col-span-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
            <ClipboardList size={15} />
            <span>Place New Order</span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Select a service from the catalog below or enter a Service ID directly.
          </p>

          {orderResult && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success-light">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>
                  Order placed successfully. Order ID:{' '}
                  <strong className="tabular-nums-mono text-ink">#{orderResult.order}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStatusOrderId(String(orderResult.order))}
                className="text-xs font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
              >
                Use in Status Check
              </button>
            </div>
          )}

          {orderError && (
            <div className="mt-4 rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger-light">
              {orderError}
            </div>
          )}

          <form onSubmit={handleSubmitOrder} className="mt-5 space-y-4">
            <div>
              <label htmlFor="smm-service-id" className="mb-1.5 block text-xs font-medium text-ink-muted">
                Service ID
              </label>
              <input
                id="smm-service-id"
                type="number"
                min="1"
                step="1"
                value={orderForm.service}
                onChange={(e) => setOrderForm((prev) => ({ ...prev, service: e.target.value }))}
                placeholder="e.g. 1234"
                className="field-input tabular-nums-mono"
                required
              />
              {selectedService ? (
                <div className="mt-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-medium text-ink">
                      #{selectedService.service} — {selectedService.name}
                    </span>
                    {selectedService.refill && (
                      <span className="shrink-0 rounded border border-success/30 bg-success/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-success-light">
                        Refill
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-ink-muted">
                    {selectedService.category} · Rate:{' '}
                    <span className="tabular-nums-mono text-accent-hover">
                      {formatRate(selectedService.rate)} / 1K
                    </span>{' '}
                    · Min/Max:{' '}
                    <span className="tabular-nums-mono text-ink">
                      {formatInt(selectedService.min)} – {formatInt(selectedService.max)}
                    </span>
                  </p>
                </div>
              ) : orderForm.service ? (
                <p className="mt-1.5 text-xs text-ink-muted">
                  Service ID not found in the loaded catalog. Double-check the ID before ordering.
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="smm-link" className="mb-1.5 block text-xs font-medium text-ink-muted">
                Target Link
              </label>
              <input
                id="smm-link"
                type="url"
                value={orderForm.link}
                onChange={(e) => setOrderForm((prev) => ({ ...prev, link: e.target.value }))}
                placeholder="https://instagram.com/..."
                className="field-input"
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="smm-quantity" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  Quantity
                </label>
                <input
                  id="smm-quantity"
                  type="number"
                  min={selectedService?.min > 0 ? selectedService.min : 1}
                  max={selectedService?.max > 0 ? selectedService.max : undefined}
                  step="1"
                  value={orderForm.quantity}
                  onChange={(e) => setOrderForm((prev) => ({ ...prev, quantity: e.target.value }))}
                  placeholder={selectedService?.min > 0 ? String(selectedService.min) : '1000'}
                  className="field-input tabular-nums-mono"
                  required
                />
                {selectedService && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Range: {formatInt(selectedService.min)} – {formatInt(selectedService.max)}
                  </p>
                )}
              </div>

              <div className="surface-subtle flex flex-col justify-center px-4 py-3">
                <span className="text-[11px] uppercase tracking-wider text-ink-muted">
                  Estimated Cost
                </span>
                <p className="tabular-nums-mono mt-1 text-2xl font-bold text-accent-hover">
                  {estimatedCost !== null ? formatRate(estimatedCost) : '—'}
                </p>
                <span className="mt-0.5 text-[11px] text-ink-muted">
                  {selectedService ? 'Based on listed rate / 1K' : 'Select a service to estimate'}
                </span>
              </div>
            </div>

            <div className="pt-1">
              <button
                id="smm-submit-order-btn"
                type="submit"
                disabled={submittingOrder}
                className="btn-primary w-full sm:w-auto"
              >
                <Send size={16} />
                <span>{submittingOrder ? 'Placing Order…' : 'Submit Order'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Order Status Check */}
        <section className="surface-panel flex flex-col p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
            <Search size={15} />
            <span>Order Status Check</span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Enter an Order ID to view live delivery progress.
          </p>

          <form onSubmit={handleCheckStatus} className="mt-5 space-y-3">
            <div>
              <label htmlFor="smm-status-order-id" className="mb-1.5 block text-xs font-medium text-ink-muted">
                Order ID
              </label>
              <div className="flex gap-2">
                <input
                  id="smm-status-order-id"
                  type="text"
                  value={statusOrderId}
                  onChange={(e) => setStatusOrderId(e.target.value)}
                  placeholder="Enter order ID"
                  className="field-input tabular-nums-mono"
                  required
                />
                <button
                  id="smm-check-status-btn"
                  type="submit"
                  disabled={checkingStatus}
                  className="btn-primary shrink-0"
                >
                  {checkingStatus ? 'Checking…' : 'Check'}
                </button>
              </div>
            </div>
          </form>

          {statusError && (
            <div className="mt-4 rounded-lg border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-light">
              {statusError}
            </div>
          )}

          {statusResult ? (
            <div className="surface-subtle mt-5 space-y-2.5 p-4 text-sm">
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Order ID</span>
                <span className="tabular-nums-mono font-semibold text-ink">
                  #{statusResult.order}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Status</span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(
                    statusResult.status
                  )}`}
                >
                  {statusResult.status}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Charge</span>
                <span className="tabular-nums-mono text-ink">
                  {statusResult.charge !== null ? statusResult.charge : '—'}
                  {statusResult.currency ? ` ${statusResult.currency}` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-muted">Start Count</span>
                <span className="tabular-nums-mono text-ink">
                  {statusResult.start_count !== null ? formatInt(statusResult.start_count) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Remains</span>
                <span className="tabular-nums-mono text-accent-hover">
                  {statusResult.remains !== null ? formatInt(statusResult.remains) : '—'}
                </span>
              </div>
            </div>
          ) : (
            <div className="surface-subtle mt-5 flex flex-1 items-center justify-center p-6 text-center text-xs text-ink-muted">
              Status details will appear here after lookup.
            </div>
          )}
        </section>
      </div>

      {/* Live Services Catalog */}
      <section ref={catalogSectionRef} className="surface-panel scroll-mt-20 overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Layers size={17} className="text-accent" />
                <h2 className="text-lg font-semibold text-ink">Service Catalog</h2>
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {loadingServices && services.length === 0
                  ? 'Loading live services…'
                  : filteredServices.length === 0
                  ? `0 matching services (${services.length} total).`
                  : `Showing ${pageStart}–${pageEnd} of ${filteredServices.length} matching services (${services.length} total).`}
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative sm:w-64">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="smm-search-input"
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setActiveFeatured('');
                  }}
                  placeholder="Search ID, name, or category"
                  className="field-input py-2 pl-9 text-xs sm:text-sm"
                />
              </div>

              <select
                id="smm-category-filter"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setActiveFeatured('');
                  setCurrentPage(1);
                }}
                aria-label="Filter by category"
                className="field-input py-2 text-xs sm:w-60 sm:text-sm"
              >
                <option value="ALL" className="bg-surface text-ink">
                  All Categories ({categories.length})
                </option>
                {categories.map((cat) => (
                  <option key={cat} value={cat} className="bg-surface text-ink">
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3">ID</th>
                <th className="px-5 py-3">Service</th>
                <th className="px-5 py-3">Rate / 1K</th>
                <th className="px-5 py-3">Min / Max</th>
                <th className="px-5 py-3">Refill</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            {pageServices.length > 0 && (
              <tbody className="divide-y divide-line">
                {pageServices.map((service) => (
                  <ServiceRow
                    key={service.service}
                    service={service}
                    isSelected={String(orderForm.service) === String(service.service)}
                    onSelect={handleSelectService}
                  />
                ))}
              </tbody>
            )}
          </table>
        </div>

        {pageServices.length === 0 && (
          <div className="px-5 py-10 text-center text-sm text-ink-muted">
            {loadingServices
              ? 'Loading services from EasySmmPanel…'
              : servicesError
              ? 'Services could not be loaded. Check SMM_API_KEY configuration on the backend.'
              : 'No services match your current search or category filter.'}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5">
            <span className="tabular-nums-mono text-xs text-ink-muted">
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
