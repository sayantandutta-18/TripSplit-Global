import { AppError } from '../../lib/AppError.js';
import { createSettlement, listSettlements, deleteSettlement } from './service.js';

function sanitizeSettlement({ createdBy: _createdBy, ...rest }) {
  return rest;
}

export async function create(req, res, next) {
  try {
    const idempotencyKey = req.get('Idempotency-Key');
    if (!idempotencyKey) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Idempotency-Key header is required', [
        { field: 'Idempotency-Key', message: 'Header is required' },
      ]);
    }

    const result = await createSettlement(
      req.user._id,
      req.params.groupId,
      req.body,
      idempotencyKey,
    );

    const settlement = sanitizeSettlement(result.settlement);
    if (result.replayed) {
      res.set('Idempotent-Replayed', 'true');
      return res.status(200).json({ settlement, replayed: true });
    }

    return res.status(201).json({ settlement, replayed: false });
  } catch (err) {
    return next(err);
  }
}

export async function list(req, res, next) {
  try {
    const result = await listSettlements(req.user._id, req.params.groupId, req.query);
    return res.status(200).json({
      items: result.items.map(sanitizeSettlement),
      nextCursor: result.nextCursor,
    });
  } catch (err) {
    return next(err);
  }
}

export async function remove(req, res, next) {
  try {
    await deleteSettlement(req.user._id, req.params.groupId, req.params.settlementId);
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
