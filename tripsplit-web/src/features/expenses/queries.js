import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExpense,
  getGroup,
  getRate,
  listExpenses,
  listMembers,
} from '../../api/groups.js';
import { groupQueryKeys } from '../groups/queries.js';

export const expenseQueryKeys = {
  expenses: (groupId) => ['groups', groupId, 'expenses'],
  balances: (groupId) => ['groups', groupId, 'balances'],
  members: (groupId) => ['groups', groupId, 'members'],
  rate: ({ from, to, date }) => ['currencies', 'rate', from, to, date],
};

export function useGroupDetailQuery(groupId) {
  return useQuery({
    queryKey: groupQueryKeys.detail(groupId),
    queryFn: () => getGroup(groupId),
    enabled: Boolean(groupId),
  });
}

export function useGroupMembersQuery(groupId, enabled = true) {
  return useQuery({
    queryKey: expenseQueryKeys.members(groupId),
    queryFn: () => listMembers(groupId),
    enabled: Boolean(groupId) && enabled,
  });
}

export function useExpensesQuery(groupId) {
  return useInfiniteQuery({
    queryKey: expenseQueryKeys.expenses(groupId),
    queryFn: ({ pageParam }) => listExpenses(groupId, { limit: 20, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(groupId),
  });
}

export function useCreateExpenseMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => createExpense(groupId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: expenseQueryKeys.expenses(groupId) });
      queryClient.invalidateQueries({ queryKey: expenseQueryKeys.balances(groupId) });
    },
  });
}

export function useRateQuery({ from, to, date }) {
  const normalizedFrom = typeof from === 'string' ? from.toUpperCase() : '';
  const normalizedTo = typeof to === 'string' ? to.toUpperCase() : '';
  const isValid =
    /^[A-Z]{3}$/.test(normalizedFrom) &&
    /^[A-Z]{3}$/.test(normalizedTo) &&
    normalizedFrom !== normalizedTo &&
    typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date);

  return useQuery({
    queryKey: expenseQueryKeys.rate({ from: normalizedFrom, to: normalizedTo, date }),
    queryFn: () => getRate({ from: normalizedFrom, to: normalizedTo, date }),
    enabled: isValid,
  });
}
