import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
const QUANTITY_ONLY_REGEX = /^[+-]?\s*(?:\d|\.\d)[0-9+\-.\s]*$/;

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

function getServiceToken(item) {
  return normalizeToken(item?.key) || normalizeToken(item?.label) || String(item?.key || '');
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

function parseSmmQuickPaste(raw, rates, currentService) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const match = SMM_QUICK_REGEX.exec(trimmed);
  if (match) {
    const keyword = match[1].trim();
    const expr = match[2].trim();
    const service = matchFeaturedService(keyword, rates);

    if (!service) {
      return {
        valid: false,
        partial: false,
        service: null,
        expr,
        error: `No matching service found for "${keyword}".`,
      };
    }

    const parsed = evaluateExpression(expr);
    if (!parsed.valid && !parsed.partial) {
      return {
        valid: false,
        partial: false,
        service,
        expr,
        error: parsed.error,
      };
    }

    return {
      valid: parsed.valid,
      partial: parsed.partial,
      service,
      expr,
      error: parsed.partial ? parsed.error : '',
    };
  }

  if (QUANTITY_ONLY_REGEX.test(trimmed)) {
    const parsed = evaluateExpression(trimmed);
    return {
      valid: parsed.valid,
      partial: parsed.partial,
      service: currentService || rates[0] || null,
      expr: trimmed,
      error: parsed.valid || parsed.partial ? '' : parsed.error,
    };
  }

  const serviceOnly = matchFeaturedService(trimmed, rates);
  if (serviceOnly) {
    return {
      valid: true,
      partial: false,
      service: serviceOnly,
      expr: null,
      error: '',
    };
  }

  return {
    valid: false,
    partial: false,
    service: null,
    expr: null,
    error: 'Use format: followers 1500, views 5000+5000, or 1500',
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
  const [selectedKey, setSelectedKey] = useState(() => initialRates[0]?.key || 'followers');
  const [quantityExpr, setQuantityExpr] = useState('1000');

  const quantityInputRef = useRef(null);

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

  const selectedService = useMemo(
    () => rates.find((item) => item.key === selectedKey) || rates[0] || null,
    [rates, selectedKey]
  );

  const quickParsed = useMemo(
    () => parseSmmQuickPaste(quickPaste, rates, selectedService),
    [quickPaste, rates, selectedService]
  );

  const quantityEval = useMemo(() => {
    const trimmed = String(quantityExpr ?? '').trim();
    if (!trimmed) {
      return { valid: false, partial: false, quantity: null, error: 'Enter a quantity.' };
    }
    const parsed = evaluateExpression(trimmed);
    if (!parsed.valid && !parsed.partial) {
      return { valid: false, partial: false, quantity: null, error: parsed.error };
    }
    if (parsed.total !== null && parsed.total <= 0) {
      return {
        valid: false,
        partial: parsed.partial,
        quantity: parsed.total,
        error: parsed.partial ? parsed.error : 'Quantity must be greater than 0.',
      };
    }
    return {
      valid: parsed.valid,
      partial: parsed.partial,
      quantity: parsed.total,
      error: parsed.partial ? parsed.error : '',
    };
  }, [quantityExpr]);

  const estimatedCost = useMemo(() => {
    if (!selectedService || quantityEval.quantity === null || quantityEval.quantity <= 0) {
      return null;
    }
    return (quantityEval.quantity / 1000) * Number(selectedService.rate);
  }, [selectedService, quantityEval.quantity]);

  const handleQuickPasteChange = useCallback(
    (value) => {
      setQuickPaste(value);
      const nextParsed = parseSmmQuickPaste(value, rates, selectedService);
      if (!nextParsed) return;

      if (nextParsed.service) {
        setSelectedKey(nextParsed.service.key);
      }
      if (nextParsed.expr !== null) {
        setQuantityExpr(nextParsed.expr);
      }
    },
    [rates, selectedService]
  );

  const handleServiceChange = useCallback(
    (nextKey) => {
      setSelectedKey(nextKey);
      const nextService = rates.find((item) => item.key === nextKey);
      if (!nextService) return;
      const token = getServiceToken(nextService);
      const qtyPart = String(quantityExpr ?? '').trim() || '1000';
      setQuickPaste(`${token} ${qtyPart}`);
    },
    [rates, quantityExpr]
  );

  const handleQuantityChange = useCallback(
    (value) => {
      setQuantityExpr(value);
      if (!selectedService) return;
      const token = getServiceToken(selectedService);
      const trimmed = value.trim();
      setQuickPaste(trimmed ? `${token} ${trimmed}` : token);
    },
    [selectedService]
  );

  const handleSelectRate = useCallback(
    (item) => {
      setSelectedKey(item.key);
      const effectiveQty = String(quantityExpr ?? '').trim() || '1000';
      if (!String(quantityExpr ?? '').trim()) {
        setQuantityExpr('1000');
      }
      const token = getServiceToken(item);
      setQuickPaste(`${token} ${effectiveQty}`);
      quantityInputRef.current?.focus();
    },
    [quantityExpr]
  );

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            SMM Rates
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Use Quick Paste or the calculator below for an instant INR cost estimate.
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

      {/* Quick Paste + Synced SMM Cost Calculator */}
      <section className="surface-panel space-y-5 p-5 sm:p-6" aria-label="SMM cost calculator">
        {/* Quick Paste Row */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="smm-quick-paste"
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              <Zap size={13} className="text-ink" />
              <span>Quick Paste</span>
            </label>
            <span className="text-[11px] text-ink-muted">
              followers 1500 · views 5000+5000 · 2500
            </span>
          </div>

          <div className="relative">
            <input
              id="smm-quick-paste"
              type="text"
              value={quickPaste}
              onChange={(e) => handleQuickPasteChange(e.target.value)}
              placeholder="followers 1500, likes 5000, views 5000+5000"
              autoComplete="off"
              spellCheck={false}
              className="field-input h-[46px] pr-10 text-base"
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

          {quickParsed && !quickParsed.valid && !quickParsed.partial && (
            <p className="mt-1.5 text-xs text-danger-light">{quickParsed.error}</p>
          )}
        </div>

        <div className="border-t border-line" />

        {/* Calculator Row */}
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_220px] md:items-end">
          <div>
            <label
              htmlFor="smm-service-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              Service
            </label>
            <select
              id="smm-service-select"
              value={selectedService?.key || ''}
              onChange={(e) => handleServiceChange(e.target.value)}
              className="field-input h-[48px] cursor-pointer"
            >
              {rates.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label} — ₹{formatRate(item.rate)} / 1K
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="smm-quantity-input"
                className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                Quantity
              </label>
              <span className="text-[11px] text-ink-muted">supports + / -</span>
            </div>
            <input
              ref={quantityInputRef}
              id="smm-quantity-input"
              type="text"
              value={quantityExpr}
              onChange={(e) => handleQuantityChange(e.target.value)}
              placeholder="1000 or 5000+5000"
              autoComplete="off"
              spellCheck={false}
              className="field-input tabular-nums-mono h-[48px] text-base"
            />
          </div>

          <div className="surface-subtle flex h-[48px] items-center justify-between gap-3 px-4 md:h-auto md:flex-col md:items-start md:justify-center md:py-2.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Estimated Cost (₹)
            </span>
            <p
              id="smm-calc-total"
              className="tabular-nums-mono text-xl font-bold leading-tight text-ink md:mt-0.5 md:text-2xl"
            >
              {estimatedCost !== null ? formatCost(estimatedCost) : '—'}
            </p>
          </div>
        </div>

        {/* Live Calculation Summary / Validation */}
        <div className="min-h-[18px] text-xs">
          {selectedService && quantityEval.quantity !== null && estimatedCost !== null ? (
            <p className="tabular-nums-mono text-ink-muted">
              <span className="font-medium text-ink">{selectedService.label}</span>
              {' × '}
              <span>{quantityEval.quantity.toLocaleString('en-IN')}</span>
              {' @ ₹'}
              <span>{formatRate(selectedService.rate)}</span>
              {' / 1K'}
              {quantityEval.partial && (
                <span className="ml-2 font-sans text-ink-muted">
                  (keep typing after + / -)
                </span>
              )}
            </p>
          ) : (
            <p className={quantityEval.partial ? 'text-ink-muted' : 'text-danger-light'}>
              {quantityEval.error}
            </p>
          )}
        </div>
      </section>

      {/* Featured Instagram Rates Grid (MongoDB-backed only) */}
      <section className="surface-panel p-5" aria-label="Featured Instagram rates">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Featured Instagram Rates
          </h2>
          <span className="text-[11px] text-ink-muted">
            All prices per 1K · Tap to select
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
    </div>
  );
}
