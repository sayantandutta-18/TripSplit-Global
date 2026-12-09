import { getRate, getSupportedCurrencies } from './service.js';

export async function rate(req, res, next) {
  try {
    const result = await getRate(req.query.from, req.query.to, req.query.date);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function supported(_req, res, next) {
  try {
    const result = await getSupportedCurrencies();
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
