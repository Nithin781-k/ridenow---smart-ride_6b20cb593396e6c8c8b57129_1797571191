import { apiRequest } from './api';

export async function searchBusSchedules({ origin, destination, date, signal }) {
  const tzOffsetMinutes = new Date().getTimezoneOffset();
  const params = new URLSearchParams({
    origin: origin.trim(),
    destination: destination.trim(),
    date,
    tzOffsetMinutes: String(tzOffsetMinutes),
  });
  return apiRequest(`/schedules/search?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getPublicScheduleDetails(scheduleId, signal) {
  return apiRequest(`/schedules/${scheduleId}`, {
    method: 'GET',
    signal,
  });
}

export async function holdBusSeats(payload) {
  return apiRequest('/bus-bookings', {
    method: 'POST',
    body: payload,
  });
}

export async function confirmBusBooking(bookingId) {
  return apiRequest(`/bus-bookings/${bookingId}/confirm`, {
    method: 'POST',
  });
}

export async function getMyBusBookings({ status = '', page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) {
    params.set('status', status);
  }
  return apiRequest(`/bus-bookings/my?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getMyBusBookingById(bookingId, signal) {
  return apiRequest(`/bus-bookings/${bookingId}`, {
    method: 'GET',
    signal,
  });
}

export async function cancelBusBooking(bookingId) {
  return apiRequest(`/bus-bookings/${bookingId}/cancel`, {
    method: 'PATCH',
  });
}
