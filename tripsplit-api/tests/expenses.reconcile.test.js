import { convertAndReconcileShares } from '../src/modules/expenses/service.js';

describe('convertAndReconcileShares', () => {
  it('throws 500 INTERNAL_ERROR when originalShares is empty', () => {
    expect(() => convertAndReconcileShares([], 'USD', 'USD', '1', 100)).toThrow(
      expect.objectContaining({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
      }),
    );
  });
});
