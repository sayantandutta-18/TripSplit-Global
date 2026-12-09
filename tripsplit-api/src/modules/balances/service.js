import { logger } from '../../config/logger.js';
import { AppError } from '../../lib/AppError.js';
import { fromMinor } from '../../lib/money.js';
import { computeNetBalances, minimalTransfers } from '../../lib/settle.js';
import { Expense } from '../../models/Expense.js';
import { ExpenseShare } from '../../models/ExpenseShare.js';
import { Settlement } from '../../models/Settlement.js';
import { Membership } from '../../models/Membership.js';
import { getGroupForMember } from '../groups/service.js';

export async function loadBalanceInputs(groupId) {
  const rawExpenses = await Expense.find({ group: groupId, isDeleted: false })
    .select('_id amountBaseMinor paidBy')
    .lean();

  const expenseIds = rawExpenses.map((e) => e._id);

  const [rawShares, rawSettlements] = await Promise.all([
    expenseIds.length > 0
      ? ExpenseShare.find({ group: groupId, expense: { $in: expenseIds } })
          .select('expense user shareBaseMinor')
          .lean()
      : [],
    Settlement.find({ group: groupId, voided: false }).select('fromUser toUser amountBaseMinor').lean(),
  ]);

  const expenses = rawExpenses.map((e) => ({
    id: String(e._id),
    amountBaseMinor: e.amountBaseMinor,
    paidBy: String(e.paidBy),
    isDeleted: false,
  }));

  const shares = rawShares.map((s) => ({
    expenseId: String(s.expense),
    userId: String(s.user),
    shareBaseMinor: s.shareBaseMinor,
  }));

  const settlements = rawSettlements.map((st) => ({
    fromUser: String(st.fromUser),
    toUser: String(st.toUser),
    amountBaseMinor: st.amountBaseMinor,
  }));

  return { expenses, shares, settlements };
}

export async function getBalances(actorId, groupId) {
  const { group } = await getGroupForMember(actorId, groupId);
  const { expenses, shares, settlements } = await loadBalanceInputs(groupId);

  let net;
  let transfers;
  try {
    net = computeNetBalances(expenses, shares, settlements);
    transfers = minimalTransfers(net);
  } catch (err) {
    if (err?.message === 'BALANCE_INVARIANT_VIOLATED' || err?.message === 'TRANSFER_COUNT_VIOLATED') {
      logger.error({ groupId: String(groupId) }, 'Balance invariant violated');
      throw new AppError(500, 'INTERNAL_ERROR', 'Failed to compute group balances');
    }
    throw err;
  }

  const userIds = Object.keys(net);
  const memberships = await Membership.find({
    group: groupId,
    user: { $in: userIds },
  })
    .select('user displayName')
    .lean();

  const displayNameByUser = new Map(memberships.map((m) => [String(m.user), m.displayName]));

  const balances = userIds.map((userId) => ({
    userId,
    netBaseMinor: net[userId],
    amountBase: fromMinor(net[userId], group.baseCurrency),
    displayName: displayNameByUser.get(userId) ?? 'Former member',
  }));

  const totalSpentBaseMinor = expenses.reduce((sum, e) => sum + e.amountBaseMinor, 0);

  const suggestedTransfers = transfers.map((t) => ({
    fromUser: t.fromUser,
    toUser: t.toUser,
    amountBaseMinor: t.amountBaseMinor,
    amountBase: fromMinor(t.amountBaseMinor, group.baseCurrency),
  }));

  return {
    currency: group.baseCurrency,
    balances,
    totalSpentBaseMinor,
    amountBase: fromMinor(totalSpentBaseMinor, group.baseCurrency),
    suggestedTransfers,
  };
}

export async function getSuggestedSettlements(actorId, groupId) {
  const { currency, suggestedTransfers } = await getBalances(actorId, groupId);
  return { currency, suggestedTransfers };
}
