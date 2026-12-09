import { getBalances, getSuggestedSettlements } from './service.js';

export async function balances(req, res, next) {
  try {
    const result = await getBalances(req.user._id, req.params.groupId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function suggested(req, res, next) {
  try {
    const result = await getSuggestedSettlements(req.user._id, req.params.groupId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
