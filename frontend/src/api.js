const rawBaseUrl = (import.meta.env.VITE_API_URL || '').trim() || 'http://localhost:5000';
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

async function request(path, options = {}) {
  const { headers = {}, ...rest } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  let response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    });
  } catch (networkErr) {
    const err = new Error(`Unable to reach API at ${API_BASE_URL}. Please verify the server is running and CORS is configured.`);
    err.cause = networkErr;
    err.status = 0;
    throw err;
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message = data?.error || `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

function adminHeaders(adminKey) {
  return { 'x-admin-key': adminKey };
}

export const api = {
  checkHealth: () => request('/api/health'),

  getStats: () => request('/api/stats'),

  incrementFollow: () =>
    request('/api/stats/follow', {
      method: 'POST',
    }),

  updateVouch: (adminKey, payload = {}) =>
    request('/api/stats/vouch', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  verifyAdminKey: (adminKey) =>
    request('/api/admin/verify', {
      headers: adminHeaders(adminKey),
    }),

  getRates: () => request('/api/exchange/rates'),

  updateRates: (adminKey, rates) =>
    request('/api/exchange/rates', {
      method: 'PUT',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(rates),
    }),

  getTrades: ({ limit = 50, type } = {}) => {
    const params = new URLSearchParams();
    if (limit) params.set('limit', String(limit));
    if (type && type !== 'ALL') params.set('type', type);
    const qs = params.toString();
    return request(`/api/exchange/trades${qs ? `?${qs}` : ''}`);
  },

  createTrade: (adminKey, trade) =>
    request('/api/exchange/trades', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(trade),
    }),

  deleteTrade: (adminKey, id) =>
    request(`/api/exchange/trades/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(adminKey),
    }),

  getSmmServices: () => request('/api/smm/services'),

  createSmmOrder: (adminKey, payload) =>
    request('/api/smm/order', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  getSmmStatus: (orderId) =>
    request(`/api/smm/status/${encodeURIComponent(String(orderId).trim())}`),

  getSmmBalance: (adminKey) =>
    request('/api/smm/balance', {
      headers: adminHeaders(adminKey),
    }),

  getSmmPricing: (adminKey) =>
    request('/api/smm/pricing', {
      headers: adminHeaders(adminKey),
    }),

  updateSmmPricing: (adminKey, payload) =>
    request('/api/smm/pricing', {
      method: 'PUT',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  getSmmFeaturedRates: () => request('/api/smm/featured-rates'),

  updateSmmFeaturedRates: (adminKey, rates) =>
    request('/api/smm/featured-rates', {
      method: 'PUT',
      headers: adminHeaders(adminKey),
      body: JSON.stringify({ rates }),
    }),

  getUdhaar: (adminKey) =>
    request('/api/udhaar', {
      headers: adminHeaders(adminKey),
    }),

  createUdhaar: (adminKey, payload) =>
    request('/api/udhaar', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  updateUdhaar: (adminKey, id, payload) =>
    request(`/api/udhaar/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  deleteUdhaar: (adminKey, id) =>
    request(`/api/udhaar/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(adminKey),
    }),

  getBlacklist: (adminKey) =>
    request('/api/blacklist', {
      headers: adminHeaders(adminKey),
    }),

  createBlacklist: (adminKey, payload) =>
    request('/api/blacklist', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  updateBlacklist: (adminKey, id, payload) =>
    request(`/api/blacklist/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  deleteBlacklist: (adminKey, id) =>
    request(`/api/blacklist/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(adminKey),
    }),

  getGullak: (adminKey) =>
    request('/api/gullak', {
      headers: adminHeaders(adminKey),
    }),

  updateGullakCell: (adminKey, payload) =>
    request('/api/gullak/cell', {
      method: 'PATCH',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  verifyGullak: (adminKey, payload) =>
    request('/api/gullak/verify', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  checkAllGullak: (adminKey, verified) =>
    request('/api/gullak/check-all', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(verified === undefined ? {} : { verified }),
    }),

  resetGullak: (adminKey) =>
    request('/api/gullak/reset', {
      method: 'POST',
      headers: adminHeaders(adminKey),
    }),

  clearGullak: (adminKey) =>
    request('/api/gullak/clear', {
      method: 'POST',
      headers: adminHeaders(adminKey),
    }),

  toggleGullakNag: (adminKey, payload = {}) =>
    request('/api/gullak/toggle-nag', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  configureGullak: (adminKey, payload) =>
    request('/api/gullak/configure', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  getGullakSettings: (adminKey) =>
    request('/api/gullak/settings', {
      headers: adminHeaders(adminKey),
    }),

  updateGullakSettings: (adminKey, payload) =>
    request('/api/gullak/settings', {
      method: 'PUT',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  testGullakReminder: (adminKey, payload = {}) =>
    request('/api/gullak/test-reminder', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  testGullakDeposit: (adminKey, payload = {}) =>
    request('/api/gullak/test-deposit', {
      method: 'POST',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(payload),
    }),

  getGullakProof: (adminKey, idOrKey) =>
    request(`/api/gullak/proof/${encodeURIComponent(idOrKey)}`, {
      headers: adminHeaders(adminKey),
    }),
};

export default api;
