import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRouter from './modules/auth/routes.js';
import groupsRouter from './modules/groups/routes.js';
import currencyRouter from './modules/currency/routes.js';
import expensesRouter from './modules/expenses/routes.js';
import balancesRouter from './modules/balances/routes.js';
import settlementsRouter from './modules/settlements/routes.js';

const app = express();
// Trust Render's reverse proxy so rate limiting uses the real client IP
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin: config.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(pinoHttp({ logger }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/groups', balancesRouter);
app.use('/api/groups', settlementsRouter);
app.use('/api/groups/:groupId/expenses', expensesRouter);
app.use('/api/currencies', currencyRouter);

app.use((_req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found',
      details: [],
    },
  });
});

app.use(errorHandler);

export default app;
