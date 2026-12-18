import { apiRequest } from './api';

export async function getAdminUsers({
  search = '',
  role = '',
  isActive = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search.trim()) params.set('search', search.trim());
  if (role) params.set('role', role);
  if (isActive !== '') params.set('isActive', String(isActive));

  return apiRequest(`/admin/users?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminUserDetails(userId, signal) {
  return apiRequest(`/admin/users/${userId}`, {
    method: 'GET',
    signal,
  });
}

export async function updateAdminUserStatus(userId, isActive) {
  return apiRequest(`/admin/users/${userId}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}

export async function getDriverApplications({
  status = '',
  isAvailable = '',
  isActive = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) params.set('status', status);
  if (isAvailable !== '') params.set('isAvailable', String(isAvailable));
  if (isActive !== '') params.set('isActive', String(isActive));
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/drivers?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminDriverDetails(driverProfileId, signal) {
  return apiRequest(`/admin/drivers/${driverProfileId}`, {
    method: 'GET',
    signal,
  });
}

export async function updateAdminDriverStatus(driverProfileId, isActive) {
  return apiRequest(`/admin/drivers/${driverProfileId}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}

export async function verifyDriverApplication(driverProfileId, { status, rejectionReason }) {
  return apiRequest(`/admin/drivers/${driverProfileId}/verify`, {
    method: 'PATCH',
    body: rejectionReason ? { status, rejectionReason } : { status },
  });
}

export async function getBusOperatorApplications({
  status = '',
  isActive = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) params.set('status', status);
  if (isActive !== '') params.set('isActive', String(isActive));
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/operators?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminOperatorDetails(operatorId, signal) {
  return apiRequest(`/admin/operators/${operatorId}`, {
    method: 'GET',
    signal,
  });
}

export async function updateAdminOperatorStatus(operatorId, isActive) {
  return apiRequest(`/admin/operators/${operatorId}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}

export async function verifyBusOperatorApplication(operatorId, { status, rejectionReason }) {
  return apiRequest(`/admin/operators/${operatorId}/verify`, {
    method: 'PATCH',
    body: rejectionReason ? { status, rejectionReason } : { status },
  });
}

export async function getAdminFleet({
  assetType = 'all',
  isActive = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    assetType,
    page: String(page),
    limit: String(limit),
  });
  if (isActive !== '') params.set('isActive', String(isActive));
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/fleet?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminAnalytics(signal) {
  return apiRequest('/admin/analytics', {
    method: 'GET',
    signal,
  });
}

export async function getAdminRides({
  status = '',
  vehicleType = '',
  date = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    tzOffsetMinutes: String(new Date().getTimezoneOffset()),
  });
  if (status) params.set('status', status);
  if (vehicleType) params.set('vehicleType', vehicleType);
  if (date) params.set('date', date);
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/rides?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminRideDetails(rideId, signal) {
  return apiRequest(`/admin/rides/${rideId}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminBusBookings({
  status = '',
  date = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    tzOffsetMinutes: String(new Date().getTimezoneOffset()),
  });
  if (status) params.set('status', status);
  if (date) params.set('date', date);
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/bus-bookings?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminBusBookingDetails(bookingId, signal) {
  return apiRequest(`/admin/bus-bookings/${bookingId}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminPayments({
  status = '',
  method = '',
  bookingType = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) params.set('status', status);
  if (method) params.set('method', method);
  if (bookingType) params.set('bookingType', bookingType);
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/payments?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminPaymentDetails(paymentId, signal) {
  return apiRequest(`/admin/payments/${paymentId}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminSupportTickets({
  status = '',
  category = '',
  priority = '',
  search = '',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  if (priority) params.set('priority', priority);
  if (search.trim()) params.set('search', search.trim());

  return apiRequest(`/admin/support/tickets?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getAdminSupportTicketDetails(ticketId, signal) {
  return apiRequest(`/admin/support/tickets/${ticketId}`, {
    method: 'GET',
    signal,
  });
}

export async function replyAdminSupportTicket(ticketId, { body, isInternal = false }) {
  return apiRequest(`/admin/support/tickets/${ticketId}/replies`, {
    method: 'POST',
    body: { body, isInternal },
  });
}

export async function updateAdminSupportTicketStatus(ticketId, { status, resolutionNote }) {
  return apiRequest(`/admin/support/tickets/${ticketId}/status`, {
    method: 'PATCH',
    body: resolutionNote ? { status, resolutionNote } : { status },
  });
}
