const express = require('express');
const adminAuth = require('../middleware/adminAuth');

const router = express.Router();

const DEFAULT_SMM_API_URL = 'https://easysmmpanel.com/api/v2';
const SERVICES_CACHE_TTL_MS = 7 * 60 * 1000; // 7 minutes
const REQUEST_TIMEOUT_MS = 15000;
const ORDER_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const ORDER_RATE_LIMIT_MAX = 10;

let servicesCache = null; // { services: Array, cachedAt: string, expiresAt: number }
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

async function getCachedServices() {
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

// GET /api/smm/services (public, cached 7 minutes in memory)
router.get('/services', async (req, res, next) => {
  try {
    const payload = await getCachedServices();
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

// POST /api/smm/order (validated + rate-limited per IP)
router.post('/order', async (req, res, next) => {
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

    // Validate against cached/fetched service limits when available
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

// GET /api/smm/status/:orderId (public)
router.get('/status/:orderId', async (req, res, next) => {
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
