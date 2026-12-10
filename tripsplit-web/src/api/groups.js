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
