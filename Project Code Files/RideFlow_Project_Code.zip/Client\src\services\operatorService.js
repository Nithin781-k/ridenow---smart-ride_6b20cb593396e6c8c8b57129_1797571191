import { apiRequest } from './api';

export async function applyAsBusOperator(payload) {
  return apiRequest('/operator/apply', {
    method: 'POST',
    body: payload,
  });
}

export async function getMyOperatorProfile(signal) {
  return apiRequest('/operator/profile', {
    method: 'GET',
    signal,
  });
}

export async function getOperatorDashboard(signal) {
  return apiRequest('/operator/dashboard', {
    method: 'GET',
    signal,
  });
}

export async function getOperatorMetrics(signal) {
  return apiRequest('/operator/metrics', {
    method: 'GET',
    signal,
  });
}

export async function previewBusSeatLayout({ busType, totalSeats, signal }) {
  const params = new URLSearchParams({
    busType,
    totalSeats: String(totalSeats),
  });
  return apiRequest(`/operator/buses/layout-preview?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getOperatorBuses({ isActive, page = 1, limit = 20, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (typeof isActive === 'boolean') {
    params.set('isActive', String(isActive));
  }
  return apiRequest(`/operator/buses?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getOperatorBusById(busId, signal) {
  return apiRequest(`/operator/buses/${busId}`, {
    method: 'GET',
    signal,
  });
}

export async function createOperatorBus(payload) {
  return apiRequest('/operator/buses', {
    method: 'POST',
    body: payload,
  });
}

export async function updateOperatorBus(busId, payload) {
  return apiRequest(`/operator/buses/${busId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function updateOperatorBusStatus(busId, isActive) {
  return apiRequest(`/operator/buses/${busId}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}

export async function getOperatorRoutes({ isActive, page = 1, limit = 20, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (typeof isActive === 'boolean') {
    params.set('isActive', String(isActive));
  }
  return apiRequest(`/operator/routes?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getOperatorRouteById(routeId, signal) {
  return apiRequest(`/operator/routes/${routeId}`, {
    method: 'GET',
    signal,
  });
}

export async function createOperatorRoute(payload) {
  return apiRequest('/operator/routes', {
    method: 'POST',
    body: payload,
  });
}

export async function updateOperatorRoute(routeId, payload) {
  return apiRequest(`/operator/routes/${routeId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function updateOperatorRouteStatus(routeId, isActive) {
  return apiRequest(`/operator/routes/${routeId}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}

export async function getOperatorSchedules({ status = '', page = 1, limit = 20, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) {
    params.set('status', status);
  }
  return apiRequest(`/operator/schedules?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getOperatorScheduleById(scheduleId, signal) {
  return apiRequest(`/operator/schedules/${scheduleId}`, {
    method: 'GET',
    signal,
  });
}

export async function createOperatorSchedule(payload) {
  return apiRequest('/operator/schedules', {
    method: 'POST',
    body: payload,
  });
}

export async function updateOperatorSchedule(scheduleId, payload) {
  return apiRequest(`/operator/schedules/${scheduleId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function updateOperatorScheduleStatus(scheduleId, status) {
  return apiRequest(`/operator/schedules/${scheduleId}/status`, {
    method: 'PATCH',
    body: { status },
  });
}
