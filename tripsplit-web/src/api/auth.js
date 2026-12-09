import { apiClient } from './client.js';

export async function register(payload) {
  const response = await apiClient.post('/auth/register', payload);
  return response.data;
}

export async function login(payload) {
  const response = await apiClient.post('/auth/login', payload);
  return response.data;
}

export async function logout() {
  await apiClient.post('/auth/logout');
}

export async function me() {
  const response = await apiClient.get('/auth/me');
  return response.data;
}
