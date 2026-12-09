import { computeNetBalances, minimalTransfers } from '../src/lib/settle.js';
import { splitEqual } from '../src/lib/split.js';

function applyTransfers(balances, transfers) {
  const next = { ...balances };
  for (const t of transfers) {
    next[t.fromUser] = (next[t.fromUser] ?? 0) + t.amountBaseMinor;
    next[t.toUser] = (next[t.toUser] ?? 0) - t.amountBaseMinor;
  }
  return next;
}

describe('settle pure functions', () => {
  it('settles two people (A paid 100 for both -> B transfers 50 to A)', () => {
    const balances = computeNetBalances(
      [{ id: 'e1', amountBaseMinor: 100, paidBy: 'A', isDeleted: false }],
      [
        { expenseId: 'e1', userId: 'A', shareBaseMinor: 50 },
        { expenseId: 'e1', userId: 'B', shareBaseMinor: 50 },
      ],
      [],
    );

    expect(balances).toEqual({ A: 50, B: -50 });
    expect(minimalTransfers(balances)).toEqual([
      { fromUser: 'B', toUser: 'A', amountBaseMinor: 50 },
    ]);
  });

  it('reduces a three-person cycle to at most 2 transfers and zeroes all balances', () => {
    const balances = computeNetBalances(
      [
        { id: 'e1', amountBaseMinor: 100, paidBy: 'A', isDeleted: false },
        { id: 'e2', amountBaseMinor: 150, paidBy: 'B', isDeleted: false },
        { id: 'e3', amountBaseMinor: 90, paidBy: 'C', isDeleted: false },
      ],
      [
        { expenseId: 'e1', userId: 'B', shareBaseMinor: 100 },
        { expenseId: 'e2', userId: 'C', shareBaseMinor: 150 },
        { expenseId: 'e3', userId: 'A', shareBaseMinor: 90 },
      ],
      [],
    );

    const transfers = minimalTransfers(balances);
    expect(transfers.length).toBeLessThanOrEqual(2);
    const settled = applyTransfers(balances, transfers);
    expect(Object.values(settled).every((v) => v === 0)).toBe(true);
  });

  it('returns empty array when already settled (all zeros)', () => {
    expect(minimalTransfers({ A: 0, B: 0, C: 0 })).toEqual([]);
  });

  it('handles one person paying for everyone (A pays 300, split 3 ways)', () => {
    const balances = computeNetBalances(
      [{ id: 'e1', amountBaseMinor: 300, paidBy: 'A', isDeleted: false }],
      [
        { expenseId: 'e1', userId: 'A', shareBaseMinor: 100 },
        { expenseId: 'e1', userId: 'B', shareBaseMinor: 100 },
        { expenseId: 'e1', userId: 'C', shareBaseMinor: 100 },
      ],
      [],
    );

    expect(minimalTransfers(balances)).toEqual([
      { fromUser: 'B', toUser: 'A', amountBaseMinor: 100 },
      { fromUser: 'C', toUser: 'A', amountBaseMinor: 100 },
    ]);
  });

  it('handles odd amounts with remainders from splitEqual', () => {
    const shares = splitEqual(1000, ['u1', 'u2', 'u3']).map((s) => ({
      expenseId: 'e1',
      userId: s.userId,
      shareBaseMinor: s.shareMinor,
    }));

    const balances = computeNetBalances(
      [{ id: 'e1', amountBaseMinor: 1000, paidBy: 'u2', isDeleted: false }],
      shares,
      [],
    );

    const transfers = minimalTransfers(balances);
    const settled = applyTransfers(balances, transfers);
    expect(Object.values(settled).every((v) => v === 0)).toBe(true);
  });

  it('breaks creditor ties deterministically by smaller userId first', () => {
    const transfers = minimalTransfers({ A: 50, B: 50, C: -100 });
    expect(transfers).toEqual([
      { fromUser: 'C', toUser: 'A', amountBaseMinor: 50 },
      { fromUser: 'C', toUser: 'B', amountBaseMinor: 50 },
    ]);
  });

  it('computeNetBalances ignores deleted expenses and their shares', () => {
    const balances = computeNetBalances(
      [
        { id: 'e1', amountBaseMinor: 100, paidBy: 'A', isDeleted: false },
        { id: 'e2', amountBaseMinor: 500, paidBy: 'B', isDeleted: true },
      ],
      [
        { expenseId: 'e1', userId: 'A', shareBaseMinor: 50 },
        { expenseId: 'e1', userId: 'B', shareBaseMinor: 50 },
        { expenseId: 'e2', userId: 'A', shareBaseMinor: 250 },
        { expenseId: 'e2', userId: 'B', shareBaseMinor: 250 },
      ],
      [],
    );

    expect(balances).toEqual({ A: 50, B: -50 });
  });

  it('computeNetBalances ignores shares whose expenseId does not exist in expenses', () => {
    const balances = computeNetBalances(
      [{ id: 'e1', amountBaseMinor: 100, paidBy: 'A', isDeleted: false }],
      [
        { expenseId: 'e1', userId: 'A', shareBaseMinor: 50 },
        { expenseId: 'e1', userId: 'B', shareBaseMinor: 50 },
        { expenseId: 'orphan', userId: 'C', shareBaseMinor: 999 },
      ],
      [],
    );

    expect(balances).toEqual({ A: 50, B: -50 });
  });

  it('computeNetBalances applies settlements (fromUser up, toUser down) and sums to 0', () => {
    const balances = computeNetBalances(
      [{ id: 'e1', amountBaseMinor: 100, paidBy: 'A', isDeleted: false }],
      [
        { expenseId: 'e1', userId: 'A', shareBaseMinor: 50 },
        { expenseId: 'e1', userId: 'B', shareBaseMinor: 50 },
      ],
      [{ fromUser: 'B', toUser: 'A', amountBaseMinor: 30 }],
    );

    expect(balances).toEqual({ A: 20, B: -20 });
    expect(balances.A + balances.B).toBe(0);
  });

  it('computeNetBalances throws BALANCE_INVARIANT_VIOLATED when expense amount != sum of shares', () => {
    expect(() =>
      computeNetBalances(
        [{ id: 'e1', amountBaseMinor: 100, paidBy: 'A', isDeleted: false }],
        [
          { expenseId: 'e1', userId: 'A', shareBaseMinor: 50 },
          { expenseId: 'e1', userId: 'B', shareBaseMinor: 60 },
        ],
        [],
      ),
    ).toThrow('BALANCE_INVARIANT_VIOLATED');
  });

  it('computeNetBalances throws when an amount is not a safe integer', () => {
    expect(() =>
      computeNetBalances(
        [{ id: 'e1', amountBaseMinor: 1.5, paidBy: 'A', isDeleted: false }],
        [{ expenseId: 'e1', userId: 'A', shareBaseMinor: 1.5 }],
        [],
      ),
    ).toThrow();
  });

  it('minimalTransfers throws BALANCE_INVARIANT_VIOLATED when input sum is not 0', () => {
    expect(() => minimalTransfers({ A: 50, B: -40 })).toThrow('BALANCE_INVARIANT_VIOLATED');
  });

  it('property test: 500 random scenarios zero all balances with at most (nonZero - 1) transfers', () => {
    // Deterministic PRNG (LCG) for reproducible property test runs
    let seed = 42;
    const randInt = (min, max) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return min + (seed % (max - min + 1));
    };

    for (let trial = 0; trial < 500; trial += 1) {
      const userCount = randInt(2, 8);
      const users = Array.from({ length: userCount }, (_, i) => `u${i + 1}`);
      const expenseCount = randInt(1, 20);
      const expenses = [];
      const shares = [];

      for (let e = 0; e < expenseCount; e += 1) {
        const amountBaseMinor = randInt(1, 50000);
        const paidBy = users[randInt(0, userCount - 1)];
        const expenseId = `exp_${e}`;
        expenses.push({ id: expenseId, amountBaseMinor, paidBy, isDeleted: false });

        const participantCount = randInt(1, userCount);
        const participants = users.slice(0, participantCount);
        for (const s of splitEqual(amountBaseMinor, participants)) {
          shares.push({ expenseId, userId: s.userId, shareBaseMinor: s.shareMinor });
        }
      }

      const balances = computeNetBalances(expenses, shares, []);
      const nonZeroCount = Object.values(balances).filter((v) => v !== 0).length;
      const transfers = minimalTransfers(balances);

      if (nonZeroCount > 0) {
        expect(transfers.length).toBeLessThanOrEqual(nonZeroCount - 1);
      } else {
        expect(transfers).toHaveLength(0);
      }

      const settled = applyTransfers(balances, transfers);
      for (const val of Object.values(settled)) {
        expect(val).toBe(0);
      }
    }
  });
});
