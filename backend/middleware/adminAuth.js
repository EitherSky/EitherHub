const crypto = require('crypto');

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function adminAuth(req, res, next) {
  const expectedKey = process.env.ADMIN_KEY;
  if (!expectedKey || !expectedKey.trim()) {
    return res.status(500).json({
      error: 'Server misconfiguration: ADMIN_KEY is not set.',
    });
  }

  const providedKey = req.headers['x-admin-key'];
  if (!providedKey || typeof providedKey !== 'string' || !safeEqual(providedKey, expectedKey)) {
    return res.status(401).json({
      error: 'Unauthorized: invalid or missing x-admin-key header.',
    });
  }

  return next();
}

module.exports = adminAuth;
