import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createGroup, joinGroup, listGroups } from '../../api/groups.js';

export const groupQueryKeys = {
  all: ['groups'],
  detail: (groupId) => ['groups', groupId],
};

export function useGroupsQuery() {
  return useQuery({
    queryKey: groupQueryKeys.all,
    queryFn: () => listGroups(),
  });
}

export function useCreateGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGroup,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: groupQueryKeys.all });
    },
  });
}

export function useJoinGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: joinGroup,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: groupQueryKeys.all });
    },
  });
}
