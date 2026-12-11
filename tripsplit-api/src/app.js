import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import mongoose from 'mongoose';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { requestIdMiddleware } from './middleware/requestId.js';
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

app.use(requestIdMiddleware);
app.use(helmet());
app.use(
  cors({
    origin: config.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.id,
    customProps: (req) => (req.user?._id ? { userId: String(req.user._id) } : {}),
    serializers: {
      req: (req) => ({
        id: req.id,
        method: req.method,
        url: typeof req.url === 'string' ? req.url.split('?')[0] : req.url,
      }),
      res: (res) => ({
        statusCode: res.statusCode,
      }),
    },
  }),
);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    time: new Date().toISOString(),
  });
});

app.get('/api/health/ready', async (_req, res) => {
  let timer;
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return res.status(503).json({ status: 'unavailable', db: 'down' });
    }
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB ping timeout')), 2000);
      }),
    ]);
    return res.status(200).json({ status: 'ready', db: 'up' });
  } catch {
    return res.status(503).json({ status: 'unavailable', db: 'down' });
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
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
