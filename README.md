# 🌍 TripSplit Global

> **Split trip expenses across currencies, settle up with the fewest payments.**
> A multi-currency group expense tracker for international trips, built with the MERN stack.

[![CI](https://github.com/sayantandutta-18/TripSplit-Global/actions/workflows/ci.yml/badge.svg)](https://github.com/sayantandutta-18/TripSplit-Global/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-20%20LTS-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/react-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/mongodb-7-47A248?logo=mongodb&logoColor=white)
![License](https://img.shields.io/badge/license-TBD-lightgrey)

🔗 **Live demo:** [trip-split-global-mjcg.vercel.app](https://trip-split-global-mjcg.vercel.app)
📡 **API health:** [tripsplit-global.onrender.com/api/health](https://tripsplit-global.onrender.com/api/health)

---

## ✨ Features

| | |
|---|---|
| 🧳 **Trips** | Create a trip with a base currency and dates |
| 🔗 **Invite links** | Share a link, regenerate the code anytime |
| 💱 **Any currency** | Log expenses in EUR, JPY, BDT, KWD... converted to your trip currency using the rate for that day |
| ➗ **Three splits** | Equal, exact amounts, or percentages. Remainders always add up to the cent |
| ⚖️ **Smart balances** | See who owes whom, plus the minimum set of payments to settle up |
| 🧾 **Recorded payments** | Mark payments as done. Double-clicks never record twice |
| 👑 **Roles** | Owners manage members and invites. Members add expenses and leave freely |
| 📜 **Audit trail** | Every expense, payment, and membership change is logged |
| 🗂️ **Soft deletes** | Nothing is truly lost. Financial history stays intact |

---

## 🧠 How the money math works

| Concern | Our approach |
|---|---|
| 💰 **Storage** | Amounts are integers in minor units (cents, paisa, fils). No floats, ever |
| 📈 **Exchange rates** | Stored as decimal strings with each expense. Old totals never change when rates move |
| 🧮 **Conversion** | BigInt math with banker's rounding (half-to-even), so totals never drift |
| 🔀 **Split remainders** | Distributed deterministically in sorted user order. Every split sums exactly |
| 🔁 **Settlements** | Greedy minimum-transfer algorithm. A group of five usually settles in four payments or fewer |

---

## 🏗️ Architecture

```
┌──────────────────┐   HTTPS + cookies    ┌────────────────────┐        ┌──────────────────────┐
│  ⚛️ React (Vite) │ ───────────────────▶ │  🟢 Express API    │ ─────▶ │  🍃 MongoDB Atlas    │
│  ▲ Vercel        │   JWT + refresh      │  ▲ Render (Docker) │        │  (replica set)       │
└──────────────────┘ ◀─────────────────── └────────────────────┘        └──────────────────────┘
          │                                         │
          └──────────── 🐞 Sentry ──────────────────┘
```

| Layer | Stack |
|---|---|
| 🎨 **Frontend** | React 18 · Vite · React Router · TanStack Query · Zustand · react-hook-form · Zod · Tailwind v4 |
| ⚙️ **Backend** | Node.js 20 · Express · Mongoose · Zod · Pino · Helmet · express-rate-limit |
| 🗄️ **Database** | MongoDB 7 (Atlas in production, replica set in Docker) |
| 🔐 **Auth** | bcrypt (cost 12) · HS256 access JWT (15 min) · rotating refresh token in an httpOnly cookie with reuse detection |
| 💱 **Currency data** | Frankfurter (free, no key) or ExchangeRate-API |
| 📡 **Observability** | Sentry on both apps · request IDs · structured logs · readiness probe |
| 🧪 **Testing** | Jest + Supertest + mongodb-memory-server · Vitest + Testing Library + MSW · Playwright |
| 🚀 **CI/CD** | GitHub Actions (lint, coverage, tests, build, e2e) · Render and Vercel auto-deploy from `main` |

<details>
<summary>📁 <b>Repository layout</b></summary>

```
TripSplit Global/
├── tripsplit-api/           🟢 Express API (ES modules)
│   ├── src/
│   │   ├── config/          env validation, DB, logger, Sentry
│   │   ├── middleware/      auth, membership, rate limits, request ID, errors
│   │   ├── models/          Mongoose schemas and indexes
│   │   ├── modules/         auth, groups, expenses, currency, balances, settlements
│   │   └── lib/             money, split, settlement (pure, unit tested)
│   └── tests/
├── tripsplit-web/           ⚛️ React + Vite app
│   ├── src/
│   │   ├── api/             axios client with single-flight refresh
│   │   ├── features/        auth, groups, expenses, settlements, members
│   │   └── app/             routes, providers, error boundary
│   ├── e2e/                 🎭 Playwright happy-path test
│   └── tests/
├── docs/                    📋 production checklist
├── .github/workflows/       🤖 CI (backend, frontend, e2e)
├── docker-compose.yml       🐳 full stack with a Mongo replica set
└── README.md
```

</details>

---

## 🚀 Quick start (local)

### 📋 Prerequisites

- 🟩 Node.js 20 LTS and npm 10+
- 🐳 Docker Desktop *(optional, for the container setup)*
- 🍃 A MongoDB database (Atlas free tier works, or a local replica set)

### 1️⃣ Clone and install

```bash
git clone https://github.com/sayantandutta-18/TripSplit-Global.git
cd TripSplit-Global

cd tripsplit-api && npm ci && cd ..
cd tripsplit-web && npm ci && cd ..
```

### 2️⃣ Configure the API

```bash
cp tripsplit-api/.env.example tripsplit-api/.env
```

| 🔑 Variable | Required | Notes |
|---|:---:|---|
| `NODE_ENV` | ✅ | `development`, `test`, or `production` |
| `PORT` | ✅ | default `4000` |
| `CLIENT_URL` | ✅ | exact web origin, no trailing slash |
| `MONGODB_URI` | ✅ | Atlas `mongodb+srv://` or local `mongodb://` |
| `JWT_ACCESS_SECRET` | ✅ | 32+ characters |
| `JWT_REFRESH_SECRET` | ✅ | 32+ characters, different from the access secret |
| `ACCESS_TOKEN_TTL` | ➖ | default `15m` |
| `REFRESH_TOKEN_TTL` | ➖ | default `7d` |
| `EXCHANGE_RATE_PROVIDER` | ➖ | `frankfurter` (default) or `exchangerateapi` |
| `EXCHANGE_RATE_API_KEY` | 🔸 | only for `exchangerateapi` |
| `SENTRY_DSN` | ➖ | empty disables error reporting |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 3️⃣ Configure the web app

```bash
cp tripsplit-web/.env.example tripsplit-web/.env
```

| 🔑 Variable | Required | Notes |
|---|:---:|---|
| `VITE_API_URL` | ✅ | e.g. `http://localhost:4000/api` |
| `VITE_SENTRY_DSN` | ➖ | empty disables reporting |

> ⚠️ `VITE_*` values are compiled into the browser bundle and are **public**. Never put a secret in them.

### 4️⃣ Run it

Open two terminals:

```bash
# 🟢 Terminal 1: API
cd tripsplit-api && npm run dev

# ⚛️ Terminal 2: web
cd tripsplit-web && npm run dev
```

🎉 Open **http://localhost:5173** and start splitting!

---

## 🐳 Run with Docker

Spins up a single-node MongoDB replica set (needed for transactions), the API, and the web app.

```bash
cp .env.example .env          # fill JWT_ACCESS_SECRET and JWT_REFRESH_SECRET
docker compose up --build
```

| 🌐 Service | URL |
|---|---|
| ⚛️ Web | http://localhost:8080 |
| 🟢 API health | http://localhost:4000/api/health |

🛑 Stop with `docker compose down`. Add `-v` to also wipe the local database.

> ℹ️ Compose uses a local MongoDB, not Atlas. The API container's `MONGODB_URI` is set inside `docker-compose.yml`, so the Atlas URI in `.env` is not used there.

---

## 🧪 Testing

| 🧬 Suite | ▶️ Command | 🎯 Covers |
|---|---|---|
| 🟢 API | `cd tripsplit-api && npm test` | money, splits, settlements, auth, every route group, observability |
| 📊 API coverage | `npm run test:coverage` | gates: 70% lines/statements, 60% branches, 70% functions |
| 🔍 API lint | `npm run lint` | ESLint flat config |
| ⚛️ Web | `cd tripsplit-web && npm test` | auth store, refresh interceptor, pages, forms, split preview, error boundary |
| 📊 Web coverage | `npm run test:coverage` | gates: 60% lines/statements, 50% branches, 60% functions |
| 🎭 End-to-end | `npm run test:e2e` | register → trip → expense → balances, against real servers |

> 🔐 The e2e test needs `E2E_MONGODB_URI` pointing at a **dedicated test database**, never production.

---

## 📡 API reference

All routes live under `/api`. Protected routes expect `Authorization: Bearer <accessToken>`.

Every error uses one shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [], "requestId": "..." } }
```

<details>
<summary>🩺 <b>Health</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | ❤️ liveness |
| `GET` | `/health/ready` | 🟢 readiness (checks MongoDB, 503 if down) |

</details>

<details>
<summary>🔐 <b>Auth</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/auth/register` | 🆕 create an account |
| `POST` | `/auth/login` | 🔑 returns access token, sets refresh cookie |
| `POST` | `/auth/refresh` | 🔄 rotates the refresh cookie |
| `POST` | `/auth/logout` | 🚪 revokes refresh token, clears cookie |
| `GET` | `/auth/me` | 👤 current user |

</details>

<details>
<summary>🧳 <b>Groups (trips)</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/groups` | 🆕 create (creator becomes owner) |
| `GET` | `/groups` | 📋 my trips (cursor pagination) |
| `GET` | `/groups/:groupId` | 🔍 details (members only) |
| `PATCH` | `/groups/:groupId` | ✏️ update (owner, base currency locks after first expense) |
| `DELETE` | `/groups/:groupId` | 🗑️ soft delete (owner) |
| `POST` | `/groups/join` | 🎟️ join with invite code (idempotent) |
| `POST` | `/groups/:groupId/invites/regenerate` | 🔁 new invite code (owner) |
| `GET` | `/groups/:groupId/members` | 👥 list members |
| `DELETE` | `/groups/:groupId/members/:userId` | 🚫 remove member (owner) |
| `POST` | `/groups/:groupId/leave` | 👋 leave (owners transfer first) |
| `POST` | `/groups/:groupId/transfer-ownership` | 👑 hand over ownership (owner) |

</details>

<details>
<summary>🧾 <b>Expenses</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/groups/:groupId/expenses` | 💸 create with split and rate snapshot |
| `GET` | `/groups/:groupId/expenses` | 📋 list (cursor pagination, filters) |
| `GET` | `/groups/:groupId/expenses/:expenseId` | 🔍 details with shares |
| `PATCH` | `/groups/:groupId/expenses/:expenseId` | ✏️ update (optimistic locking via `version`) |
| `DELETE` | `/groups/:groupId/expenses/:expenseId` | 🗑️ soft delete (requires `version`) |

</details>

<details>
<summary>⚖️ <b>Balances & settlements</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/groups/:groupId/balances` | 📊 net balance per member + suggested transfers |
| `GET` | `/groups/:groupId/settlements/suggested` | 🧭 minimum set of transfers |
| `POST` | `/groups/:groupId/settlements` | 💳 record a payment (needs `Idempotency-Key`, UUID v4) |
| `GET` | `/groups/:groupId/settlements` | 📜 recorded payments |
| `DELETE` | `/groups/:groupId/settlements/:settlementId` | 🚫 void a payment (owner, row kept for audit) |

</details>

<details>
<summary>💱 <b>Currency</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/currencies/rate?from=EUR&to=BDT&date=2026-01-15` | 📈 rate for a date (cached) |
| `GET` | `/currencies/supported` | 🌐 supported currency codes |

</details>

**⏱️ Rate limits:** auth 10 / 15 min per IP · refresh 30 / 15 min per IP · currency 60 / 15 min per user

---

## 🔒 Security

- 🔐 **Passwords** hashed with bcrypt (cost 12). Unknown email and wrong password return the same error.
- 🎫 **Access tokens** are HS256, last 15 minutes, and carry only the user ID.
- 🔄 **Refresh tokens** are random, stored as SHA-256 hashes, rotated on every use. Replaying a used token revokes all of that user's sessions.
- 🍪 **Refresh cookie** is `httpOnly`, `SameSite=Strict`, scoped to `/api/auth`, and `Secure` in production.
- 🛡️ **Headers:** Helmet on the API. CSP and framing protection on the web app.
- 🕵️ **Privacy:** non-members get `404`, so a trip's existence is never revealed.
- 🧹 **Sentry** events have passwords, tokens, cookies, and request bodies stripped before leaving the process.
- 🤫 **Secrets** live only in environment variables. Nothing sensitive is committed.

📬 Found a vulnerability? Please open a **private security advisory** on GitHub, not a public issue.

---

## 🚢 Deployment

| 🧩 Part | 🏠 Host | ⚙️ Key settings |
|---|---|---|
| 🟢 API | Render (Docker) | Root `tripsplit-api`, Dockerfile `./Dockerfile`, health check `/api/health/ready` |
| ⚛️ Web | Vercel | Root `tripsplit-web`, preset Vite, `VITE_API_URL` as **Config** (not Secret) |
| 🍃 Database | MongoDB Atlas | dedicated user with `readWrite` on the app database only |

> 🔗 `CLIENT_URL` on Render must match the Vercel URL exactly. Mismatch = CORS errors.

Before every release, work through [`docs/PRODUCTION_CHECKLIST.md`](docs/PRODUCTION_CHECKLIST.md) and run `scripts/smoke.sh` against the live URLs.

---

## 🗺️ Roadmap & status

| ✅ Done | 🔜 Not in v1 |
|---|---|
| Backend API + tests | Push notifications |
| Web app: trips, expenses, balances, payments, members | Multi-device real-time sync |
| CI/CD + end-to-end tests | Bank integrations |
| Docker + Compose | |
| Production deployment | |

---

## 🤝 Contributing

1. 🌿 Branch from `main` as `cp-NN-short-name`
2. 🎯 Keep one checkpoint per branch
3. ✅ `npm test`, `npm run lint`, and `npm run build` must pass
4. 🟢 Pull requests need a green CI run to merge

---

## 📄 License

🚧 No license yet. Choose one before accepting outside contributions. Until then, all rights are reserved by the author.

---

<p align="center">
  Made with ☕ and a lot of decimal-place debugging. 💸
</p>
