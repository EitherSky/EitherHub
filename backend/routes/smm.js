const express = require('express');
const mongoose = require('mongoose');
const Settings = require('../models/Settings');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

const DEFAULT_SMM_API_URL = 'https://easysmmpanel.com/api/v2';
const DEFAULT_MARKUP_PERCENT = 20;
const SERVICES_CACHE_TTL_MS = 7 * 60 * 1000; // 7 minutes
const REQUEST_TIMEOUT_MS = 15000;
const ORDER_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const ORDER_RATE_LIMIT_MAX = 10;

let servicesCache = null; // { services: Array (with base rates), cachedAt: string, expiresAt: number }
let inFlightServices = null;
const orderAttemptsByIp = new Map();

function getSmmConfig() {
  const apiUrl = (process.env.SMM_API_URL || '').trim() || DEFAULT_SMM_API_URL;
  const apiKey = (process.env.SMM_API_KEY || '').trim();
  return { apiUrl, apiKey };
}

function sanitizeMessage(message, apiKey) {
  let clean = String(message || 'SMM provider request failed.');
  if (apiKey) {
    clean = clean.split(apiKey).join('[REDACTED]');
  }
  return clean;
}

function toPositiveInteger(value) {
  const str = String(value ?? '').trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function toFiniteNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function roundPublicRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  const decimals = num < 1 ? 4 : 2;
  return Number(num.toFixed(decimals));
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function checkOrderRateLimit(ip) {
  const now = Date.now();
  const key = String(ip || 'unknown');
  const recent = (orderAttemptsByIp.get(key) || []).filter(
    (ts) => now - ts < ORDER_RATE_LIMIT_WINDOW_MS
  );

  if (recent.length >= ORDER_RATE_LIMIT_MAX) {
    orderAttemptsByIp.set(key, recent);
    return false;
  }

  recent.push(now);
  orderAttemptsByIp.set(key, recent);

  // Keep memory bounded over long uptimes
  if (orderAttemptsByIp.size > 1000) {
    for (const [entryIp, timestamps] of orderAttemptsByIp.entries()) {
      const active = timestamps.filter((ts) => now - ts < ORDER_RATE_LIMIT_WINDOW_MS);
      if (active.length === 0) {
        orderAttemptsByIp.delete(entryIp);
      } else {
        orderAttemptsByIp.set(entryIp, active);
      }
    }
  }

  return true;
}

function mapToPlainObject(value) {
  if (!value) return {};
  if (value instanceof Map) {
    const obj = {};
    for (const [k, v] of value.entries()) {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0) {
        obj[String(k)] = num;
      }
    }
    return obj;
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const obj = {};
    for (const [k, v] of Object.entries(value)) {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0) {
        obj[String(k)] = num;
      }
    }
    return obj;
  }
  return {};
}

function serializePricing(settings) {
  const markupPercent = Number.isFinite(Number(settings?.smmMarkupPercent))
    ? Number(settings.smmMarkupPercent)
    : DEFAULT_MARKUP_PERCENT;
  const customRates = mapToPlainObject(settings?.smmCustomRates);
  return {
    markupPercent,
    customRates,
    updatedAt: settings?.updatedAt || null,
  };
}

function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: 'Database is currently unavailable. Please check MONGO_URI and try again shortly.',
    });
  }
  return next();
}

async function getPricingForPublicServices() {
  if (mongoose.connection.readyState !== 1) {
    return { markupPercent: DEFAULT_MARKUP_PERCENT, customRates: {} };
  }
  try {
    const settings = await Settings.getSingleton();
    const { markupPercent, customRates } = serializePricing(settings);
    return { markupPercent, customRates };
  } catch (err) {
    console.warn('[SMM Pricing] Failed to load Settings from DB, using defaults:', err.message);
    return { markupPercent: DEFAULT_MARKUP_PERCENT, customRates: {} };
  }
}

function applyPricingToService(baseService, pricing) {
  const serviceIdKey = String(baseService.service);
  const customRate = pricing.customRates[serviceIdKey];
  let publicRate = baseService.rate;

  if (Number.isFinite(customRate) && customRate > 0) {
    publicRate = roundPublicRate(customRate);
  } else if (Number.isFinite(Number(baseService.rate))) {
    publicRate = roundPublicRate(Number(baseService.rate) * (1 + pricing.markupPercent / 100));
  }

  return {
    service: baseService.service,
    name: baseService.name,
    category: baseService.category,
    type: baseService.type,
    rate: publicRate,
    min: baseService.min,
    max: baseService.max,
    refill: baseService.refill,
    cancel: baseService.cancel,
    ...(baseService.description ? { description: baseService.description } : {}),
  };
}

function normalizeService(raw) {
  const refillFlag = raw?.refill;
  const refill =
    refillFlag === true ||
    refillFlag === 1 ||
    refillFlag === '1' ||
    String(refillFlag).toLowerCase() === 'true';

  const cancelFlag = raw?.cancel;
  const cancel =
    cancelFlag === true ||
    cancelFlag === 1 ||
    cancelFlag === '1' ||
    String(cancelFlag).toLowerCase() === 'true';

  return {
    service: Number(raw?.service) || raw?.service,
    name: String(raw?.name || '').trim(),
    category: String(raw?.category || 'General').trim(),
    type: String(raw?.type || 'Default').trim(),
    rate: Number.isFinite(Number(raw?.rate)) ? Number(raw.rate) : raw?.rate,
    min: Number.isFinite(Number(raw?.min)) ? Number(raw.min) : 0,
    max: Number.isFinite(Number(raw?.max)) ? Number(raw.max) : 0,
    refill,
    cancel,
    ...(raw?.description ? { description: String(raw.description).trim() } : {}),
  };
}

async function callSmmApi(action, params = {}) {
  const { apiUrl, apiKey } = getSmmConfig();
  if (!apiKey) {
    const err = new Error('SMM provider is not configured on the server (SMM_API_KEY is missing).');
    err.status = 503;
    throw err;
  }

  const body = new URLSearchParams();
  body.set('key', apiKey);
  body.set('action', action);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      body.set(k, String(v));
    }
  }

  let response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (networkErr) {
    const isTimeout = networkErr?.name === 'TimeoutError' || networkErr?.name === 'AbortError';
    const err = new Error(
      isTimeout
        ? 'SMM provider request timed out. Please try again.'
        : 'Unable to reach SMM provider API.'
    );
    err.status = isTimeout ? 504 : 502;
    throw err;
  }

  const rawText = await response.text();
  let data = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    const err = new Error('SMM provider returned an invalid non-JSON response.');
    err.status = 502;
    throw err;
  }

  if (!response.ok) {
    const providerError = data && typeof data === 'object' ? data.error : null;
    const err = new Error(
      sanitizeMessage(providerError || `SMM provider responded with HTTP ${response.status}.`, apiKey)
    );
    err.status = 502;
    throw err;
  }

  if (data && typeof data === 'object' && !Array.isArray(data) && data.error) {
    const err = new Error(sanitizeMessage(data.error, apiKey));
    err.status = action === 'balance' || action === 'services' ? 502 : 400;
    throw err;
  }

  return data;
}

async function getCachedBaseServices() {
  const now = Date.now();
  if (servicesCache && now < servicesCache.expiresAt) {
    return {
      services: servicesCache.services,
      cached: true,
      cachedAt: servicesCache.cachedAt,
    };
  }

  if (!inFlightServices) {
    inFlightServices = callSmmApi('services')
      .then((data) => {
        if (!Array.isArray(data)) {
          const err = new Error('SMM provider returned an unexpected services payload.');
          err.status = 502;
          throw err;
        }
        const services = data.map(normalizeService);
        const cachedAt = new Date().toISOString();
        servicesCache = {
          services,
          cachedAt,
          expiresAt: Date.now() + SERVICES_CACHE_TTL_MS,
        };
        return { services, cached: false, cachedAt };
      })
      .finally(() => {
        inFlightServices = null;
      });
  }

  return inFlightServices;
}

const DEFAULT_FEATURED_RATES = Array.isArray(Settings.DEFAULT_FEATURED_SMM_RATES)
  ? Settings.DEFAULT_FEATURED_SMM_RATES
  : [
      { key: 'followers', label: 'Instagram Followers', rate: 57 },
      { key: 'comments', label: 'Instagram Comments', rate: 62 },
      { key: 'likes', label: 'Instagram Likes', rate: 58 },
      { key: 'reach', label: 'Instagram Reach', rate: 11 },
      { key: 'views', label: 'Instagram Views', rate: 4 },
      { key: 'reposts', label: 'Instagram Reposts', rate: 53 },
      { key: 'shares', label: 'Instagram Shares', rate: 3 },
    ];

function cloneDefaultFeaturedRates() {
  return DEFAULT_FEATURED_RATES.map((item) => ({ ...item }));
}

function serializeFeaturedRates(settings) {
  const rawList = settings?.featuredSmmRates;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return cloneDefaultFeaturedRates();
  }

  const normalized = [];
  for (const item of rawList) {
    const key = typeof item?.key === 'string' ? item.key.trim() : '';
    const label = typeof item?.label === 'string' ? item.label.trim() : '';
    const rate = toFiniteNumber(item?.rate);
    if (key && label && rate !== null && rate >= 0) {
      normalized.push({ key, label, rate: Number(rate.toFixed(4)) });
    }
  }

  return normalized.length > 0 ? normalized : cloneDefaultFeaturedRates();
}

// GET /api/smm/featured-rates (public, MongoDB-backed with default fallback)
router.get('/featured-rates', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.json({ rates: cloneDefaultFeaturedRates(), fallback: true, updatedAt: null });
  }
  try {
    const settings = await Settings.getSingleton();
    return res.json({
      rates: serializeFeaturedRates(settings),
      updatedAt: settings?.updatedAt || null,
    });
  } catch (err) {
    console.warn('[SMM Featured Rates] Failed to load from DB, using defaults:', err.message);
    return res.json({ rates: cloneDefaultFeaturedRates(), fallback: true, updatedAt: null });
  }
});

// PUT /api/smm/featured-rates (admin-only, MongoDB-backed)
router.put('/featured-rates', adminAuth, requireDatabase, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!Array.isArray(body.rates) || body.rates.length === 0) {
      return res.status(400).json({ error: 'rates must be a non-empty array of { key, label, rate } items.' });
    }
    if (body.rates.length > 50) {
      return res.status(400).json({ error: 'A maximum of 50 featured rates is supported.' });
    }

    const seenKeys = new Set();
    const cleaned = [];
    for (const item of body.rates) {
      const key = typeof item?.key === 'string' ? item.key.trim() : '';
      const label = typeof item?.label === 'string' ? item.label.trim() : '';
      const rate = toFiniteNumber(item?.rate);

      if (!key || !/^[a-zA-Z0-9_-]{1,40}$/.test(key)) {
        return res.status(400).json({ error: `Invalid featured rate key "${key}".` });
      }
      if (seenKeys.has(key)) {
        return res.status(400).json({ error: `Duplicate featured rate key "${key}".` });
      }
      if (!label || label.length > 80) {
        return res.status(400).json({ error: `Invalid label for featured rate "${key}".` });
      }
      if (rate === null || rate < 0) {
        return res.status(400).json({ error: `Rate for "${label}" must be a non-negative number.` });
      }

      seenKeys.add(key);
      cleaned.push({
        key,
        label,
        rate: Number(rate.toFixed(4)),
      });
    }

    const settings = await Settings.findOneAndUpdate(
      { key: 'global' },
      {
        $set: {
          featuredSmmRates: cleaned,
          updatedAt: new Date(),
        },
        $setOnInsert: { key: 'global' },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );

    return res.json({
      rates: serializeFeaturedRates(settings),
      updatedAt: settings.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/smm/pricing (admin-only, MongoDB-backed)
router.get('/pricing', adminAuth, requireDatabase, async (req, res, next) => {
  try {
    const settings = await Settings.getSingleton();
    return res.json(serializePricing(settings));
  } catch (err) {
    return next(err);
  }
});

// PUT /api/smm/pricing (admin-only, MongoDB-backed)
router.put('/pricing', adminAuth, requireDatabase, async (req, res, next) => {
  try {
    const body = req.body || {};
    const setOps = {};
    const unsetOps = {};

    if (body.markupPercent !== undefined) {
      const value = toFiniteNumber(body.markupPercent);
      if (value === null || value < 0 || value > 1000) {
        return res.status(400).json({ error: 'markupPercent must be a number between 0 and 1000.' });
      }
      setOps.smmMarkupPercent = Number(value.toFixed(2));
    }

    if (body.customRates !== undefined) {
      if (!body.customRates || typeof body.customRates !== 'object' || Array.isArray(body.customRates)) {
        return res.status(400).json({ error: 'customRates must be an object mapping serviceId to rate.' });
      }
      const nextMap = {};
      for (const [rawId, rawRate] of Object.entries(body.customRates)) {
        const serviceId = toPositiveInteger(rawId);
        const rate = toFiniteNumber(rawRate);
        if (!serviceId) {
          return res.status(400).json({ error: `Invalid service ID "${rawId}" in customRates.` });
        }
        if (rate === null || rate <= 0) {
          return res.status(400).json({ error: `Custom rate for service #${serviceId} must be a positive number.` });
        }
        nextMap[String(serviceId)] = Number(rate.toFixed(4));
      }
      setOps.smmCustomRates = nextMap;
    }

    if (body.setCustomRate !== undefined) {
      const entry = body.setCustomRate || {};
      const serviceId = toPositiveInteger(entry.serviceId ?? entry.service);
      const rate = toFiniteNumber(entry.rate);
      if (!serviceId) {
        return res.status(400).json({ error: 'setCustomRate.serviceId must be a valid positive integer.' });
      }
      if (rate === null || rate <= 0) {
        return res.status(400).json({ error: 'setCustomRate.rate must be a positive number.' });
      }
      setOps[`smmCustomRates.${serviceId}`] = Number(rate.toFixed(4));
    }

    const deleteIdRaw = body.deleteCustomRate ?? body.removeCustomRate;
    if (deleteIdRaw !== undefined) {
      const serviceId = toPositiveInteger(deleteIdRaw);
      if (!serviceId) {
        return res.status(400).json({ error: 'deleteCustomRate must be a valid positive integer service ID.' });
      }
      unsetOps[`smmCustomRates.${serviceId}`] = '';
    }

    if (Object.keys(setOps).length === 0 && Object.keys(unsetOps).length === 0) {
      return res.status(400).json({
        error: 'Provide markupPercent, customRates, setCustomRate, or deleteCustomRate to update.',
      });
    }

    setOps.updatedAt = new Date();
    const updateDoc = {
      $set: setOps,
      $setOnInsert: { key: 'global' },
    };
    if (Object.keys(unsetOps).length > 0) {
      updateDoc.$unset = unsetOps;
    }

    const settings = await Settings.findOneAndUpdate(
      { key: 'global' },
      updateDoc,
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );

    return res.json(serializePricing(settings));
  } catch (err) {
    return next(err);
  }
});

// GET /api/smm/services (public, base catalog cached 7m in memory, public rates marked up live)
router.get('/services', async (req, res, next) => {
  try {
    const [basePayload, pricing] = await Promise.all([
      getCachedBaseServices(),
      getPricingForPublicServices(),
    ]);

    const services = basePayload.services.map((service) => applyPricingToService(service, pricing));

    return res.json({
      services,
      cached: basePayload.cached,
      cachedAt: basePayload.cachedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/smm/order (admin-only, validated + rate-limited per IP)
router.post('/order', adminAuth, async (req, res, next) => {
  try {
    if (!checkOrderRateLimit(req.ip)) {
      return res.status(429).json({
        error: 'Too many order requests. Please wait a minute and try again.',
      });
    }

    const body = req.body || {};
    const serviceId = toPositiveInteger(body.service);
    if (!serviceId) {
      return res.status(400).json({ error: 'service must be a valid positive integer ID.' });
    }

    const link = typeof body.link === 'string' ? body.link.trim() : '';
    if (!link || link.length > 2048 || !isValidHttpUrl(link)) {
      return res.status(400).json({ error: 'link must be a valid http:// or https:// URL.' });
    }

    const quantity = toPositiveInteger(body.quantity);
    if (!quantity) {
      return res.status(400).json({ error: 'quantity must be a valid positive integer.' });
    }

    // Validate against cached service limits when available
    if (servicesCache && Array.isArray(servicesCache.services)) {
      const matched = servicesCache.services.find((s) => Number(s.service) === serviceId);
      if (!matched) {
        return res.status(400).json({ error: `Service ID ${serviceId} was not found.` });
      }
      if (matched.min > 0 && quantity < matched.min) {
        return res.status(400).json({
          error: `Quantity must be at least ${matched.min.toLocaleString('en-IN')} for service #${serviceId}.`,
        });
      }
      if (matched.max > 0 && quantity > matched.max) {
        return res.status(400).json({
          error: `Quantity cannot exceed ${matched.max.toLocaleString('en-IN')} for service #${serviceId}.`,
        });
      }
    }

    const data = await callSmmApi('add', {
      service: serviceId,
      link,
      quantity,
    });

    if (data?.order === undefined || data?.order === null) {
      return res.status(502).json({ error: 'SMM provider did not return an order ID.' });
    }

    return res.status(201).json({ order: data.order });
  } catch (err) {
    return next(err);
  }
});

// GET /api/smm/status/:orderId (admin-only, requires x-admin-key)
router.get('/status/:orderId', adminAuth, async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(orderId)) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }

    const data = await callSmmApi('status', { order: orderId });
    return res.json({
      order: orderId,
      status: data?.status ?? 'Unknown',
      charge: data?.charge ?? null,
      start_count: data?.start_count ?? null,
      remains: data?.remains ?? null,
      currency: data?.currency ?? null,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/smm/balance (admin-only, requires x-admin-key)
router.get('/balance', adminAuth, async (req, res, next) => {
  try {
    const data = await callSmmApi('balance');
    return res.json({
      balance: data?.balance ?? '0',
      currency: data?.currency ?? 'USD',
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
