import { apiRequest, setCsrfToken } from './api';

export async function getMyAccount(signal) {
  return apiRequest('/account', {
    method: 'GET',
    signal,
  });
}

export async function updateMyProfile(payload) {
  return apiRequest('/account/profile', {
    method: 'PATCH',
    body: payload,
  });
}

export async function changeMyPassword({ currentPassword, newPassword }) {
  const response = await apiRequest('/account/password', {
    method: 'PATCH',
    body: { currentPassword, newPassword },
  });
  if (response?.data?.csrfToken) {
    setCsrfToken(response.data.csrfToken);
  }
  return response;
}
