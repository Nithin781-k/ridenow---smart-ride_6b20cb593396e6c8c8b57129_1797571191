import { apiRequest } from './api';

export async function applyAsDriver(payload) {
  return apiRequest('/driver/apply', {
    method: 'POST',
    body: payload,
  });
}

export async function getMyDriverProfile(signal) {
  return apiRequest('/driver/profile', {
    method: 'GET',
    signal,
  });
}

export async function updateDriverAvailability(isAvailable) {
  return apiRequest('/driver/availability', {
    method: 'PATCH',
    body: { isAvailable },
  });
}

export async function getAvailableRides({ page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiRequest(`/rides/available?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getDriverRides({ page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiRequest(`/rides/driver/my?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function acceptRideRequest(rideId) {
  return apiRequest(`/rides/${rideId}/accept`, {
    method: 'PATCH',
  });
}

export async function updateDriverRideStatus(rideId, { status, cancellationReason }) {
  return apiRequest(`/rides/${rideId}/status`, {
    method: 'PATCH',
    body: cancellationReason ? { status, cancellationReason } : { status },
  });
}

export async function getDriverMetrics(signal) {
  return apiRequest('/driver/metrics', {
    method: 'GET',
    signal,
  });
}

export async function updateDriverLocationRest({ rideId, lat, lng, heading, recordedAt }) {
  return apiRequest('/driver/location', {
    method: 'PATCH',
    body: {
      rideId,
      lat,
      lng,
      ...(heading !== undefined && heading !== null ? { heading } : {}),
      ...(recordedAt !== undefined ? { recordedAt } : {}),
    },
  });
}
