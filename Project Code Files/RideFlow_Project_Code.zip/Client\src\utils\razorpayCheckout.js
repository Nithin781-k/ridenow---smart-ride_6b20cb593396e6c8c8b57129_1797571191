const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptLoadPromise = null;

/**
 * Dynamically loads the official Razorpay Standard Checkout script once.
 */
export function loadRazorpayScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment'));
  }

  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay));
      existing.addEventListener('error', () => {
        scriptLoadPromise = null;
        reject(new Error('Failed to load Razorpay Checkout script.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve(window.Razorpay);
      } else {
        scriptLoadPromise = null;
        reject(new Error('Razorpay SDK unavailable after script load.'));
      }
    };
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Could not load Razorpay Checkout. Please check your network connection.'));
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * Opens Razorpay Standard Checkout using a server-created Order and returns handler callbacks.
 */
export async function openRazorpayCheckout({
  order,
  prefill = {},
  onVerifiedPayload,
  onFailed,
  onDismiss,
}) {
  const RazorpayCtor = await loadRazorpayScript();
  let completed = false;

  const rzp = new RazorpayCtor({
    key: order.keyId,
    amount: order.amountPaise,
    currency: order.currency || 'INR',
    name: 'RideFlow',
    description: order.description || 'RideFlow Booking Payment',
    order_id: order.orderId,
    prefill: {
      name: prefill.name || '',
      email: prefill.email || '',
      contact: prefill.contact || '',
    },
    notes: {
      bookingType: order.bookingType,
      bookingId: String(order.bookingId),
    },
    theme: {
      color: '#E54848',
    },
    handler: (response) => {
      completed = true;
      if (typeof onVerifiedPayload === 'function') {
        onVerifiedPayload({
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        });
      }
    },
    modal: {
      ondismiss: () => {
        if (!completed && typeof onDismiss === 'function') {
          onDismiss();
        }
      },
    },
  });

  rzp.on('payment.failed', (failureEvent) => {
    completed = true;
    const errObj = failureEvent?.error || {};
    if (typeof onFailed === 'function') {
      onFailed({
        razorpayOrderId: errObj?.metadata?.order_id || order.orderId,
        razorpayPaymentId: errObj?.metadata?.payment_id || undefined,
        reason: errObj.description || errObj.reason || 'Payment failed at Razorpay checkout',
      });
    }
  });

  rzp.open();
}
