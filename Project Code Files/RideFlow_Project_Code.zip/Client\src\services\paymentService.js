import { apiRequest } from './api';

export async function createRazorpayOrder({ bookingType, bookingId }) {
  return apiRequest('/payments/razorpay/order', {
    method: 'POST',
    body: { bookingType, bookingId },
  });
}

export async function verifyRazorpayPayment({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  return apiRequest('/payments/razorpay/verify', {
    method: 'POST',
    body: { razorpayOrderId, razorpayPaymentId, razorpaySignature },
  });
}

export async function recordRazorpayFailure({ razorpayOrderId, razorpayPaymentId, reason }) {
  return apiRequest('/payments/razorpay/failure', {
    method: 'POST',
    body: {
      razorpayOrderId,
      ...(razorpayPaymentId ? { razorpayPaymentId } : {}),
      ...(reason ? { reason } : {}),
    },
  });
}

export async function confirmRideCashPayment(rideId) {
  return apiRequest(`/payments/rides/${rideId}/cash-confirm`, {
    method: 'PATCH',
  });
}

export async function retryPaymentRefund(paymentId) {
  return apiRequest(`/payments/${paymentId}/refund-retry`, {
    method: 'POST',
  });
}

export async function getMyPayments({ status = '', bookingType = '', page = 1, limit = 10, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) params.set('status', status);
  if (bookingType) params.set('bookingType', bookingType);

  return apiRequest(`/payments/my?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}
