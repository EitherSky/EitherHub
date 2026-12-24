import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, RefreshCw } from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';

const DEFAULT_FEATURED_RATES = [
  { key: 'followers', label: 'Instagram Followers', rate: 57 },
  { key: 'comments', label: 'Instagram Comments', rate: 62 },
  { key: 'likes', label: 'Instagram Likes', rate: 58 },
  { key: 'reach', label: 'Instagram Reach', rate: 11 },
  { key: 'views', label: 'Instagram Views', rate: 4 },
  { key: 'reposts', label: 'Instagram Reposts', rate: 53 },
  { key: 'shares', label: 'Instagram Shares', rate: 3 },
];

const QUANTITY_PRESETS = [500, 1000, 2500, 5000, 10000];

function formatRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '—');
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 4,
  });
}

function formatCost(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

const FeaturedRateCard = memo(function FeaturedRateCard({ item, isSelected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item.key)}
      className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
        isSelected
          ? 'border-accent bg-elevated'
          : 'border-line bg-canvas hover:border-accent/50 hover:bg-elevated'
      }`}
    >
      <span className="truncate text-sm font-medium text-ink">{item.label}</span>
      <span className="tabular-nums-mono shrink-0 text-sm font-bold text-ink">
        ₹{formatRate(item.rate)}
        <span className="ml-1 text-[11px] font-normal text-ink-muted">/ 1K</span>
      </span>
    </button>
  );
});

export default function Smm() {
  const cache = useDataCache();
  const initialRates = cache.getSmmFeaturedRates(true) || DEFAULT_FEATURED_RATES;

  const [rates, setRates] = useState(initialRates);
  const [loading, setLoading] = useState(() => !cache.getSmmFeaturedRates());
  const [error, setError] = useState('');

  // Cost calculator state
  const [selectedKey, setSelectedKey] = useState(() => initialRates[0]?.key || '');
  const [quantity, setQuantity] = useState('1000');

  const loadFeaturedRates = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = cache.getSmmFeaturedRates();
        if (cached && cached.length > 0) {
          setRates(cached);
          setSelectedKey((prev) =>
            cached.some((item) => item.key === prev) ? prev : cached[0].key
          );
          setLoading(false);
          return;
        }
      }

      setLoading(true);
      setError('');
      try {
        const data = await api.getSmmFeaturedRates();
        const list =
          Array.isArray(data?.rates) && data.rates.length > 0
            ? data.rates
            : DEFAULT_FEATURED_RATES;
        cache.setSmmFeaturedRates(list);
        setRates(list);
        setSelectedKey((prev) =>
          list.some((item) => item.key === prev) ? prev : list[0].key
        );
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [cache]
  );

  useEffect(() => {
    loadFeaturedRates(false);
  }, [loadFeaturedRates]);

  const handleSelectRate = useCallback((key) => {
    setSelectedKey(key);
  }, []);

  const selectedService = useMemo(() => {
    return rates.find((item) => item.key === selectedKey) || rates[0] || null;
  }, [rates, selectedKey]);

  const estimatedCost = useMemo(() => {
    if (!selectedService) return null;
    const qty = Number(quantity);
    const rate = Number(selectedService.rate);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) {
      return null;
    }
    return (qty / 1000) * rate;
  }, [selectedService, quantity]);

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            SMM Rates
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Current Instagram service rates per 1,000.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadFeaturedRates(true)}
          disabled={loading}
          className="btn-secondary self-start sm:self-auto"
        >
          <RefreshCw size={15} />
          <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger-light">
          {error}
        </div>
      )}

      {/* Featured Instagram Rates Grid */}
      <section className="surface-panel p-5" aria-label="Featured Instagram rates">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Featured Instagram Rates
          </h2>
          <span className="text-[11px] text-ink-muted">
            All prices per 1K · Tap to calculate
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {rates.map((item) => (
            <FeaturedRateCard
              key={item.key}
              item={item}
              isSelected={selectedService?.key === item.key}
              onSelect={handleSelectRate}
            />
          ))}
        </div>
      </section>

      {/* Cost Calculator */}
      <section className="surface-panel p-5 sm:p-6" aria-label="Cost calculator">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          <Calculator size={15} className="text-ink" />
          <span>Cost Calculator</span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3 md:items-end">
          <div>
            <label htmlFor="smm-calc-service" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Service
            </label>
            <select
              id="smm-calc-service"
              value={selectedService?.key || ''}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="field-input h-[44px]"
            >
              {rates.map((item) => (
                <option key={item.key} value={item.key} className="bg-surface text-ink">
                  {item.label} (₹{formatRate(item.rate)} / 1K)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="smm-calc-quantity" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Quantity
            </label>
            <input
              id="smm-calc-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="1000"
              className="field-input tabular-nums-mono h-[44px]"
            />
          </div>

          <div className="surface-subtle flex h-[64px] flex-col justify-center px-4 md:h-auto md:py-2.5">
            <span className="text-[11px] uppercase tracking-wider text-ink-muted">
              Estimated Cost
            </span>
            <p
              id="smm-calc-total"
              className="tabular-nums-mono text-2xl font-bold leading-tight text-ink"
            >
              {formatCost(estimatedCost)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {QUANTITY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setQuantity(String(preset))}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                Number(quantity) === preset
                  ? 'border-accent bg-accent text-canvas'
                  : 'border-line bg-canvas text-ink-muted hover:bg-elevated hover:text-ink'
              }`}
            >
              {preset.toLocaleString('en-IN')}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
