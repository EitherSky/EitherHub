import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, X, Zap } from 'lucide-react';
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
      error: 'Use format: followers 1500 or views 5000+5000',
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
      onClick={() => onSelect(item)}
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
  const [quickPaste, setQuickPaste] = useState('');

  const loadFeaturedRates = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = cache.getSmmFeaturedRates();
        if (cached && cached.length > 0) {
          setRates(cached);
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

  const parsed = useMemo(
    () => parseSmmQuickPaste(quickPaste, rates),
    [quickPaste, rates]
  );

  const handleSelectRate = useCallback((item) => {
    const token = normalizeToken(item.key) || normalizeToken(item.label) || item.key;
    setQuickPaste(`${token} 1000`);
  }, []);

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            SMM Rates
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Paste a service and quantity for an instant INR cost estimate.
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

      {/* Quick Paste + Instant Estimated Cost */}
      <section className="surface-panel p-5 sm:p-6" aria-label="Quick paste SMM calculator">
        <div className="grid gap-4 md:grid-cols-[1fr_220px] md:items-stretch">
          <div className="flex flex-col justify-center">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="smm-quick-paste"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                <Zap size={13} className="text-ink" />
                <span>Quick Paste</span>
              </label>
              <span className="text-[11px] text-ink-muted">
                followers 1500 · views 5000+5000
              </span>
            </div>

            <div className="relative">
              <input
                id="smm-quick-paste"
                type="text"
                value={quickPaste}
                onChange={(e) => setQuickPaste(e.target.value)}
                placeholder="followers 1500, likes 5000, views 5000+5000"
                autoComplete="off"
                spellCheck={false}
                className="field-input h-[48px] pr-10 text-base"
              />
              {quickPaste && (
                <button
                  type="button"
                  onClick={() => setQuickPaste('')}
                  aria-label="Clear quick paste"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {parsed && (
              <div className="mt-2 min-h-[18px] text-xs">
                {parsed.service && parsed.quantity !== null && parsed.cost !== null ? (
                  <p className="tabular-nums-mono text-ink-muted">
                    <span className="font-medium text-ink">{parsed.service.label}</span>
                    {' × '}
                    <span>{parsed.quantity.toLocaleString('en-IN')}</span>
                    {' @ ₹'}
                    <span>{formatRate(parsed.service.rate)}</span>
                    {' / 1K'}
                    {parsed.partial && (
                      <span className="ml-2 font-sans text-ink-muted">
                        (keep typing after + / -)
                      </span>
                    )}
                  </p>
                ) : (
                  <p className={parsed.partial ? 'text-ink-muted' : 'text-danger-light'}>
                    {parsed.error}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="surface-subtle flex flex-col justify-center px-4 py-3">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Estimated Cost (₹)
            </span>
            <p
              id="smm-calc-total"
              className="tabular-nums-mono mt-1 text-3xl font-bold leading-tight text-ink"
            >
              {parsed?.cost !== null && parsed?.cost !== undefined
                ? formatCost(parsed.cost)
                : '—'}
            </p>
            <span className="mt-0.5 truncate text-[11px] text-ink-muted">
              {parsed?.service ? parsed.service.label : 'Paste or tap a service below'}
            </span>
          </div>
        </div>
      </section>

      {/* Featured Instagram Rates Grid (MongoDB-backed only) */}
      <section className="surface-panel p-5" aria-label="Featured Instagram rates">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Featured Instagram Rates
          </h2>
          <span className="text-[11px] text-ink-muted">
            All prices per 1K · Tap to fill
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {rates.map((item) => (
            <FeaturedRateCard
              key={item.key}
              item={item}
              isSelected={parsed?.service?.key === item.key}
              onSelect={handleSelectRate}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
