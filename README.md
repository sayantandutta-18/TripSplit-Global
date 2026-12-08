# TripSplit Global

Multi-currency group expense tracker for international trips, built with the MERN stack.

## Project Structure

- `tripsplit-api/` — Express.js backend (ES modules, Zod validation, Pino logging, Jest + Supertest)
- `tripsplit-web/` — React + Vite frontend (Tailwind CSS v4, React Router, Axios)
- `docs/` — Project documentation and production checklist
- `.github/workflows/` — CI/CD workflows (added in a later checkpoint)

## Prerequisites

- Node.js 20+ and npm

## Running Locally (Two Terminals)

### 1. Start the Backend (`tripsplit-api`)

```bash
cd tripsplit-api
npm install
cp .env.example .env
```

Edit `tripsplit-api/.env` with local development values:

```env
NODE_ENV=development
PORT=4000
CLIENT_URL=http://localhost:5173
```

Start the API server:

```bash
npm run dev
```

Verify health endpoint: [http://localhost:4000/api/health](http://localhost:4000/api/health)

### 2. Start the Frontend (`tripsplit-web`)

In a second terminal:

```bash
cd tripsplit-web
npm install
cp .env.example .env
```

Edit `tripsplit-web/.env` with local development values:

```env
VITE_API_URL=http://localhost:4000/api
```

Start the Vite dev server:

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## Testing

```bash
# Backend tests
cd tripsplit-api && npm test

# Frontend tests
cd tripsplit-web && npm test
```
