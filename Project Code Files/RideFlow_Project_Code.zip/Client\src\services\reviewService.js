import { apiRequest } from './api';

export async function submitRideReview({ rideId, rating, comment = '' }) {
  return apiRequest('/reviews', {
    method: 'POST',
    body: {
      rideId,
      rating: Number(rating),
      comment,
    },
  });
}

export async function getMyReviews({ page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiRequest(`/reviews/my?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function getMyDriverReviews({ page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiRequest(`/reviews/driver/my?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}
