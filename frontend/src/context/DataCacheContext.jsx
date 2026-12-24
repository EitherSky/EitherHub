import React, { createContext, useCallback, useContext, useMemo, useRef } from 'react';

const STATS_TTL_MS = 60 * 1000; // 1 minute
const RATES_TTL_MS = 60 * 1000; // 1 minute
const TRADES_TTL_MS = 45 * 1000; // 45 seconds
const SMM_SERVICES_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SMM_FEATURED_RATES_TTL_MS = 5 * 60 * 1000; // 5 minutes

const DataCacheContext = createContext(null);

function isFresh(entry, ttlMs) {
  return Boolean(entry && Date.now() - entry.ts < ttlMs);
}

export function DataCacheProvider({ children }) {
  const storeRef = useRef({
    stats: null, // { data, ts }
    rates: null, // { data, ts }
    trades: {}, // { [filter]: { data, ts } }
    smmServices: null, // { data, ts }
    smmFeaturedRates: null, // { data, ts }
  });

  const getStats = useCallback((allowStale = false) => {
    const entry = storeRef.current.stats;
    if (!entry) return null;
    return allowStale || isFresh(entry, STATS_TTL_MS) ? entry.data : null;
  }, []);

  const setStats = useCallback((data) => {
    storeRef.current.stats = { data, ts: Date.now() };
  }, []);

  const getRates = useCallback((allowStale = false) => {
    const entry = storeRef.current.rates;
    if (!entry) return null;
    return allowStale || isFresh(entry, RATES_TTL_MS) ? entry.data : null;
  }, []);

  const setRates = useCallback((data) => {
    storeRef.current.rates = { data, ts: Date.now() };
  }, []);

  const getTrades = useCallback((filter = 'ALL', allowStale = false) => {
    const entry = storeRef.current.trades[filter];
    if (!entry) return null;
    return allowStale || isFresh(entry, TRADES_TTL_MS) ? entry.data : null;
  }, []);

  const setTrades = useCallback((filter = 'ALL', data) => {
    storeRef.current.trades[filter] = { data, ts: Date.now() };
  }, []);

  const getSmmServices = useCallback((allowStale = false) => {
    const entry = storeRef.current.smmServices;
    if (!entry) return null;
    return allowStale || isFresh(entry, SMM_SERVICES_TTL_MS) ? entry.data : null;
  }, []);

  const setSmmServices = useCallback((data) => {
    storeRef.current.smmServices = { data, ts: Date.now() };
  }, []);

  const getSmmFeaturedRates = useCallback((allowStale = false) => {
    const entry = storeRef.current.smmFeaturedRates;
    if (!entry) return null;
    return allowStale || isFresh(entry, SMM_FEATURED_RATES_TTL_MS) ? entry.data : null;
  }, []);

  const setSmmFeaturedRates = useCallback((data) => {
    storeRef.current.smmFeaturedRates = { data, ts: Date.now() };
  }, []);

  const invalidate = useCallback((key) => {
    if (key === 'stats') {
      storeRef.current.stats = null;
    } else if (key === 'rates') {
      storeRef.current.rates = null;
    } else if (key === 'trades') {
      storeRef.current.trades = {};
    } else if (key === 'smmServices') {
      storeRef.current.smmServices = null;
    } else if (key === 'smmFeaturedRates') {
      storeRef.current.smmFeaturedRates = null;
    }
  }, []);

  const value = useMemo(
    () => ({
      getStats,
      setStats,
      getRates,
      setRates,
      getTrades,
      setTrades,
      getSmmServices,
      setSmmServices,
      getSmmFeaturedRates,
      setSmmFeaturedRates,
      invalidate,
    }),
    [
      getStats,
      setStats,
      getRates,
      setRates,
      getTrades,
      setTrades,
      getSmmServices,
      setSmmServices,
      getSmmFeaturedRates,
      setSmmFeaturedRates,
      invalidate,
    ]
  );

  return <DataCacheContext.Provider value={value}>{children}</DataCacheContext.Provider>;
}

export function useDataCache() {
  const ctx = useContext(DataCacheContext);
  if (!ctx) {
    throw new Error('useDataCache must be used within a DataCacheProvider');
  }
  return ctx;
}
