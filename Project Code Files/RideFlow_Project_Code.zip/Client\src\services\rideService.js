import { apiRequest } from './api';

export async function estimateRideFare({ pickupLocation, dropoffLocation, vehicleType }) {
  return apiRequest('/rides/estimate', {
    method: 'POST',
    body: { pickupLocation, dropoffLocation, vehicleType },
  });
}

export async function createRide({
  pickupLocation,
  dropoffLocation,
  vehicleType,
  preferredPaymentMethod,
}) {
  return apiRequest('/rides', {
    method: 'POST',
    body: {
      pickupLocation,
      dropoffLocation,
      vehicleType,
      preferredPaymentMethod,
    },
  });
}

export async function getMyRides({ page = 1, limit = 5, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiRequest(`/rides/my?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function cancelRideByRider(rideId, reason = 'Cancelled by rider') {
  return apiRequest(`/rides/${rideId}/cancel`, {
    method: 'PATCH',
    body: { reason },
  });
}
