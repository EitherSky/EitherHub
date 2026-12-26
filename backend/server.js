require('dotenv').config();

const express = require('express');
const rateLimit = require('express-rate-limit');
const cors = require('cors');
const mongoose = require('mongoose');

const exchangeRoutes = require('./routes/exchange');
const statsRoutes = require('./routes/stats');
const smmRoutes = require('./routes/smm');
const udhaarRoutes = require('./routes/udhaar');
const blacklistRoutes = require('./routes/blacklist');
const gullakRoutes = require('./routes/gullak');
const adminAuth = require('./middleware/adminAuth');
const { startGullakNagJob } = require('./jobs/gullakNag');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const isProduction = process.env.NODE_ENV === 'production';

// Trust Railway's reverse proxy headers
app.set('trust proxy', 1);

// Parse allowed CORS origins from FRONTEND_URL (supports comma-separated list and *.domain wildcards)
function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '');
}

const configuredOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const defaultDevOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const allowedOrigins = isProduction
  ? configuredOrigins
  : Array.from(new Set([...configuredOrigins, ...defaultDevOrigins]));

function matchesAllowedOrigin(origin) {
  const normalized = normalizeOrigin(origin);
  return allowedOrigins.some((pattern) => {
    if (pattern === '*') return true;
    if (pattern === normalized) return true;
    if (pattern.includes('*')) {
      const escaped = pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '[^/]*');
      return new RegExp(`^${escaped}$`).test(normalized);
    }
    return false;
  });
}

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser requests (health checks, curl, server-to-server)
    if (!origin) return callback(null, true);

    if (allowedOrigins.length === 0) {
      if (!isProduction) {
        return callback(null, true);
      }
      const err = new Error('CORS blocked: FRONTEND_URL is not configured on the server.');
      err.status = 403;
      return callback(err);
    }

    if (matchesAllowedOrigin(origin)) {
      return callback(null, true);
    }

    const err = new Error(`CORS blocked for origin: ${origin}`);
    err.status = 403;
    return callback(err);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '1mb' }));

// MongoDB connection state helpers
const DB_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: 'Database is currently unavailable. Please check MONGO_URI and try again shortly.',
      dbState: DB_STATE_LABELS[mongoose.connection.readyState] || 'unknown',
    });
  }
  return next();
}

// Health check (always returns 200 so Railway health probes succeed cleanly)
app.get('/api/health', (req, res) => {
  const readyState = mongoose.connection.readyState;
  res.json({
    status: 'ok',
    service: 'eitherhub-backend',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    db: {
      state: DB_STATE_LABELS[readyState] || 'unknown',
      connected: readyState === 1,
    },
  });
});

// Rate-limit failed adminAuth (401) attempts: 20 failures per 15 minutes per IP
const adminAuthFailureLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  message: { error: 'Too many failed admin authentication attempts. Please try again later.' },
});

app.use('/api', adminAuthFailureLimiter);

// Lightweight non-mutating endpoint so Admin login can verify x-admin-key safely
app.get('/api/admin/verify', adminAuth, (req, res) => {
  res.json({ valid: true });
});

// Feature routes
app.use('/api/exchange', requireDatabase, exchangeRoutes);
app.use('/api/stats', requireDatabase, statsRoutes);
app.use('/api/smm', smmRoutes);
app.use('/api/udhaar', requireDatabase, udhaarRoutes);
app.use('/api/blacklist', requireDatabase, blacklistRoutes);
app.use('/api/gullak', requireDatabase, gullakRoutes);

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  if (err && err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }
  if (err && err.name === 'CastError') {
    return res.status(400).json({ error: `Invalid value for ${err.path}.` });
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error('[EitherHub Error]', err);
  }

  return res.status(status).json({
    error: status >= 500 && isProduction ? 'Internal server error.' : err.message || 'Unexpected error.',
  });
});

// MongoDB connection with automatic retry backoff
let reconnectTimer = null;

function scheduleReconnect(attempt) {
  if (reconnectTimer || !MONGO_URI) return;
  const delayMs = Math.min(30000, 2000 * 2 ** Math.min(attempt, 4));
  console.warn(`[MongoDB] Retrying connection in ${delayMs / 1000}s...`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectDatabase(attempt + 1);
  }, delayMs);
}

async function connectDatabase(attempt = 0) {
  if (!MONGO_URI) {
    console.error('[MongoDB] MONGO_URI is not set. Database-backed routes will return 503 until configured.');
    return;
  }

  try {
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log('[MongoDB] Connected successfully.');
  } catch (err) {
    console.error(`[MongoDB] Connection failed: ${err.message}`);
    scheduleReconnect(attempt);
  }
}

mongoose.connection.on('disconnected', () => {
  console.warn('[MongoDB] Disconnected.');
});

mongoose.connection.on('error', (err) => {
  console.error('[MongoDB] Runtime error:', err.message);
});

// Bind to 0.0.0.0 for Railway / container networking
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[EitherHub Backend] Listening on http://0.0.0.0:${PORT}`);
  if (configuredOrigins.length === 0) {
    console.warn('[CORS] FRONTEND_URL is not set.');
  } else {
    console.log(`[CORS] Allowed origins: ${allowedOrigins.join(', ')}`);
  }
  connectDatabase();
  startGullakNagJob();
});

// Graceful shutdown (Railway sends SIGTERM on redeploy)
function shutdown(signal) {
  console.log(`[EitherHub Backend] Received ${signal}, shutting down gracefully...`);
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  server.close(async () => {
    try {
      await mongoose.connection.close(false);
    } catch (err) {
      console.error('[MongoDB] Error closing connection:', err.message);
    }
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[EitherHub Backend] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = app;
