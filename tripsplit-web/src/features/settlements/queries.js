import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSettlement,
  getBalances,
  getSuggestedSettlements,
  listSettlements,
} from '../../api/groups.js';
import { expenseQueryKeys } from '../expenses/queries.js';

export const settlementQueryKeys = {
  balances: expenseQueryKeys.balances,
  suggested: (groupId) => ['groups', groupId, 'settlements', 'suggested'],
  settlements: (groupId) => ['groups', groupId, 'settlements'],
};

export function useBalancesQuery(groupId) {
  return useQuery({
    queryKey: settlementQueryKeys.balances(groupId),
    queryFn: () => getBalances(groupId),
    enabled: Boolean(groupId),
  });
}

export function useSuggestedSettlementsQuery(groupId) {
  return useQuery({
    queryKey: settlementQueryKeys.suggested(groupId),
    queryFn: () => getSuggestedSettlements(groupId),
    enabled: Boolean(groupId),
  });
}

export function useSettlementsQuery(groupId) {
  return useInfiniteQuery({
    queryKey: settlementQueryKeys.settlements(groupId),
    queryFn: ({ pageParam }) => listSettlements(groupId, { limit: 20, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(groupId),
  });
}

export function useRecordPaymentMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ payload, idempotencyKey }) =>
      createSettlement(groupId, payload, idempotencyKey),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settlementQueryKeys.balances(groupId) });
      queryClient.invalidateQueries({ queryKey: settlementQueryKeys.suggested(groupId) });
      queryClient.invalidateQueries({ queryKey: settlementQueryKeys.settlements(groupId) });
    },
  });
}
