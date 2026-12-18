import { apiRequest } from './api';

export async function getMyNotifications({
  unreadOnly = false,
  page = 1,
  limit = 15,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (unreadOnly) {
    params.set('unreadOnly', 'true');
  }

  return apiRequest(`/notifications?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getUnreadNotificationCount(signal) {
  return apiRequest('/notifications/unread-count', {
    method: 'GET',
    signal,
  });
}

export async function markNotificationRead(notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, {
    method: 'PATCH',
  });
}

export async function markAllNotificationsRead() {
  return apiRequest('/notifications/read-all', {
    method: 'PATCH',
  });
}
