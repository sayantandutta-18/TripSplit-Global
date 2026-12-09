import axios from 'axios';
import { API_URL } from '../lib/env.js';
import { useAuthStore } from '../stores/authStore.js';

export const apiClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

let refreshPromise = null;

export async function refreshAccessToken() {
  const response = await apiClient.post('/auth/refresh');
  return response.data.accessToken;
}

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;

    if (!originalRequest || status !== 401 || originalRequest._retried) {
      return Promise.reject(error);
    }

    const url = String(originalRequest.url ?? '');
    if (url.includes('/auth/refresh') || url.includes('/auth/login')) {
      return Promise.reject(error);
    }

    originalRequest._retried = true;

    try {
      if (!refreshPromise) {
        refreshPromise = refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
      }

      const newToken = await refreshPromise;
      useAuthStore.getState().setAccessToken(newToken);
      originalRequest.headers = originalRequest.headers ?? {};
      originalRequest.headers.Authorization = `Bearer ${newToken}`;
      return apiClient(originalRequest);
    } catch {
      useAuthStore.getState().clearSession();
      return Promise.reject(error);
    }
  },
);
