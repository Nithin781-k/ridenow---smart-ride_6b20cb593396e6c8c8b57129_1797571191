import {
  apiRequest,
  clearCsrfToken,
  fetchCsrfToken,
} from './api';

export async function getCsrfToken(signal) {
  return fetchCsrfToken(signal);
}

export async function registerRider({ name, email, phone, password }) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: { name, email, phone, password, role: 'rider' },
  });
}

export async function loginUser({ email, password, loginType }) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: {
      email,
      password,
      ...(loginType ? { loginType } : {}),
    },
  });
}

export async function logoutUser() {
  const result = await apiRequest('/auth/logout', {
    method: 'POST',
  });
  clearCsrfToken();
  // Re-bootstrap CSRF token so subsequent login/register works without a page reload
  await fetchCsrfToken().catch(() => null);
  return result;
}

export async function getCurrentUser(signal) {
  return apiRequest('/auth/me', {
    method: 'GET',
    signal,
  });
}
