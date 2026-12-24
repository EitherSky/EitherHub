import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Exchange from './pages/Exchange.jsx';
import Smm from './pages/Smm.jsx';
import Admin from './pages/Admin.jsx';
import { api } from './api.js';

export default function App() {
  const [health, setHealth] = useState({ status: 'checking', db: null, error: null });
  const { pathname } = useLocation();

  const refreshHealth = useCallback(async () => {
    try {
      const data = await api.checkHealth();
      setHealth({
        status: data?.status === 'ok' ? 'online' : 'degraded',
        db: data?.db || null,
        uptime: data?.uptime ?? null,
        error: null,
      });
    } catch (err) {
      setHealth({
        status: 'offline',
        db: null,
        uptime: null,
        error: err.message,
      });
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    const timer = setInterval(refreshHealth, 30000);
    return () => clearInterval(timer);
  }, [refreshHealth]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <Layout health={health} onRefreshHealth={refreshHealth}>
      <Routes>
        <Route path="/" element={<Home health={health} onRefreshHealth={refreshHealth} />} />
        <Route path="/exchange" element={<Exchange />} />
        <Route path="/smm" element={<Smm />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
