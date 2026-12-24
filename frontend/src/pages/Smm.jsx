import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, RefreshCw, X, Zap } from 'lucide-react';
import { api } from '../api.js';
import { useDataCache } from '../context/DataCacheContext.jsx';
import { evaluateExpression } from '../utils/parseExpression.js';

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
const SMM_QUICK_REGEX = /^([^\d+-]+?)(?:\s*[:=]\s*|\s+)([+-]?\s*(?:\d|\.\d)[0-9+\-.\s]*)$/;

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

function formatPreviewCost(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function normalizeToken(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\b(instagram|insta|ig)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripPlural(word) {
  return word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word;
}

function matchFeaturedService(keyword, rates) {
  const cleaned = normalizeToken(keyword);
  if (!cleaned || !Array.isArray(rates) || rates.length === 0) return null;

  const singular = stripPlural(cleaned);

  const exactKey = rates.find((item) => {
    const k = normalizeToken(item.key);
    return k === cleaned || stripPlural(k) === singular;
  });
  if (exactKey) return exactKey;

  const exactLabel = rates.find((item) => {
    const l = normalizeToken(item.label);
    return l === cleaned || stripPlural(l) === singular;
  });
  if (exactLabel) return exactLabel;

  const prefixMatch = rates.find((item) => {
    const k = normalizeToken(item.key);
    const l = normalizeToken(item.label);
    return (
      k.startsWith(cleaned) ||
      l.startsWith(cleaned) ||
      k.startsWith(singular) ||
      l.startsWith(singular)
    );
  });
  if (prefixMatch) return prefixMatch;

  return (
    rates.find((item) => {
      const k = normalizeToken(item.key);
      const l = normalizeToken(item.label);
      return (
        (k && (k.includes(cleaned) || cleaned.includes(k))) ||
        (l && (l.includes(cleaned) || cleaned.includes(l)))
      );
    }) || null
  );
}

function parseSmmQuickPaste(raw, rates) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const match = SMM_QUICK_REGEX.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      partial: false,
      service: null,
      quantity: null,
      cost: null,
      error: 'Use format: followers 1000+500',
    };
  }

  const keyword = match[1].trim();
  const expr = match[2].trim();
  const service = matchFeaturedService(keyword, rates);

  if (!service) {
    return {
      valid: false,
      partial: false,
      service: null,
      quantity: null,
      cost: null,
      error: `No matching service found for "${keyword}".`,
    };
  }

  const parsed = evaluateExpression(expr);
  if (!parsed.valid && !parsed.partial) {
    return {
      valid: false,
      partial: false,
      service,
      quantity: null,
      cost: null,
      error: parsed.error,
    };
  }

  if (parsed.total !== null && parsed.total <= 0) {
    return {
      valid: false,
      partial: parsed.partial,
      service,
      quantity: parsed.total,
      cost: null,
      error: parsed.partial ? parsed.error : 'Quantity must be greater than 0.',
    };
  }

  const qty = parsed.total;
  const cost = qty !== null ? (qty / 1000) * Number(service.rate) : null;

  return {
    valid: parsed.valid,
    partial: parsed.partial,
    service,
    quantity: qty,
    cost,
    error: parsed.error,
  };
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

  // Cost calculator & quick paste state
  const [quickPaste, setQuickPaste] = useState('');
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

  const quickPreview = useMemo(
    () => parseSmmQuickPaste(quickPaste, rates),
    [quickPaste, rates]
  );

  function handleQuickPasteChange(value) {
    setQuickPaste(value);
    const parsed = parseSmmQuickPaste(value, rates);
    if (parsed?.valid && parsed.service && parsed.quantity > 0) {
      setSelectedKey(parsed.service.key);
      setQuantity(String(parsed.quantity));
    }
  }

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

      {/* Quick Paste */}
      <section className="surface-panel p-4 sm:p-5" aria-label="Quick paste SMM calculator">
        <div className="mb-2 flex items-center justify-between gap-2">
          <label
            htmlFor="smm-quick-paste"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"
          >
            <Zap size={13} className="text-ink" />
            <span>Quick Paste</span>
          </label>
          <span className="text-[11px] text-ink-muted">
            e.g. followers 1000+500
          </span>
        </div>

        <div className="relative">
          <input
            id="smm-quick-paste"
            type="text"
            value={quickPaste}
            onChange={(e) => handleQuickPasteChange(e.target.value)}
            placeholder="followers 1000+500, likes 5000, views 10000"
            autoComplete="off"
            spellCheck={false}
            className="field-input h-[42px] pr-9 text-sm"
          />
          {quickPaste && (
            <button
              type="button"
              onClick={() => setQuickPaste('')}
              aria-label="Clear quick paste"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {quickPreview && (
          <div className="mt-2 min-h-[20px] text-xs">
            {quickPreview.service && quickPreview.quantity !== null && quickPreview.cost !== null ? (
              <p className="tabular-nums-mono text-ink-muted">
                <span className="font-medium text-ink">{quickPreview.service.label}</span>
                {' × '}
                <span>{quickPreview.quantity.toLocaleString('en-IN')}</span>
                {' → '}
                <span className="font-semibold text-success-light">
                  {formatPreviewCost(quickPreview.cost)}
                </span>
                {quickPreview.partial && (
                  <span className="ml-2 font-sans text-ink-muted">
                    (keep typing after + / -)
                  </span>
                )}
              </p>
            ) : (
              <p className="text-danger-light">{quickPreview.error}</p>
            )}
          </div>
        )}
      </section>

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
