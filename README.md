# EitherHub — Personal Hub & Exchange

Full-stack monorepo for **EitherHub**, featuring a Node.js + Express + Mongoose API (`/backend`) designed for **Railway** and a React + Vite + Tailwind CSS frontend (`/frontend`) designed for **Vercel**.

## Structure

```text
EitherHub/
├── backend/
│   ├── middleware/adminAuth.js
│   ├── models/
│   │   ├── Settings.js
│   │   └── Trade.js
│   ├── routes/
│   │   ├── exchange.js
│   │   └── stats.js
│   ├── .env.example
│   ├── package.json
│   └── server.js
└── frontend/
    ├── public/favicon.svg
    ├── src/
    │   ├── components/Layout.jsx
    │   ├── pages/
    │   │   ├── Admin.jsx
    │   │   ├── Exchange.jsx
    │   │   └── Home.jsx
    │   ├── api.js
    │   ├── App.jsx
    │   ├── index.css
    │   └── main.jsx
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── vercel.json
    └── vite.config.js
```

## API Endpoints

- `GET /api/health` — Public service & MongoDB connection health check.
- `GET /api/admin/verify` — Protected (`x-admin-key`) non-mutating key check.
- `GET /api/stats` — Public stats summary (`followCount`, `vouchCount`, active rates, `tradeCount`).
- `POST /api/stats/follow` — Public atomic increment for `followCount`.
- `POST /api/stats/vouch` — Protected (`x-admin-key`); increments `vouchCount` by `1` (default), by `{ delta }`, or sets exact count with `{ vouchCount }`.
- `GET /api/exchange/rates` — Public live rates (`i2cRate`, `c2iRate`, `c2cFeePercent`, `baseMarketRate`).
- `PUT /api/exchange/rates` — Protected (`x-admin-key`); updates exchange rates.
- `GET /api/exchange/trades` — Public trade history (optional `?type=I2C|C2I|C2C&limit=50`).
- `POST /api/exchange/trades` — Protected (`x-admin-key`); logs a new trade.
- `DELETE /api/exchange/trades/:id` — Protected (`x-admin-key`); deletes a trade by ID.

## Local Development

```bash
# Backend
cd backend
cp .env.example .env
npm install
npm run dev

# Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Deployment

### Railway (Backend)
- **Root Directory:** `backend`
- **Start Command:** `npm start` (`node server.js`)
- **Environment Variables:**
  - `MONGO_URI` — MongoDB Atlas or Railway MongoDB connection string
  - `ADMIN_KEY` — Strong secret string checked against `x-admin-key`
  - `FRONTEND_URL` — Exact Vercel URL (comma-separated origins supported; trailing slashes ignored)
  - `NODE_ENV` — `production`
  - *(Do **not** manually set `PORT` on Railway — Railway injects it dynamically and `server.js` binds to `0.0.0.0`.)*

### Vercel (Frontend)
- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_URL` — Your Railway public backend URL (e.g., `https://your-backend.up.railway.app`, no trailing slash)
