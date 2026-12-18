const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const QrPaymentSession = require('../models/QrPaymentSession');
const Ride = require('../models/Ride');
const BusBooking = require('../models/BusBooking');
const Schedule = require('../models/Schedule');
const BusOperator = require('../models/BusOperator');
const WebhookEvent = require('../models/WebhookEvent');
const AppError = require('../utils/AppError');
const {
  BUS_BOOKING_STATUS,
  BUS_HOLD_MIN_PAYMENT_BUFFER_MS,
  CURRENCY,
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_GATEWAYS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  QR_DEMO_SESSION_STATUS,
  QR_DEMO_SESSION_TTL_MS,
  REFUND_STATUS,
  RIDE_STATUS,
  SCHEDULE_STATUS,
  SEAT_RESERVATION_STATUS,
} = require('../config/constants');
const { getAllowedOrigins, normalizeOrigin } = require('../config/cors');
const {
  getRazorpayClient,
  getRazorpayKeyId,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} = require('../config/razorpay');
const { emitNotificationSafe } = require('./notificationService');
const { emitRideStatusUpdate } = require('./socketService');

function toPaise(amountInr) {
  return Math.round(Number(amountInr) * 100);
}

function formatSafePayment(payment) {
  if (!payment) return null;

  const rideObj =
    payment.rideId && typeof payment.rideId === 'object' && payment.rideId.status
      ? {
          id: payment.rideId._id,
          status: payment.rideId.status,
          vehicleType: payment.rideId.vehicleType,
          estimatedFare: payment.rideId.estimatedFare,
          finalFare: payment.rideId.finalFare,
        }
      : null;

  const busBookingObj =
    payment.busBookingId && typeof payment.busBookingId === 'object' && payment.busBookingId.bookingCode
      ? {
          id: payment.busBookingId._id,
          bookingCode: payment.busBookingId.bookingCode,
          status: payment.busBookingId.status,
          totalAmount: payment.busBookingId.totalAmount,
          seatNumbers: payment.busBookingId.seatNumbers || [],
        }
      : null;

  return {
    id: payment._id,
    bookingType: payment.bookingType,
    rideId: rideObj ? rideObj.id : payment.rideId || null,
    busBookingId: busBookingObj ? busBookingObj.id : payment.busBookingId || null,
    amount: payment.amount,
    amountPaise: payment.amountPaise ?? toPaise(payment.amount),
    currency: payment.currency || CURRENCY,
    method: payment.method,
    gateway: payment.gateway || PAYMENT_GATEWAYS.NONE,
    gatewayVerified: Boolean(payment.gatewayVerified),
    isDemo:
      payment.status === PAYMENT_STATUS.SIMULATED_PAID ||
      payment.method === PAYMENT_METHODS.QR_DEMO ||
      Boolean(payment.metadata?.isDemo),
    status: payment.status,
    refundStatus: payment.refundStatus || REFUND_STATUS.NONE,
    razorpayOrderId: payment.razorpayOrderId || null,
    razorpayPaymentId: payment.razorpayPaymentId || null,
    razorpayRefundId: payment.razorpayRefundId || null,
    transactionRef: payment.transactionRef || null,
    failureReason: payment.failureReason || null,
    paidAt: payment.paidAt || null,
    refundedAt: payment.refundedAt || null,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
    ride: rideObj,
    busBooking: busBookingObj,
  };
}

/**
 * Resolves latest Payment summary per rideId or busBookingId for list views.
 */
async function getLatestPaymentMapForTargets(bookingType, targetIds = []) {
  const result = new Map();
  if (!Array.isArray(targetIds) || targetIds.length === 0) return result;
  if (mongoose.connection.readyState !== 1 && Payment.find === mongoose.Model.find) {
    return result;
  }

  const refField =
    bookingType === PAYMENT_BOOKING_TYPES.RIDE ? 'rideId' : 'busBookingId';

  const payments = await Payment.find({
    bookingType,
    [refField]: { $in: targetIds },
  }).sort({ createdAt: -1 });

  // Prioritize settled states (`paid` / `simulated_paid` > `refunded` > `pending` > `failed`)
  const priority = {
    [PAYMENT_STATUS.PAID]: 4,
    [PAYMENT_STATUS.SIMULATED_PAID]: 4,
    [PAYMENT_STATUS.REFUNDED]: 3,
    [PAYMENT_STATUS.PENDING]: 2,
    [PAYMENT_STATUS.FAILED]: 1,
  };

  for (const pay of payments) {
    const key = String(pay[refField]);
    const existing = result.get(key);
    if (!existing || (priority[pay.status] || 0) > (priority[existing.status] || 0)) {
      result.set(key, formatSafePayment(pay));
    }
  }

  return result;
}

async function expireStaleHoldDirectly(booking, now) {
  await Promise.all([
    BusBooking.updateOne(
      { _id: booking._id, status: BUS_BOOKING_STATUS.PENDING_PAYMENT },
      { $set: { status: BUS_BOOKING_STATUS.EXPIRED } }
    ),
    Schedule.updateOne(
      { _id: booking.scheduleId },
      { $pull: { reservedSeats: { bookingId: booking._id, status: SEAT_RESERVATION_STATUS.HELD } } }
    ),
  ]);
}

/**
 * Initiates an actual Razorpay refund for a verified Razorpay payment.
 * Never marks status='refunded' unless the Razorpay API confirms processed status.
 */
async function initiateRefundForPayment(paymentId, reason = 'Booking cancelled') {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new AppError('Invalid payment ID', 400);
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) {
    throw new AppError('Payment record not found', 404);
  }

  if (payment.status === PAYMENT_STATUS.REFUNDED && payment.razorpayRefundId) {
    return { payment: formatSafePayment(payment), alreadyRefunded: true };
  }

  if (
    payment.method !== PAYMENT_METHODS.RAZORPAY ||
    !payment.gatewayVerified ||
    !payment.razorpayPaymentId ||
    payment.status !== PAYMENT_STATUS.PAID
  ) {
    throw new AppError('Payment is not eligible for a Razorpay refund', 409);
  }

  const amountPaise = payment.amountPaise || toPaise(payment.amount);
  let refundResponse;

  try {
    const client = getRazorpayClient();
    refundResponse = await client.payments.refund(payment.razorpayPaymentId, {
      amount: amountPaise,
      notes: {
        reason: String(reason || 'Cancelled').slice(0, 200),
        paymentId: String(payment._id),
      },
    });
  } catch (err) {
    const errMsg =
      err?.error?.description || err?.message || 'Razorpay refund API call failed';
    payment.refundStatus = REFUND_STATUS.FAILED;
    payment.failureReason = `Refund attempt failed: ${String(errMsg).slice(0, 220)}`;
    await payment.save();
    throw new AppError(`Refund request failed: ${errMsg}`, 502);
  }

  payment.razorpayRefundId = refundResponse.id;

  if (refundResponse.status === 'processed') {
    payment.status = PAYMENT_STATUS.REFUNDED;
    payment.refundStatus = REFUND_STATUS.PROCESSED;
    payment.refundedAt = new Date();
  } else if (refundResponse.status === 'failed') {
    payment.refundStatus = REFUND_STATUS.FAILED;
  } else {
    payment.refundStatus = REFUND_STATUS.PENDING;
  }

  await payment.save();

  if (payment.status === PAYMENT_STATUS.REFUNDED) {
    await emitNotificationSafe({
      recipientId: payment.payerId,
      type: NOTIFICATION_TYPES.PAYMENT_REFUNDED,
      title: 'Payment Refunded',
      message: `Refund ${payment.razorpayRefundId} for ${CURRENCY} ${payment.amount} has been processed.`,
      entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
      entityId: payment._id,
      actionPath: payment.bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING ? '/buses' : '/rider',
      eventKey: `payment:${String(payment._id)}:refunded:${payment.razorpayRefundId}`,
    });
  }

  return { payment: formatSafePayment(payment), refund: refundResponse };
}

/**
 * Cancelling/late-hold settlement helper: runs atomic transaction across Payment, BusBooking, and Schedule.
 */
async function settleVerifiedRazorpayPayment({
  paymentId,
  razorpayPaymentId,
  verifiedVia,
  methodDetail = null,
  webhookEventId = null,
}) {
  const session = await mongoose.startSession();
  let settledPayment = null;
  let updatedBooking = null;
  let operatorIdToNotify = null;
  let alreadyProcessed = false;
  let lateHoldExpired = false;
  let duplicateBookingPayment = false;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const payment = await Payment.findById(paymentId).session(session);
      if (!payment) {
        throw new AppError('Payment record not found', 404);
      }

      if (payment.status === PAYMENT_STATUS.PAID || payment.status === PAYMENT_STATUS.REFUNDED) {
        if (payment.razorpayPaymentId === razorpayPaymentId) {
          settledPayment = payment;
          alreadyProcessed = true;
          if (verifiedVia === 'webhook' && !payment.webhookVerifiedAt) {
            payment.webhookVerifiedAt = now;
            if (webhookEventId) {
              payment.metadata = {
                ...(payment.metadata || {}),
                webhookEventId,
              };
            }
            await payment.save({ session });
          }
          if (payment.busBookingId) {
            updatedBooking = await BusBooking.findById(payment.busBookingId).session(session);
          }
          return;
        }
        throw new AppError('This payment order is already settled with another payment ID', 409);
      }

      // Guard against an existing paid record on the same target before partial index rejects
      const refFilter =
        payment.bookingType === PAYMENT_BOOKING_TYPES.RIDE
          ? { bookingType: PAYMENT_BOOKING_TYPES.RIDE, rideId: payment.rideId }
          : { bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING, busBookingId: payment.busBookingId };

      const priorPaid = await Payment.findOne({
        ...refFilter,
        status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID] },
        _id: { $ne: payment._id },
      }).session(session);

      if (priorPaid) {
        duplicateBookingPayment = true;
        payment.razorpayPaymentId = razorpayPaymentId;
        payment.failureReason = 'Duplicate payment captured for an already paid booking';
        payment.refundStatus = REFUND_STATUS.PENDING;
        await payment.save({ session });
        settledPayment = payment;
        return;
      }

      payment.status = PAYMENT_STATUS.PAID;
      payment.gateway = PAYMENT_GATEWAYS.RAZORPAY;
      payment.gatewayVerified = true;
      payment.razorpayPaymentId = razorpayPaymentId;
      payment.transactionRef = razorpayPaymentId;
      payment.paidAt = payment.paidAt || now;
      payment.failureReason = null;
      if (verifiedVia === 'checkout_signature') {
        payment.razorpaySignatureVerifiedAt = now;
      } else if (verifiedVia === 'webhook') {
        payment.webhookVerifiedAt = now;
      }
      payment.metadata = {
        verifiedVia: payment.metadata?.verifiedVia || verifiedVia,
        paymentMethodDetail: methodDetail || payment.metadata?.paymentMethodDetail || null,
        webhookEventId: webhookEventId || payment.metadata?.webhookEventId || null,
      };

      if (payment.bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING) {
        const booking = await BusBooking.findById(payment.busBookingId).session(session);
        if (!booking) {
          throw new AppError('Associated bus booking not found', 404);
        }

        const holdValid =
          booking.status === BUS_BOOKING_STATUS.PENDING_PAYMENT &&
          booking.holdExpiresAt &&
          booking.holdExpiresAt > now;

        const bookedSchedule = holdValid
          ? await Schedule.findOneAndUpdate(
              {
                _id: booking.scheduleId,
                status: SCHEDULE_STATUS.SCHEDULED,
                departureTime: { $gt: now },
                reservedSeats: {
                  $elemMatch: {
                    bookingId: booking._id,
                    status: SEAT_RESERVATION_STATUS.HELD,
                    expiresAt: { $gt: now },
                  },
                },
              },
              {
                $set: {
                  'reservedSeats.$[elem].status': SEAT_RESERVATION_STATUS.BOOKED,
                  'reservedSeats.$[elem].expiresAt': null,
                },
              },
              {
                arrayFilters: [{ 'elem.bookingId': booking._id }],
                returnDocument: 'after',
                session,
              }
            )
          : null;

        if (bookedSchedule) {
          booking.status = BUS_BOOKING_STATUS.CONFIRMED;
          booking.confirmedAt = now;
          booking.holdExpiresAt = null;
          booking.paymentMethod = PAYMENT_METHODS.RAZORPAY;
          booking.paymentId = payment._id;
          await booking.save({ session });
          operatorIdToNotify = booking.operatorId;
          updatedBooking = booking;
        } else {
          // Hold expired or booking was cancelled before payment completed: do NOT confirm released seats
          lateHoldExpired = true;
          if (booking.status === BUS_BOOKING_STATUS.PENDING_PAYMENT) {
            booking.status = BUS_BOOKING_STATUS.EXPIRED;
            booking.holdExpiresAt = null;
            await booking.save({ session });
            await Schedule.updateOne(
              { _id: booking.scheduleId },
              { $pull: { reservedSeats: { bookingId: booking._id, status: SEAT_RESERVATION_STATUS.HELD } } },
              { session }
            );
          }
          payment.refundStatus = REFUND_STATUS.PENDING;
          payment.failureReason =
            'Seat hold expired or booking became unavailable before payment settled; automatic refund initiated';
          updatedBooking = booking;
        }
      } else if (payment.bookingType === PAYMENT_BOOKING_TYPES.RIDE) {
        const ride = await Ride.findById(payment.rideId).session(session);
        if (!ride) {
          throw new AppError('Associated ride not found', 404);
        }
        // Keep completed Ride status intact; payment status is tracked separately on Payment
      }

      await payment.save({ session });
      settledPayment = payment;
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await Payment.findById(paymentId);
      if (existing && existing.razorpayPaymentId === razorpayPaymentId) {
        return {
          payment: formatSafePayment(existing),
          alreadyProcessed: true,
          lateHoldExpired: false,
        };
      }
      throw new AppError('Payment conflict: this booking already has a completed payment', 409);
    }
    throw err;
  } finally {
    await session.endSession();
  }

  if (duplicateBookingPayment && settledPayment) {
    // Refund extra captured payment automatically via Razorpay API
    try {
      const client = getRazorpayClient();
      const extraRefund = await client.payments.refund(razorpayPaymentId, {
        amount: settledPayment.amountPaise || toPaise(settledPayment.amount),
        notes: { reason: 'Duplicate payment detected for already-paid booking' },
      });
      if (extraRefund?.status === 'processed') {
        settledPayment.status = PAYMENT_STATUS.REFUNDED;
        settledPayment.refundStatus = REFUND_STATUS.PROCESSED;
        settledPayment.razorpayRefundId = extraRefund.id;
        settledPayment.refundedAt = new Date();
      } else {
        settledPayment.refundStatus = REFUND_STATUS.PENDING;
        settledPayment.razorpayRefundId = extraRefund?.id || undefined;
      }
      await settledPayment.save();
    } catch {
      settledPayment.refundStatus = REFUND_STATUS.FAILED;
      await settledPayment.save();
    }
    throw new AppError(
      'This booking was already paid. Duplicate charge reconciliation has been initiated.',
      409
    );
  }

  if (lateHoldExpired && settledPayment) {
    let refundAttempt = null;
    try {
      refundAttempt = await initiateRefundForPayment(
        settledPayment._id,
        'Seat hold expired before payment completion'
      );
    } catch {
      // Reload latest status (`refundStatus: 'failed'`) without discarding committed Payment
      const refreshed = await Payment.findById(settledPayment._id);
      refundAttempt = { payment: formatSafePayment(refreshed) };
    }

    await emitNotificationSafe({
      recipientId: settledPayment.payerId,
      type: NOTIFICATION_TYPES.BUS_BOOKING_EXPIRED,
      title: 'Hold Expired — Refund Initiated',
      message: `Your payment was captured after the 5-minute seat hold expired for booking ${updatedBooking?.bookingCode || ''}. A refund has been initiated.`,
      entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
      entityId: settledPayment._id,
      actionPath: '/buses',
      eventKey: `payment:${String(settledPayment._id)}:late_hold_refund`,
    });

    return {
      payment: refundAttempt?.payment || formatSafePayment(settledPayment),
      booking: updatedBooking,
      alreadyProcessed: false,
      lateHoldExpired: true,
    };
  }

  if (!alreadyProcessed && settledPayment) {
    if (settledPayment.bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING && updatedBooking) {
      await emitNotificationSafe({
        recipientId: settledPayment.payerId,
        type: NOTIFICATION_TYPES.BUS_BOOKING_CONFIRMED,
        title: 'Bus Payment & Ticket Confirmed',
        message: `Payment ${razorpayPaymentId} verified. Booking ${updatedBooking.bookingCode} (${updatedBooking.seatNumbers.join(', ')}) is confirmed.`,
        entityType: NOTIFICATION_ENTITY_TYPES.BUS_BOOKING,
        entityId: updatedBooking._id,
        actionPath: '/buses',
        eventKey: `booking:${String(updatedBooking._id)}:confirmed:rider`,
      });

      if (
        operatorIdToNotify &&
        (mongoose.connection.readyState === 1 || BusOperator.findById !== mongoose.Model.findById)
      ) {
        const opDoc = await BusOperator.findById(operatorIdToNotify).select('userId');
        if (opDoc?.userId) {
          await emitNotificationSafe({
            recipientId: opDoc.userId,
            type: NOTIFICATION_TYPES.BUS_BOOKING_CONFIRMED,
            title: 'New Confirmed Bus Reservation',
            message: `Booking ${updatedBooking.bookingCode} confirmed for ${updatedBooking.seatNumbers.length} seat(s).`,
            entityType: NOTIFICATION_ENTITY_TYPES.BUS_BOOKING,
            entityId: updatedBooking._id,
            actionPath: '/operator',
            eventKey: `booking:${String(updatedBooking._id)}:confirmed:operator`,
          });
        }
      }
    } else if (settledPayment.bookingType === PAYMENT_BOOKING_TYPES.RIDE) {
      await emitNotificationSafe({
        recipientId: settledPayment.payerId,
        type: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
        title: 'Ride Payment Confirmed',
        message: `Razorpay payment ${razorpayPaymentId} (${CURRENCY} ${settledPayment.amount}) verified for your completed ride.`,
        entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
        entityId: settledPayment._id,
        actionPath: '/rider',
        eventKey: `payment:${String(settledPayment._id)}:captured`,
      });
    }
  }

  return {
    payment: formatSafePayment(settledPayment),
    booking: updatedBooking,
    alreadyProcessed,
    lateHoldExpired: false,
  };
}

/**
 * Creates or safely reuses a server-calculated Razorpay Order for an eligible owned Ride or BusBooking.
 */
async function createRazorpayOrder(riderId, { bookingType, bookingId }) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking ID', 400);
  }

  const now = new Date();
  let amountInr = 0;
  let receipt = '';
  let targetFilter = {};
  let description = '';

  if (bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING) {
    const booking = await BusBooking.findById(bookingId);
    if (!booking) {
      throw new AppError('Bus booking not found', 404);
    }
    if (String(booking.riderId) !== String(riderId)) {
      throw new AppError('You do not have permission to pay for this booking', 403);
    }
    if (booking.status === BUS_BOOKING_STATUS.CONFIRMED || booking.status === BUS_BOOKING_STATUS.COMPLETED) {
      throw new AppError('This bus booking is already confirmed', 409);
    }
    if (booking.status === BUS_BOOKING_STATUS.EXPIRED) {
      throw new AppError('Your seat hold has expired. Please select seats again.', 410);
    }
    if (booking.status !== BUS_BOOKING_STATUS.PENDING_PAYMENT) {
      throw new AppError(`Cannot pay for a bus booking with status "${booking.status}"`, 409);
    }
    if (!booking.holdExpiresAt || booking.holdExpiresAt <= now) {
      await expireStaleHoldDirectly(booking, now);
      throw new AppError('Your 5-minute seat hold has expired. Please select seats again.', 410);
    }
    if (booking.holdExpiresAt.getTime() - now.getTime() < BUS_HOLD_MIN_PAYMENT_BUFFER_MS) {
      throw new AppError(
        'Fewer than 30 seconds remain on your seat hold. Please cancel and re-select seats before starting payment.',
        409
      );
    }

    const schedule = await Schedule.findById(booking.scheduleId).select('status departureTime');
    if (!schedule || schedule.status !== SCHEDULE_STATUS.SCHEDULED || schedule.departureTime <= now) {
      throw new AppError('Schedule is no longer open for booking payment', 409);
    }

    amountInr = Number(booking.totalAmount.toFixed(2));
    receipt = booking.bookingCode;
    targetFilter = { bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING, busBookingId: booking._id };
    description = `Bus Ticket ${booking.bookingCode} (${booking.seatNumbers.join(', ')})`;
  } else {
    const ride = await Ride.findById(bookingId);
    if (!ride) {
      throw new AppError('Ride not found', 404);
    }
    if (String(ride.riderId) !== String(riderId)) {
      throw new AppError('You do not have permission to pay for this ride', 403);
    }
    if (ride.status !== RIDE_STATUS.COMPLETED) {
      throw new AppError('Razorpay payment for local rides is available only after ride completion', 409);
    }

    const authoritativeFare =
      ride.finalFare !== null && ride.finalFare !== undefined && ride.finalFare > 0
        ? ride.finalFare
        : ride.estimatedFare;
    amountInr = Number(Number(authoritativeFare).toFixed(2));
    receipt = `RFR-${String(ride._id).slice(-10).toUpperCase()}`;
    targetFilter = { bookingType: PAYMENT_BOOKING_TYPES.RIDE, rideId: ride._id };
    description = `RideFlow ${ride.vehicleType.toUpperCase()} Ride`;
  }

  if (!Number.isFinite(amountInr) || amountInr <= 0) {
    throw new AppError('Booking amount must be greater than zero', 400);
  }
  const amountPaise = toPaise(amountInr);

  // Block duplicate settled payments (including simulated QR demo settlements)
  const settled = await Payment.findOne({
    ...targetFilter,
    status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID, PAYMENT_STATUS.REFUNDED] },
  });
  if (settled) {
    throw new AppError(
      settled.status === PAYMENT_STATUS.REFUNDED
        ? 'This booking payment has already been refunded'
        : settled.status === PAYMENT_STATUS.SIMULATED_PAID
          ? 'A simulated QR demo payment has already been completed for this ride'
          : 'Payment has already been completed for this booking',
      409
    );
  }

  // Reuse an active pending Razorpay order for this exact booking + amount to avoid orphan orders
  const reusablePending = await Payment.findOne({
    ...targetFilter,
    payerId: riderId,
    method: PAYMENT_METHODS.RAZORPAY,
    status: PAYMENT_STATUS.PENDING,
    amountPaise,
    razorpayOrderId: { $exists: true, $ne: null },
  }).sort({ createdAt: -1 });

  if (reusablePending) {
    return {
      order: {
        paymentId: reusablePending._id,
        orderId: reusablePending.razorpayOrderId,
        amount: reusablePending.amount,
        amountPaise: reusablePending.amountPaise,
        currency: reusablePending.currency || CURRENCY,
        keyId: getRazorpayKeyId(),
        bookingType,
        bookingId,
        receipt,
        description,
      },
      payment: formatSafePayment(reusablePending),
    };
  }

  const client = getRazorpayClient();
  const rzpOrder = await client.orders.create({
    amount: amountPaise,
    currency: CURRENCY,
    receipt,
    notes: {
      bookingType,
      bookingId: String(bookingId),
      payerId: String(riderId),
    },
  });

  const payment = await Payment.create({
    payerId: riderId,
    bookingType,
    rideId: bookingType === PAYMENT_BOOKING_TYPES.RIDE ? bookingId : null,
    busBookingId: bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING ? bookingId : null,
    amount: amountInr,
    amountPaise,
    currency: CURRENCY,
    method: PAYMENT_METHODS.RAZORPAY,
    gateway: PAYMENT_GATEWAYS.RAZORPAY,
    gatewayVerified: false,
    status: PAYMENT_STATUS.PENDING,
    razorpayOrderId: rzpOrder.id,
  });

  return {
    order: {
      paymentId: payment._id,
      orderId: rzpOrder.id,
      amount: amountInr,
      amountPaise,
      currency: CURRENCY,
      keyId: getRazorpayKeyId(),
      bookingType,
      bookingId,
      receipt,
      description,
    },
    payment: formatSafePayment(payment),
  };
}

/**
 * Verifies Razorpay Standard Checkout signature server-side, cross-checks order/amount/currency, and settles atomically.
 */
async function verifyRazorpayPayment(
  riderId,
  { razorpayOrderId, razorpayPaymentId, razorpaySignature }
) {
  const sigValid = verifyCheckoutSignature({
    orderId: razorpayOrderId,
    paymentId: razorpayPaymentId,
    signature: razorpaySignature,
  });

  if (!sigValid) {
    throw new AppError('Invalid Razorpay payment signature', 400);
  }

  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) {
    throw new AppError('Razorpay order record not found', 404);
  }

  if (String(payment.payerId) !== String(riderId)) {
    throw new AppError('You do not have permission to verify this payment', 403);
  }

  if (payment.status === PAYMENT_STATUS.PAID && payment.razorpayPaymentId === razorpayPaymentId) {
    return {
      payment: formatSafePayment(payment),
      alreadyProcessed: true,
      lateHoldExpired: false,
    };
  }

  const client = getRazorpayClient();
  let rzpPayment;
  try {
    rzpPayment = await client.payments.fetch(razorpayPaymentId);
  } catch (err) {
    throw new AppError(
      `Unable to verify payment with Razorpay: ${err?.error?.description || err?.message || 'Gateway error'}`,
      502
    );
  }

  if (!rzpPayment || rzpPayment.order_id !== razorpayOrderId) {
    throw new AppError('Razorpay payment does not match the expected order ID', 400);
  }
  if (String(rzpPayment.currency || '').toUpperCase() !== CURRENCY) {
    throw new AppError('Razorpay payment currency mismatch', 400);
  }
  const expectedPaise = payment.amountPaise || toPaise(payment.amount);
  if (Number(rzpPayment.amount) !== expectedPaise) {
    throw new AppError('Razorpay payment amount does not match booking total', 400);
  }

  if (rzpPayment.status === 'authorized') {
    rzpPayment = await client.payments.capture(razorpayPaymentId, expectedPaise, CURRENCY);
  }

  if (rzpPayment.status !== 'captured') {
    if (payment.status === PAYMENT_STATUS.PENDING) {
      payment.status = PAYMENT_STATUS.FAILED;
      payment.failureReason = `Razorpay payment status is "${rzpPayment.status}"`;
      await payment.save();
    }
    throw new AppError(`Payment is not captured (status: ${rzpPayment.status})`, 409);
  }

  return settleVerifiedRazorpayPayment({
    paymentId: payment._id,
    razorpayPaymentId,
    verifiedVia: 'checkout_signature',
    methodDetail: rzpPayment.method || null,
  });
}

/**
 * Records non-authoritative checkout dismissal or gateway failure only while Payment is still pending.
 */
async function recordRazorpayFailure(
  riderId,
  { razorpayOrderId, razorpayPaymentId, reason = 'Payment failed or cancelled at checkout' }
) {
  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) {
    throw new AppError('Payment order not found', 404);
  }
  if (String(payment.payerId) !== String(riderId)) {
    throw new AppError('You do not have permission to update this payment', 403);
  }

  if ([PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED].includes(payment.status)) {
    return { payment: formatSafePayment(payment) };
  }

  payment.status = PAYMENT_STATUS.FAILED;
  if (razorpayPaymentId && !payment.razorpayPaymentId) {
    payment.razorpayPaymentId = razorpayPaymentId;
  }
  payment.failureReason = String(reason || 'Payment failed or cancelled at checkout').slice(0, 300);
  await payment.save();

  return { payment: formatSafePayment(payment) };
}

/**
 * Handles signed raw Razorpay webhook events idempotently (`payment.captured`, `payment.failed`, `refund.processed`, etc.).
 */
async function handleRazorpayWebhook({ rawBody, signature, eventIdHeader }) {
  if (!verifyWebhookSignature(rawBody, signature)) {
    throw new AppError('Invalid Razorpay webhook signature', 401);
  }

  let payload;
  try {
    const rawStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
    payload = JSON.parse(rawStr);
  } catch {
    throw new AppError('Malformed webhook JSON payload', 400);
  }

  const eventType = payload?.event || 'unknown';
  const paymentEntity = payload?.payload?.payment?.entity || null;
  const refundEntity = payload?.payload?.refund?.entity || null;
  const orderEntity = payload?.payload?.order?.entity || null;

  const eventId =
    (eventIdHeader && String(eventIdHeader).trim()) ||
    `sha256:${crypto.createHash('sha256').update(rawBody).digest('hex')}`;

  try {
    await WebhookEvent.create({
      provider: 'razorpay',
      eventId,
      eventType,
      orderId: paymentEntity?.order_id || orderEntity?.id || null,
      paymentId: paymentEntity?.id || refundEntity?.payment_id || null,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return { received: true, duplicate: true, eventType };
    }
    throw err;
  }

  try {
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const targetOrderId = paymentEntity?.order_id || orderEntity?.id;
      const targetPaymentId = paymentEntity?.id;
      if (!targetOrderId || !targetPaymentId) {
        return { received: true, ignored: true, reason: 'Missing order_id or payment id' };
      }

      const payment = await Payment.findOne({ razorpayOrderId: targetOrderId });
      if (!payment) {
        return { received: true, ignored: true, reason: 'Order not found in RideFlow' };
      }

      const expectedPaise = payment.amountPaise || toPaise(payment.amount);
      if (
        String(paymentEntity?.currency || CURRENCY).toUpperCase() !== CURRENCY ||
        Number(paymentEntity?.amount ?? expectedPaise) !== expectedPaise
      ) {
        payment.failureReason = 'Webhook amount/currency mismatch with RideFlow order';
        await payment.save();
        return { received: true, rejected: true, reason: 'Amount or currency mismatch' };
      }

      const settled = await settleVerifiedRazorpayPayment({
        paymentId: payment._id,
        razorpayPaymentId: targetPaymentId,
        verifiedVia: 'webhook',
        methodDetail: paymentEntity?.method || null,
        webhookEventId: eventId,
      });

      return { received: true, eventType, ...settled };
    }

    if (eventType === 'payment.failed') {
      const targetOrderId = paymentEntity?.order_id;
      if (!targetOrderId) return { received: true, ignored: true };

      const payment = await Payment.findOne({ razorpayOrderId: targetOrderId });
      if (!payment || [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED].includes(payment.status)) {
        return { received: true, ignored: true };
      }

      payment.status = PAYMENT_STATUS.FAILED;
      if (paymentEntity?.id && !payment.razorpayPaymentId) {
        payment.razorpayPaymentId = paymentEntity.id;
      }
      payment.failureReason =
        paymentEntity?.error_description ||
        paymentEntity?.error_reason ||
        'Payment failed at Razorpay gateway';
      await payment.save();

      await emitNotificationSafe({
        recipientId: payment.payerId,
        type: NOTIFICATION_TYPES.PAYMENT_FAILED,
        title: 'Payment Failed',
        message: `Your Razorpay payment attempt failed: ${payment.failureReason}.`,
        entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
        entityId: payment._id,
        actionPath: payment.bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING ? '/buses' : '/rider',
        eventKey: `payment:${String(payment._id)}:failed:${paymentEntity?.id || eventId}`,
      });

      return { received: true, eventType, payment: formatSafePayment(payment) };
    }

    if (eventType === 'refund.processed' || eventType === 'refund.created') {
      const rzpPayId = refundEntity?.payment_id;
      const rzpRefundId = refundEntity?.id;
      if (!rzpPayId || !rzpRefundId) return { received: true, ignored: true };

      const payment = await Payment.findOne({ razorpayPaymentId: rzpPayId });
      if (!payment) return { received: true, ignored: true };

      payment.razorpayRefundId = rzpRefundId;
      if (eventType === 'refund.processed' || refundEntity.status === 'processed') {
        payment.status = PAYMENT_STATUS.REFUNDED;
        payment.refundStatus = REFUND_STATUS.PROCESSED;
        payment.refundedAt = payment.refundedAt || new Date();
      } else {
        payment.refundStatus = REFUND_STATUS.PENDING;
      }
      await payment.save();

      if (payment.status === PAYMENT_STATUS.REFUNDED) {
        await emitNotificationSafe({
          recipientId: payment.payerId,
          type: NOTIFICATION_TYPES.PAYMENT_REFUNDED,
          title: 'Refund Processed',
          message: `Your refund (${rzpRefundId}) for ${CURRENCY} ${payment.amount} has been processed.`,
          entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
          entityId: payment._id,
          actionPath: payment.bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING ? '/buses' : '/rider',
          eventKey: `payment:${String(payment._id)}:refunded:${rzpRefundId}`,
        });
      }

      return { received: true, eventType, payment: formatSafePayment(payment) };
    }

    if (eventType === 'refund.failed') {
      const rzpPayId = refundEntity?.payment_id;
      if (!rzpPayId) return { received: true, ignored: true };

      const payment = await Payment.findOne({ razorpayPaymentId: rzpPayId });
      if (!payment || payment.status === PAYMENT_STATUS.REFUNDED) {
        return { received: true, ignored: true };
      }

      payment.refundStatus = REFUND_STATUS.FAILED;
      payment.failureReason = 'Razorpay refund processing failed';
      await payment.save();
      return { received: true, eventType, payment: formatSafePayment(payment) };
    }

    return { received: true, ignored: true, eventType };
  } catch (processingError) {
    // Allow Razorpay retries only when internal processing suffered a server/transient error
    if (!processingError?.statusCode || processingError.statusCode >= 500) {
      await WebhookEvent.deleteOne({ provider: 'razorpay', eventId }).catch(() => null);
      throw processingError;
    }
    return {
      received: true,
      reconciled: true,
      eventType,
      note: processingError.message,
    };
  }
}

/**
 * Preserves the driver cash confirmation workflow for completed cash-preferred local rides.
 */
async function confirmRideCashPayment(driverUserId, rideId) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const ride = await Ride.findById(rideId);
  if (!ride) {
    throw new AppError('Ride not found', 404);
  }
  if (!ride.driverId || String(ride.driverId) !== String(driverUserId)) {
    throw new AppError('Only the assigned driver can confirm cash collection for this ride', 403);
  }
  if (ride.status !== RIDE_STATUS.COMPLETED) {
    throw new AppError('Cash collection can only be confirmed after ride completion', 409);
  }
  if (ride.preferredPaymentMethod !== PAYMENT_METHODS.CASH) {
    throw new AppError('This ride is not marked for cash payment', 409);
  }

  const existingPaid = await Payment.findOne({
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    rideId: ride._id,
    status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID] },
  });
  if (existingPaid) {
    if (existingPaid.status === PAYMENT_STATUS.SIMULATED_PAID) {
      throw new AppError('This ride already has a simulated QR demo payment recorded', 409);
    }
    if (existingPaid.method === PAYMENT_METHODS.CASH) {
      return { payment: formatSafePayment(existingPaid), alreadyRecorded: true };
    }
    throw new AppError('This ride has already been paid online via Razorpay', 409);
  }

  const fare =
    ride.finalFare !== null && ride.finalFare !== undefined && ride.finalFare > 0
      ? ride.finalFare
      : ride.estimatedFare;
  const amountInr = Number(Number(fare).toFixed(2));
  const now = new Date();
  const cashRef = `CASH-${String(ride._id).slice(-8).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  let created;
  try {
    created = await Payment.create({
      payerId: ride.riderId,
      bookingType: PAYMENT_BOOKING_TYPES.RIDE,
      rideId: ride._id,
      amount: amountInr,
      amountPaise: toPaise(amountInr),
      currency: CURRENCY,
      method: PAYMENT_METHODS.CASH,
      gateway: PAYMENT_GATEWAYS.NONE,
      gatewayVerified: false,
      status: PAYMENT_STATUS.PAID,
      transactionRef: cashRef,
      paidAt: now,
      metadata: { verifiedVia: 'driver_cash_confirm' },
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const winner = await Payment.findOne({
        bookingType: PAYMENT_BOOKING_TYPES.RIDE,
        rideId: ride._id,
        status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID] },
      });
      if (winner?.method === PAYMENT_METHODS.CASH) {
        return { payment: formatSafePayment(winner), alreadyRecorded: true };
      }
      throw new AppError('A completed payment already exists for this ride', 409);
    }
    throw err;
  }

  return { payment: formatSafePayment(created), alreadyRecorded: false };
}

/**
 * Initiates refund for a confirmed/paid bus booking when cancelled (used by busBookingService).
 */
async function refundBusBookingPaymentIfPaid(busBookingId, reason) {
  const paidRazorpay = await Payment.findOne({
    bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
    busBookingId,
    method: PAYMENT_METHODS.RAZORPAY,
    gatewayVerified: true,
    status: PAYMENT_STATUS.PAID,
  });

  if (!paidRazorpay) {
    return null;
  }

  return initiateRefundForPayment(paidRazorpay._id, reason);
}

async function listMyPayments(userId, { status, bookingType, page = 1, limit = 10 }) {
  const filter = { payerId: userId };
  if (status) filter.status = status;
  if (bookingType) filter.bookingType = bookingType;

  const skip = (page - 1) * limit;
  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate('rideId', 'status vehicleType estimatedFare finalFare')
      .populate('busBookingId', 'bookingCode status totalAmount seatNumbers')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  return {
    payments: payments.map(formatSafePayment),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getMyPaymentById(user, paymentId) {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new AppError('Invalid payment ID', 400);
  }

  const payment = await Payment.findById(paymentId)
    .populate('rideId', 'status vehicleType estimatedFare finalFare')
    .populate('busBookingId', 'bookingCode status totalAmount seatNumbers');

  if (!payment) {
    throw new AppError('Payment record not found', 404);
  }

  if (user.role !== 'admin' && String(payment.payerId) !== String(user._id)) {
    throw new AppError('You do not have permission to view this payment', 403);
  }

  return formatSafePayment(payment);
}

const QR_ELIGIBLE_RIDE_STATUSES = [
  RIDE_STATUS.ACCEPTED,
  RIDE_STATUS.ARRIVED,
  RIDE_STATUS.IN_PROGRESS,
  RIDE_STATUS.COMPLETED,
];

const QR_DEMO_DISCLAIMER =
  'DEMO SIMULATION ONLY — This does not charge any real account or connect to a payment gateway.';

function hashQrDemoToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken).trim()).digest('hex');
}

function resolveQrDemoFrontendOrigin(requestOrigin) {
  const allowedOrigins = getAllowedOrigins();
  const normalizedRequest = normalizeOrigin(requestOrigin);
  if (normalizedRequest && normalizedRequest !== '*' && allowedOrigins.includes(normalizedRequest)) {
    return normalizedRequest;
  }
  return allowedOrigins[0] || 'http://localhost:5173';
}

function assertQrDemoRideEligibility(ride, riderId) {
  if (!ride) {
    throw new AppError('Ride not found', 404);
  }

  if (String(ride.riderId) !== String(riderId)) {
    throw new AppError('You do not have permission to pay for this ride', 403);
  }

  if (ride.status === RIDE_STATUS.CANCELLED) {
    throw new AppError('Cancelled rides cannot be paid using QR demo payment', 409);
  }

  if (!ride.driverId || ride.status === RIDE_STATUS.REQUESTED) {
    throw new AppError('A driver must accept this ride before creating a QR demo payment', 409);
  }

  if (!QR_ELIGIBLE_RIDE_STATUSES.includes(ride.status)) {
    throw new AppError(`QR demo payment is not allowed when ride status is "${ride.status}"`, 409);
  }

  const authoritativeFare =
    ride.finalFare !== null && ride.finalFare !== undefined && ride.finalFare > 0
      ? ride.finalFare
      : ride.estimatedFare;
  const amountInr = Number(Number(authoritativeFare).toFixed(2));
  if (!Number.isFinite(amountInr) || amountInr <= 0) {
    throw new AppError('Ride amount must be greater than zero', 400);
  }

  const driverUserId =
    ride.driverId && typeof ride.driverId === 'object' && ride.driverId._id
      ? ride.driverId._id
      : ride.driverId;

  return {
    amountInr,
    amountPaise: toPaise(amountInr),
    driverUserId,
  };
}

function formatQrDemoRideSummary(ride) {
  if (!ride) return null;
  const driverName =
    ride.driverId && typeof ride.driverId === 'object' && ride.driverId.name
      ? ride.driverId.name
      : null;
  const vehicle =
    ride.vehicleId && typeof ride.vehicleId === 'object' && ride.vehicleId.plateNumber
      ? {
          id: ride.vehicleId._id,
          vehicleType: ride.vehicleId.vehicleType,
          make: ride.vehicleId.make,
          model: ride.vehicleId.model,
          color: ride.vehicleId.color,
          plateNumber: ride.vehicleId.plateNumber,
        }
      : null;

  return {
    id: ride._id,
    status: ride.status,
    vehicleType: ride.vehicleType,
    pickupLocation: ride.pickupLocation || null,
    dropoffLocation: ride.dropoffLocation || null,
    distanceKm: ride.distanceKm,
    estimatedFare: ride.estimatedFare,
    finalFare: ride.finalFare,
    driver: driverName ? { name: driverName } : null,
    vehicle,
  };
}

async function cancelActiveQrDemoSessionsForRide(rideId, now = new Date()) {
  if (!rideId) return;
  const canQuerySessions =
    mongoose.connection.readyState === 1 ||
    QrPaymentSession.updateMany !== mongoose.Model.updateMany;
  if (!canQuerySessions) return;

  await QrPaymentSession.updateMany(
    { rideId, status: QR_DEMO_SESSION_STATUS.ACTIVE },
    { $set: { status: QR_DEMO_SESSION_STATUS.CANCELLED, cancelledAt: now } }
  );
}

/**
 * Generates a short-lived, single-use opaque QR demo payment session for an accepted/active/completed ride.
 */
async function createQrDemoSession(riderId, { rideId }, { requestOrigin } = {}) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const ride = await Ride.findById(rideId);
  const { amountInr, amountPaise, driverUserId } = assertQrDemoRideEligibility(ride, riderId);

  const settled = await Payment.findOne({
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    rideId: ride._id,
    status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID, PAYMENT_STATUS.REFUNDED] },
  });
  if (settled) {
    throw new AppError(
      settled.status === PAYMENT_STATUS.REFUNDED
        ? 'This ride payment has already been refunded'
        : settled.status === PAYMENT_STATUS.SIMULATED_PAID
          ? 'A simulated QR demo payment has already been recorded for this ride'
          : 'A completed payment already exists for this ride',
      409
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + QR_DEMO_SESSION_TTL_MS);
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashQrDemoToken(rawToken);

  await cancelActiveQrDemoSessionsForRide(ride._id, now);

  const createdSession = await QrPaymentSession.create({
    tokenHash,
    rideId: ride._id,
    riderId,
    driverId: driverUserId,
    amount: amountInr,
    amountPaise,
    currency: CURRENCY,
    status: QR_DEMO_SESSION_STATUS.ACTIVE,
    expiresAt,
  });

  const baseOrigin = resolveQrDemoFrontendOrigin(requestOrigin);
  const qrUrl = `${baseOrigin}/pay/qr-demo?token=${rawToken}`;

  return {
    isDemo: true,
    disclaimer: QR_DEMO_DISCLAIMER,
    session: {
      id: createdSession._id,
      rideId: ride._id,
      driverId: driverUserId,
      amount: amountInr,
      amountPaise,
      currency: CURRENCY,
      status: createdSession.status,
      expiresAt,
      qrUrl,
      token: rawToken,
    },
  };
}

/**
 * Strictly read-only lookup for an active, unexpired QR demo session owned by the rider.
 */
async function getQrDemoSession(riderId, { token }) {
  const tokenHash = hashQrDemoToken(token);
  const qrSession = await QrPaymentSession.findOne({ tokenHash });

  if (!qrSession) {
    throw new AppError('QR demo payment session not found or invalid token', 404);
  }

  if (String(qrSession.riderId) !== String(riderId)) {
    throw new AppError('You do not have permission to view this QR demo payment session', 403);
  }

  const now = new Date();
  if (qrSession.status === QR_DEMO_SESSION_STATUS.USED) {
    throw new AppError('This QR demo payment session has already been used', 409);
  }
  if (qrSession.status === QR_DEMO_SESSION_STATUS.CANCELLED) {
    throw new AppError('This QR demo payment session has been cancelled', 409);
  }
  if (
    qrSession.status === QR_DEMO_SESSION_STATUS.EXPIRED ||
    !qrSession.expiresAt ||
    qrSession.expiresAt <= now
  ) {
    throw new AppError(
      'This QR demo payment session has expired. Please generate a new QR session.',
      410
    );
  }

  const ride = await Ride.findById(qrSession.rideId)
    .populate('driverId', 'name')
    .populate('vehicleId', 'vehicleType make model color plateNumber');

  const { amountInr, amountPaise } = assertQrDemoRideEligibility(
    ride
      ? {
          ...ride.toObject?.() ? ride.toObject() : ride,
          riderId: ride.riderId,
          driverId: ride.driverId?._id || ride.driverId,
        }
      : null,
    riderId
  );

  const settled = await Payment.findOne({
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    rideId: ride._id,
    status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID, PAYMENT_STATUS.REFUNDED] },
  });
  if (settled) {
    throw new AppError('Payment has already been completed for this ride', 409);
  }

  return {
    isDemo: true,
    disclaimer: QR_DEMO_DISCLAIMER,
    session: {
      id: qrSession._id,
      rideId: qrSession.rideId,
      driverId: qrSession.driverId,
      amount: amountInr,
      amountPaise,
      currency: qrSession.currency || CURRENCY,
      status: qrSession.status,
      expiresAt: qrSession.expiresAt,
    },
    ride: formatQrDemoRideSummary(ride),
  };
}

/**
 * Atomically consumes a valid QR demo session and records a SIMULATED_PAID demo Payment inside a transaction.
 */
async function confirmQrDemoPayment(riderId, { token, confirmDemoPayment }) {
  if (confirmDemoPayment !== true) {
    throw new AppError('Explicit confirmation is required to complete demo payment', 400);
  }

  const tokenHash = hashQrDemoToken(token);
  const dbSession = await mongoose.startSession();
  let createdPayment = null;
  let consumedSession = null;
  let rideRecord = null;
  let driverToNotify = null;

  try {
    await dbSession.withTransaction(async () => {
      const now = new Date();
      const qrSession = await QrPaymentSession.findOne({ tokenHash }).session(dbSession);

      if (!qrSession) {
        throw new AppError('QR demo payment session not found or invalid token', 404);
      }

      if (String(qrSession.riderId) !== String(riderId)) {
        throw new AppError('You do not have permission to confirm this QR demo payment', 403);
      }

      if (qrSession.status === QR_DEMO_SESSION_STATUS.USED) {
        throw new AppError('This QR demo payment session has already been confirmed', 409);
      }
      if (qrSession.status === QR_DEMO_SESSION_STATUS.CANCELLED) {
        throw new AppError('This QR demo payment session has been cancelled', 409);
      }
      if (
        qrSession.status === QR_DEMO_SESSION_STATUS.EXPIRED ||
        !qrSession.expiresAt ||
        qrSession.expiresAt <= now
      ) {
        throw new AppError(
          'This QR demo payment session has expired. Please generate a new QR session.',
          410
        );
      }

      const ride = await Ride.findById(qrSession.rideId).session(dbSession);
      const { amountInr, amountPaise, driverUserId } = assertQrDemoRideEligibility(ride, riderId);
      rideRecord = ride;
      driverToNotify = driverUserId;

      const existingSettled = await Payment.findOne({
        bookingType: PAYMENT_BOOKING_TYPES.RIDE,
        rideId: ride._id,
        status: {
          $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID, PAYMENT_STATUS.REFUNDED],
        },
      }).session(dbSession);

      if (existingSettled) {
        throw new AppError(
          existingSettled.status === PAYMENT_STATUS.SIMULATED_PAID
            ? 'A simulated QR demo payment has already been confirmed for this ride'
            : 'This ride already has a completed real payment settlement',
          409
        );
      }

      consumedSession = await QrPaymentSession.findOneAndUpdate(
        {
          _id: qrSession._id,
          tokenHash,
          riderId,
          status: QR_DEMO_SESSION_STATUS.ACTIVE,
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: QR_DEMO_SESSION_STATUS.USED,
            usedAt: now,
          },
        },
        { returnDocument: 'after', session: dbSession }
      );

      if (!consumedSession) {
        throw new AppError(
          'QR demo payment session is no longer active or was confirmed concurrently',
          409
        );
      }

      const qrDemoRef = `QRDEMO-${String(ride._id).slice(-8).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      try {
        const createdDocs = await Payment.create(
          [
            {
              payerId: riderId,
              bookingType: PAYMENT_BOOKING_TYPES.RIDE,
              rideId: ride._id,
              amount: amountInr,
              amountPaise,
              currency: CURRENCY,
              method: PAYMENT_METHODS.QR_DEMO,
              gateway: PAYMENT_GATEWAYS.NONE,
              gatewayVerified: false,
              status: PAYMENT_STATUS.SIMULATED_PAID,
              transactionRef: qrDemoRef,
              paidAt: now,
              metadata: {
                verifiedVia: 'qr_demo_simulation',
                paymentMethodDetail: 'qr_demo',
                isDemo: true,
                qrSessionId: consumedSession._id,
              },
            },
          ],
          { session: dbSession }
        );
        createdPayment = Array.isArray(createdDocs) ? createdDocs[0] : createdDocs;
      } catch (err) {
        if (err && err.code === 11000) {
          throw new AppError('A payment or simulated settlement already exists for this ride', 409);
        }
        throw err;
      }

      await QrPaymentSession.updateOne(
        { _id: consumedSession._id },
        { $set: { paymentId: createdPayment._id } },
        { session: dbSession }
      );
    });
  } catch (err) {
    if (
      err?.code === 20 ||
      /Transaction numbers are only allowed on a replica set/i.test(err?.message || '')
    ) {
      throw new AppError(
        'Atomic MongoDB transactions require a replica set or MongoDB Atlas cluster. Please run local MongoDB as a replica set before executing demo payment confirmations.',
        503
      );
    }
    throw err;
  } finally {
    await dbSession.endSession();
  }

  const formattedPayment = formatSafePayment(createdPayment);

  await Promise.all([
    emitNotificationSafe({
      recipientId: riderId,
      type: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
      title: 'QR Demo Payment Confirmed (Simulated)',
      message: `Demo payment of INR ${createdPayment.amount} recorded for your ride (SIMULATED ONLY — no real charge).`,
      entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
      entityId: createdPayment._id,
      actionPath: '/rider',
      eventKey: `payment:${String(createdPayment._id)}:qr_demo:rider`,
    }),
    driverToNotify
      ? emitNotificationSafe({
          recipientId: driverToNotify,
          type: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
          title: 'Rider Completed QR Demo Payment (Simulated)',
          message: `Simulated QR demo payment of INR ${createdPayment.amount} was confirmed for your ride (DEMO ONLY).`,
          entityType: NOTIFICATION_ENTITY_TYPES.PAYMENT,
          entityId: createdPayment._id,
          actionPath: '/driver',
          eventKey: `payment:${String(createdPayment._id)}:qr_demo:driver`,
        })
      : Promise.resolve(),
  ]);

  if (rideRecord) {
    emitRideStatusUpdate({
      id: rideRecord._id,
      riderId: rideRecord.riderId,
      driverId: driverToNotify,
      status: rideRecord.status,
      payment: formattedPayment,
    });
  }

  return {
    isDemo: true,
    disclaimer: QR_DEMO_DISCLAIMER,
    payment: formattedPayment,
    session: {
      id: consumedSession._id,
      rideId: consumedSession.rideId,
      status: consumedSession.status,
      usedAt: consumedSession.usedAt,
      paymentId: createdPayment._id,
    },
  };
}

module.exports = {
  formatSafePayment,
  getLatestPaymentMapForTargets,
  createRazorpayOrder,
  verifyRazorpayPayment,
  recordRazorpayFailure,
  handleRazorpayWebhook,
  confirmRideCashPayment,
  initiateRefundForPayment,
  refundBusBookingPaymentIfPaid,
  listMyPayments,
  getMyPaymentById,
  createQrDemoSession,
  getQrDemoSession,
  confirmQrDemoPayment,
  cancelActiveQrDemoSessionsForRide,
};
