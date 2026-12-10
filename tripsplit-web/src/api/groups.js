import { apiClient } from './client.js';

export async function listGroups({ limit, cursor } = {}) {
  const params = {};
  if (limit !== undefined) params.limit = limit;
  if (cursor !== undefined) params.cursor = cursor;

  const response = await apiClient.get('/groups', { params });
  return response.data;
}

export async function createGroup(payload) {
  const response = await apiClient.post('/groups', payload);
  return response.data;
}

export async function getGroup(groupId) {
  const response = await apiClient.get(`/groups/${groupId}`);
  return response.data;
}

export async function joinGroup({ inviteCode, displayName }) {
  const response = await apiClient.post('/groups/join', { inviteCode, displayName });
  return response.data;
}

export async function listMembers(groupId, { limit, cursor } = {}) {
  const params = {};
  if (limit !== undefined) params.limit = limit;
  if (cursor !== undefined) params.cursor = cursor;

  const response = await apiClient.get(`/groups/${groupId}/members`, { params });
  return response.data;
}

export async function listExpenses(groupId, { limit, cursor } = {}) {
  const params = {};
  if (limit !== undefined) params.limit = limit;
  if (cursor !== undefined) params.cursor = cursor;

  const response = await apiClient.get(`/groups/${groupId}/expenses`, { params });
  return response.data;
}

export async function getExpense(groupId, expenseId) {
  const response = await apiClient.get(`/groups/${groupId}/expenses/${expenseId}`);
  return response.data;
}

export async function createExpense(groupId, payload) {
  const response = await apiClient.post(`/groups/${groupId}/expenses`, payload);
  return response.data;
}

export async function getRate({ from, to, date }) {
  const response = await apiClient.get('/currencies/rate', {
    params: { from, to, date },
  });
  return response.data;
}

export async function getBalances(groupId) {
  const response = await apiClient.get(`/groups/${groupId}/balances`);
  return response.data;
}

export async function getSuggestedSettlements(groupId) {
  const response = await apiClient.get(`/groups/${groupId}/settlements/suggested`);
  return response.data;
}

export async function listSettlements(groupId, { limit, cursor } = {}) {
  const params = {};
  if (limit !== undefined) params.limit = limit;
  if (cursor !== undefined) params.cursor = cursor;

  const response = await apiClient.get(`/groups/${groupId}/settlements`, { params });
  return response.data;
}

export async function createSettlement(groupId, payload, idempotencyKey) {
  const response = await apiClient.post(`/groups/${groupId}/settlements`, payload, {
    headers: {
      'Idempotency-Key': idempotencyKey,
    },
  });
  return response.data;
}

export async function voidSettlement(groupId, settlementId) {
  const response = await apiClient.delete(`/groups/${groupId}/settlements/${settlementId}`);
  return response.data;
}

export async function regenerateInvite(groupId) {
  const response = await apiClient.post(`/groups/${groupId}/invites/regenerate`);
  return response.data;
}

export async function removeMember(groupId, userId) {
  const response = await apiClient.delete(`/groups/${groupId}/members/${userId}`);
  return response.data;
}

export async function leaveGroup(groupId) {
  const response = await apiClient.post(`/groups/${groupId}/leave`);
  return response.data;
}

export async function transferOwnership(groupId, userId) {
  const response = await apiClient.post(`/groups/${groupId}/transfer-ownership`, { userId });
  return response.data;
}

export async function deleteGroup(groupId) {
  const response = await apiClient.delete(`/groups/${groupId}`);
  return response.data;
}
