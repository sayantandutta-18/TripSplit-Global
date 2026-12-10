import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteGroup,
  leaveGroup,
  listMembers,
  regenerateInvite,
  removeMember,
  transferOwnership,
} from '../../api/groups.js';
import { groupQueryKeys } from '../groups/queries.js';
import { expenseQueryKeys } from '../expenses/queries.js';

export const memberQueryKeys = {
  members: expenseQueryKeys.members,
  groupDetail: groupQueryKeys.detail,
  groupsAll: groupQueryKeys.all,
};

export function useMembersQuery(groupId) {
  return useQuery({
    queryKey: memberQueryKeys.members(groupId),
    queryFn: () => listMembers(groupId),
    enabled: Boolean(groupId),
  });
}

export function useRegenerateInviteMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => regenerateInvite(groupId),
    onSuccess: (data) => {
      queryClient.setQueryData(memberQueryKeys.groupDetail(groupId), (old) =>
        old?.group
          ? { ...old, group: { ...old.group, inviteCode: data.inviteCode } }
          : old,
      );
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.groupDetail(groupId) });
    },
  });
}

export function useRemoveMemberMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId) => removeMember(groupId, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.members(groupId) });
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.groupDetail(groupId) });
    },
  });
}

export function useLeaveGroupMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => leaveGroup(groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.groupsAll });
    },
  });
}

export function useTransferOwnershipMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId) => transferOwnership(groupId, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.members(groupId) });
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.groupDetail(groupId) });
    },
  });
}

export function useDeleteGroupMutation(groupId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteGroup(groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberQueryKeys.groupsAll });
    },
  });
}
