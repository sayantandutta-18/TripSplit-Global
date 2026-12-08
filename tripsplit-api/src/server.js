import app from './app.js';
import { config } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { logger } from './config/logger.js';

let server;

async function start() {
  await connectDb(config.MONGODB_URI);
  server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, env: config.NODE_ENV }, 'API server listening');
  });
}

async function shutdown(signal) {
  logger.info({ signal }, 'Shutdown signal received, closing HTTP server');
  if (server) {
    await new Promise((resolve) => server.close(resolve));
    logger.info('HTTP server closed');
  }
  await disconnectDb();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch((err) => {
  logger.error({ error: err.message }, 'Failed to start server');
  process.exit(1);
});
