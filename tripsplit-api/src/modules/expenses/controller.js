import { createExpense, listExpenses, getExpense } from './service.js';

export async function create(req, res, next) {
  try {
    const expense = await createExpense(req.user._id, req.params.groupId, req.body ?? {});
    res.status(201).json({ expense });
  } catch (err) {
    next(err);
  }
}

export async function list(req, res, next) {
  try {
    const result = await listExpenses(req.user._id, req.params.groupId, req.query ?? {});
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function get(req, res, next) {
  try {
    const expense = await getExpense(req.user._id, req.params.groupId, req.params.expenseId);
    res.status(200).json({ expense });
  } catch (err) {
    next(err);
  }
}
