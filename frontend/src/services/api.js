import axios from 'axios';

let inMemoryToken = null;
let unauthorizedHandler = null;
let tokenRefreshedHandler = null;
let refreshPromise = null;

export function setAuthToken(token) {
  inMemoryToken = token;
}

export function getAuthToken() {
  return inMemoryToken;
}

export function setOnUnauthorized(handler) {
  unauthorizedHandler = handler;
}

export function setOnTokenRefreshed(handler) {
  tokenRefreshedHandler = handler;
}

function resolveApiBaseUrl() {
  const configured = import.meta.env?.VITE_API_URL;
  if (!configured) return '/api';

  // If VITE_API_URL points to localhost while running on a deployed/cloud host, use same-origin /api
  if (
    typeof window !== 'undefined' &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname) &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(configured)
  ) {
    return '/api';
  }

  return configured;
}

export const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  withCredentials: true,
  timeout: 15000,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = api
      .post('/auth/refresh')
      .then(({ data }) => {
        if (data?.token) {
          inMemoryToken = data.token;
          tokenRefreshedHandler?.({ token: data.token, user: data.user });
          return data.token;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.request.use((config) => {
  if (inMemoryToken) {
    config.headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const originalRequest = error.config;
      const url = originalRequest?.url || '';
      const isAuthLifecycle =
        url.includes('/auth/login') ||
        url.includes('/auth/register') ||
        url.includes('/auth/verify-email') ||
        url.includes('/auth/resend-otp') ||
        url.includes('/auth/admin-2fa/') ||
        url.includes('/auth/forgot-password') ||
        url.includes('/auth/reset-password') ||
        url.includes('/auth/setup-admin') ||
        url.includes('/auth/refresh') ||
        url.includes('/auth/logout');

      if (!isAuthLifecycle && originalRequest && !originalRequest._retry) {
        originalRequest._retry = true;
        const freshToken = await refreshAccessToken();
        if (freshToken) {
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${freshToken}`;
          return api(originalRequest);
        }
      }

      if (!isAuthLifecycle && unauthorizedHandler) {
        unauthorizedHandler();
      }
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(error) {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (data?.message) return data.message;
    if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
      return 'Unable to reach the server. Please check that the backend is running and try again.';
    }
    if (error.message) return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred.';
}
