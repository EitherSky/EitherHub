import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Exchange from './pages/Exchange.jsx';
import Smm from './pages/Smm.jsx';
import Udhaar from './pages/Udhaar.jsx';
import Blacklist from './pages/Blacklist.jsx';
import Gullak from './pages/Gullak.jsx';
import Admin from './pages/Admin.jsx';
import { DataCacheProvider } from './context/DataCacheContext.jsx';
import { api } from './api.js';

const HEALTH_POLL_INTERVAL_MS = 60000;

export default function App() {
  const [health, setHealth] = useState({ status: 'checking', db: null, error: null });
  const { pathname } = useLocation();

  const refreshHealth = useCallback(async () => {
    try {
      const data = await api.checkHealth();
      const nextStatus = data?.status === 'ok' ? 'online' : 'degraded';
      const nextDb = data?.db || null;
      setHealth((prev) => {
        if (
          prev.status === nextStatus &&
          prev.db?.connected === nextDb?.connected &&
          prev.db?.state === nextDb?.state &&
          prev.error === null
        ) {
          return prev;
        }
        return {
          status: nextStatus,
          db: nextDb,
          uptime: data?.uptime ?? null,
          error: null,
        };
      });
    } catch (err) {
      setHealth((prev) => {
        if (prev.status === 'offline' && prev.error === err.message) {
          return prev;
        }
        return {
          status: 'offline',
          db: null,
          uptime: null,
          error: err.message,
        };
      });
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    const timer = setInterval(() => {
      if (!document.hidden) {
        refreshHealth();
      }
    }, HEALTH_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refreshHealth]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <DataCacheProvider>
      <Layout health={health} onRefreshHealth={refreshHealth}>
        <Routes>
          <Route path="/" element={<Home health={health} onRefreshHealth={refreshHealth} />} />
          <Route path="/exchange" element={<Exchange />} />
          <Route path="/smm" element={<Smm />} />
          <Route path="/udhaar" element={<Udhaar />} />
          <Route path="/blacklist" element={<Blacklist />} />
          <Route path="/gullak" element={<Gullak />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </DataCacheProvider>
  );
}
