import app from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'API server listening');
});

function shutdown(signal) {
  logger.info({ signal }, 'Shutdown signal received, closing HTTP server');
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
