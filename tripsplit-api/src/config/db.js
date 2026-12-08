import mongoose from 'mongoose';
import { logger } from './logger.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function connectDb(uri, { maxAttempts = 3, delayMs = 2000 } = {}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      logger.info('MongoDB connected');
      return;
    } catch (err) {
      logger.warn(
        { attempt, maxAttempts, error: err.message },
        'MongoDB connection attempt failed',
      );
      if (attempt === maxAttempts) {
        throw err;
      }
      await sleep(delayMs);
    }
  }
}

export async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}
