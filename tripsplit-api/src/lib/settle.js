function assertSafeInt(value, label) {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer`);
  }
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function computeNetBalances(expenses, shares, settlements = []) {
  const rawBalances = Object.create(null);
  const activeExpenseIds = new Set();

  function addBalance(userId, delta) {
    if (!(userId in rawBalances)) {
      rawBalances[userId] = 0;
    }
    const next = rawBalances[userId] + delta;
    assertSafeInt(next, 'balance');
    rawBalances[userId] = next;
  }

  for (const expense of expenses) {
    if (expense.isDeleted) continue;
    assertSafeInt(expense.amountBaseMinor, 'expense.amountBaseMinor');
    activeExpenseIds.add(String(expense.id));
    addBalance(String(expense.paidBy), expense.amountBaseMinor);
  }

  for (const share of shares) {
    if (!activeExpenseIds.has(String(share.expenseId))) continue;
    assertSafeInt(share.shareBaseMinor, 'share.shareBaseMinor');
    addBalance(String(share.userId), -share.shareBaseMinor);
  }

  for (const settlement of settlements) {
    assertSafeInt(settlement.amountBaseMinor, 'settlement.amountBaseMinor');
    addBalance(String(settlement.fromUser), settlement.amountBaseMinor);
    addBalance(String(settlement.toUser), -settlement.amountBaseMinor);
  }

  const sortedIds = Object.keys(rawBalances).sort(compareStrings);
  let total = 0;
  const result = {};

  for (const userId of sortedIds) {
    total += rawBalances[userId];
    result[userId] = rawBalances[userId];
  }

  if (total !== 0) {
    throw new Error('BALANCE_INVARIANT_VIOLATED');
  }

  return result;
}

export function minimalTransfers(netBalances) {
  const creditors = [];
  const debtors = [];
  let sum = 0;

  for (const userId of Object.keys(netBalances).sort(compareStrings)) {
    const balance = netBalances[userId];
    assertSafeInt(balance, 'netBalance');
    sum += balance;
    if (balance > 0) {
      creditors.push({ userId, amount: balance });
    } else if (balance < 0) {
      debtors.push({ userId, amount: -balance });
    }
  }

  if (sum !== 0) {
    throw new Error('BALANCE_INVARIANT_VIOLATED');
  }

  const nonZeroCount = creditors.length + debtors.length;
  if (nonZeroCount === 0) {
    return [];
  }

  const transfers = [];
  const byMagnitudeDescThenIdAsc = (a, b) =>
    b.amount - a.amount || compareStrings(a.userId, b.userId);

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(byMagnitudeDescThenIdAsc);
    debtors.sort(byMagnitudeDescThenIdAsc);

    const creditor = creditors[0];
    const debtor = debtors[0];
    const transferAmount = Math.min(creditor.amount, debtor.amount);

    if (transferAmount > 0) {
      transfers.push({
        fromUser: debtor.userId,
        toUser: creditor.userId,
        amountBaseMinor: transferAmount,
      });
    }

    creditor.amount -= transferAmount;
    debtor.amount -= transferAmount;

    if (creditor.amount === 0) creditors.shift();
    if (debtor.amount === 0) debtors.shift();
  }

  if (transfers.length > nonZeroCount - 1) {
    throw new Error('TRANSFER_COUNT_VIOLATED');
  }

  return transfers.sort(
    (a, b) => compareStrings(a.fromUser, b.fromUser) || compareStrings(a.toUser, b.toUser),
  );
}
