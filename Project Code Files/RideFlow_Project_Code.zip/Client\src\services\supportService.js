import { apiRequest } from './api';

export async function createSupportTicket(payload) {
  return apiRequest('/support/tickets', {
    method: 'POST',
    body: payload,
  });
}

export async function getMySupportTickets({ status = '', page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) params.set('status', status);

  return apiRequest(`/support/tickets?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getMySupportTicketDetails(ticketId, signal) {
  return apiRequest(`/support/tickets/${ticketId}`, {
    method: 'GET',
    signal,
  });
}

export async function replyToSupportTicket(ticketId, body) {
  return apiRequest(`/support/tickets/${ticketId}/replies`, {
    method: 'POST',
    body: { body },
  });
}
