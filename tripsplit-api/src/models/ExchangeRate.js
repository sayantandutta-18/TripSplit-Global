import mongoose from 'mongoose';

const exchangeRateSchema = new mongoose.Schema({
  base: {
    type: String,
    required: true,
    match: /^[A-Z]{3}$/,
  },
  quote: {
    type: String,
    required: true,
    match: /^[A-Z]{3}$/,
  },
  date: {
    type: Date,
    required: true,
  },
  rate: {
    type: String,
    required: true,
    match: /^\d+(\.\d{1,10})?$/,
  },
  provider: {
    type: String,
    required: true,
    trim: true,
  },
  fetchedAt: {
    type: Date,
    default: Date.now,
  },
});

exchangeRateSchema.index({ base: 1, quote: 1, date: 1 }, { unique: true });

export const ExchangeRate = mongoose.model('ExchangeRate', exchangeRateSchema);
