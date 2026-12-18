const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Schedule = require('../models/Schedule');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const BusOperator = require('../models/BusOperator');
const BusBooking = require('../models/BusBooking');
const Payment = require('../models/Payment');
const AppError = require('../utils/AppError');
const {
  BUS_BOOKING_STATUS,
  CURRENCY,
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  REFUND_STATUS,
  SCHEDULE_STATUS,
  SEAT_HOLD_MS,
  SEAT_RESERVATION_STATUS,
  VERIFICATION_STATUS,
} = require('../config/constants');
const { emitNotificationSafe } = require('./notificationService');
const {
  getLatestPaymentMapForTargets,
  refundBusBookingPaymentIfPaid,
} = require('./paymentService');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getActiveSeatStatusMap(schedule, now = new Date()) {
  const statusMap = new Map();
  for (const entry of schedule.reservedSeats || []) {
    if (entry.status === SEAT_RESERVATION_STATUS.BOOKED) {
      statusMap.set(entry.seatNumber, SEAT_RESERVATION_STATUS.BOOKED);
    } else if (
      entry.status === SEAT_RESERVATION_STATUS.HELD &&
      entry.expiresAt &&
      new Date(entry.expiresAt) > now
    ) {
      statusMap.set(entry.seatNumber, SEAT_RESERVATION_STATUS.HELD);
    }
  }
  return statusMap;
}

function formatPublicScheduleSummary(schedule, now = new Date()) {
  const seatStatusMap = getActiveSeatStatusMap(schedule, now);
  const availableSeatsCount = Math.max(0, schedule.totalSeats - seatStatusMap.size);

  const bus =
    schedule.busId && typeof schedule.busId === 'object' && schedule.busId.busNumber
      ? {
          id: schedule.busId._id,
          busNumber: schedule.busId.busNumber,
          busName: schedule.busId.busName,
          busType: schedule.busId.busType,
          totalSeats: schedule.busId.totalSeats,
          amenities: schedule.busId.amenities || [],
        }
      : null;

  const route =
    schedule.routeId && typeof schedule.routeId === 'object' && schedule.routeId.originCity
      ? {
          id: schedule.routeId._id,
          originCity: schedule.routeId.originCity,
          destinationCity: schedule.routeId.destinationCity,
          distanceKm: schedule.routeId.distanceKm,
          estimatedDurationMinutes: schedule.routeId.estimatedDurationMinutes,
          boardingPoints: (schedule.routeId.boardingPoints || []).map((s) => ({
            name: s.name,
            address: s.address || '',
            offsetMinutes: s.offsetMinutes ?? 0,
          })),
          droppingPoints: (schedule.routeId.droppingPoints || []).map((s) => ({
            name: s.name,
            address: s.address || '',
            offsetMinutes: s.offsetMinutes ?? 0,
          })),
        }
      : null;

  const operator =
    schedule.operatorId && typeof schedule.operatorId === 'object' && schedule.operatorId.companyName
      ? {
          id: schedule.operatorId._id,
          companyName: schedule.operatorId.companyName,
          contactPhone: schedule.operatorId.contactPhone,
        }
      : null;

  return {
    id: schedule._id,
    departureTime: schedule.departureTime,
    arrivalTime: schedule.arrivalTime,
    baseFare: schedule.baseFare,
    currency: CURRENCY,
    totalSeats: schedule.totalSeats,
    availableSeatsCount,
    status: schedule.status,
    bus,
    route,
    operator,
  };
}

function formatSafeBusBooking(booking, now = new Date()) {
  if (!booking) return null;

  const isExpiredPending =
    booking.status === BUS_BOOKING_STATUS.PENDING_PAYMENT &&
    booking.holdExpiresAt &&
    new Date(booking.holdExpiresAt) <= now;
  const effectiveStatus = isExpiredPending ? BUS_BOOKING_STATUS.EXPIRED : booking.status;

  const schedObj =
    booking.scheduleId && typeof booking.scheduleId === 'object' && booking.scheduleId.departureTime
      ? booking.scheduleId
      : null;

  const routeObj =
    schedObj?.routeId && typeof schedObj.routeId === 'object' && schedObj.routeId.originCity
      ? schedObj.routeId
      : null;

  const busObj =
    schedObj?.busId && typeof schedObj.busId === 'object' && schedObj.busId.busNumber
      ? schedObj.busId
      : null;

  const opObj =
    booking.operatorId && typeof booking.operatorId === 'object' && booking.operatorId.companyName
      ? booking.operatorId
      : null;

  return {
    id: booking._id,
    bookingCode: booking.bookingCode,
    riderId: booking.riderId,
    scheduleId: schedObj ? schedObj._id : booking.scheduleId,
    operatorId: opObj ? opObj._id : booking.operatorId,
    seatNumbers: booking.seatNumbers || [],
    passengers: (booking.passengers || []).map((p) => ({
      name: p.name,
      age: p.age,
      gender: p.gender,
      seatNumber: p.seatNumber,
    })),
    boardingPoint: booking.boardingPoint,
    droppingPoint: booking.droppingPoint,
    totalAmount: booking.totalAmount,
    currency: CURRENCY,
    status: effectiveStatus,
    paymentMethod: booking.paymentMethod || PAYMENT_METHODS.RAZORPAY,
    paymentId: booking.paymentId || null,
    holdExpiresAt: booking.holdExpiresAt,
    confirmedAt: booking.confirmedAt,
    cancelledAt: booking.cancelledAt,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    operator: opObj ? { id: opObj._id, companyName: opObj.companyName } : null,
    schedule: schedObj
      ? {
          id: schedObj._id,
          departureTime: schedObj.departureTime,
          arrivalTime: schedObj.arrivalTime,
          baseFare: schedObj.baseFare,
          status: schedObj.status,
          route: routeObj
            ? {
                originCity: routeObj.originCity,
                destinationCity: routeObj.destinationCity,
                distanceKm: routeObj.distanceKm,
              }
            : null,
          bus: busObj
            ? {
                busNumber: busObj.busNumber,
                busName: busObj.busName,
                busType: busObj.busType,
              }
            : null,
        }
      : null,
  };
}

/**
 * Releases expired held seats on schedules and marks overdue pending_payment bookings as expired.
 */
async function cleanupExpiredHolds({ scheduleId = null, session = null, now = new Date() } = {}) {
  const bookingFilter = {
    status: BUS_BOOKING_STATUS.PENDING_PAYMENT,
    holdExpiresAt: { $lte: now },
  };
  if (scheduleId) {
    bookingFilter.scheduleId = scheduleId;
  }

  let expiringBookings = [];
  if (!session && (mongoose.connection.readyState === 1 || BusBooking.find !== mongoose.Model.find)) {
    const query = BusBooking.find(bookingFilter);
    expiringBookings =
      typeof query?.select === 'function'
        ? await query.select('_id riderId bookingCode')
        : await query;
  }

  const bookingUpdateOpts = session ? { session } : {};
  await BusBooking.updateMany(
    bookingFilter,
    { $set: { status: BUS_BOOKING_STATUS.EXPIRED } },
    bookingUpdateOpts
  );

  const scheduleFilter = {
    reservedSeats: {
      $elemMatch: {
        status: SEAT_RESERVATION_STATUS.HELD,
        expiresAt: { $lte: now },
      },
    },
  };
  if (scheduleId) {
    scheduleFilter._id = scheduleId;
  }

  await Schedule.updateMany(
    scheduleFilter,
    {
      $pull: {
        reservedSeats: {
          status: SEAT_RESERVATION_STATUS.HELD,
          expiresAt: { $lte: now },
        },
      },
    },
    bookingUpdateOpts
  );

  if (expiringBookings.length > 0) {
    await Promise.all(
      expiringBookings.map((bk) =>
        emitNotificationSafe({
          recipientId: bk.riderId,
          type: NOTIFICATION_TYPES.BUS_BOOKING_EXPIRED,
          title: 'Seat Hold Expired',
          message: `Your temporary seat hold for booking ${bk.bookingCode} expired and seats were released.`,
          entityType: NOTIFICATION_ENTITY_TYPES.BUS_BOOKING,
          entityId: bk._id,
          actionPath: '/buses',
          eventKey: `booking:${String(bk._id)}:expired`,
        })
      )
    );
  }
}

/**
 * Computes UTC search boundaries for YYYY-MM-DD shifted by client tzOffsetMinutes.
 */
function buildTravelDateWindow(dateStr, tzOffsetMinutes = 0, now = new Date()) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcMidnightMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const dayStart = new Date(utcMidnightMs + tzOffsetMinutes * 60_000);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000 - 1);

  if (dayEnd <= now) {
    return null; // Requested date is already completely in the past
  }

  return {
    minDeparture: dayStart > now ? dayStart : now,
    maxDeparture: dayEnd,
  };
}

/**
 * Public search for active bookable schedules matching origin, destination, and travel date.
 */
async function searchPublicSchedules({ origin, destination, date, tzOffsetMinutes = 0 }) {
  const now = new Date();
  const window = buildTravelDateWindow(date, tzOffsetMinutes, now);
  if (!window) {
    return { schedules: [] };
  }

  const routeQuery = Route.find({
    originCity: origin.trim(),
    destinationCity: destination.trim(),
    isActive: true,
  });
  const indexedRouteLookup =
    typeof routeQuery?.collation === 'function'
      ? routeQuery.collation({ locale: 'en', strength: 2 }).select('_id')
      : Route.find({
          originCity: new RegExp(`^${escapeRegex(origin.trim())}$`, 'i'),
          destinationCity: new RegExp(`^${escapeRegex(destination.trim())}$`, 'i'),
          isActive: true,
        }).select('_id');

  const [verifiedOperators, matchingRoutes] = await Promise.all([
    BusOperator.find({
      verificationStatus: VERIFICATION_STATUS.VERIFIED,
      isActive: true,
    }).select('_id'),
    indexedRouteLookup,
  ]);

  const operatorIds = verifiedOperators.map((o) => o._id);
  const routeIds = matchingRoutes.map((r) => r._id);

  if (operatorIds.length === 0 || routeIds.length === 0) {
    return { schedules: [] };
  }

  const rawSchedules = await Schedule.find({
    operatorId: { $in: operatorIds },
    routeId: { $in: routeIds },
    status: SCHEDULE_STATUS.SCHEDULED,
    departureTime: {
      $gt: window.minDeparture,
      $lte: window.maxDeparture,
    },
  })
    .populate('busId', 'busNumber busName busType totalSeats amenities isActive')
    .populate(
      'routeId',
      'originCity destinationCity distanceKm estimatedDurationMinutes boardingPoints droppingPoints isActive'
    )
    .populate('operatorId', 'companyName contactPhone verificationStatus isActive')
    .sort({ departureTime: 1 });

  const bookable = rawSchedules.filter(
    (s) =>
      s.busId?.isActive &&
      s.routeId?.isActive &&
      s.operatorId?.isActive &&
      s.operatorId?.verificationStatus === VERIFICATION_STATUS.VERIFIED
  );

  return {
    schedules: bookable.map((s) => formatPublicScheduleSummary(s, now)),
  };
}

/**
 * Public retrieval of single schedule details + seat layout with per-seat availability states.
 */
async function getPublicScheduleDetails(scheduleId) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw new AppError('Invalid schedule ID', 400);
  }

  const now = new Date();

  const schedule = await Schedule.findById(scheduleId)
    .populate('busId', 'busNumber busName busType totalSeats seatLayout amenities isActive')
    .populate(
      'routeId',
      'originCity destinationCity distanceKm estimatedDurationMinutes boardingPoints droppingPoints isActive'
    )
    .populate('operatorId', 'companyName contactPhone verificationStatus isActive');

  if (
    !schedule ||
    !schedule.busId?.isActive ||
    !schedule.routeId?.isActive ||
    !schedule.operatorId?.isActive ||
    schedule.operatorId?.verificationStatus !== VERIFICATION_STATUS.VERIFIED
  ) {
    throw new AppError('Schedule not found', 404);
  }

  const seatStatusMap = getActiveSeatStatusMap(schedule, now);
  const seats = (schedule.busId.seatLayout || []).map((seat) => ({
    seatNumber: seat.seatNumber,
    row: seat.row,
    col: seat.col,
    deck: seat.deck,
    seatType: seat.seatType,
    availability: seatStatusMap.get(seat.seatNumber) || 'available',
  }));

  return {
    schedule: {
      ...formatPublicScheduleSummary(schedule, now),
      seats,
    },
  };
}

function validateStopChoice(chosenStop, stopsList, fallbackCity, label) {
  if (Array.isArray(stopsList) && stopsList.length > 0) {
    const matched = stopsList.find(
      (s) => s.name.trim().toLowerCase() === chosenStop.trim().toLowerCase()
    );
    if (!matched) {
      throw new AppError(`Invalid ${label}: "${chosenStop}" is not listed on this route`, 400);
    }
    return matched.name;
  }

  if (chosenStop.trim().toLowerCase() !== fallbackCity.trim().toLowerCase()) {
    throw new AppError(`${label} must match "${fallbackCity}" for this route`, 400);
  }
  return fallbackCity;
}

/**
 * Atomically places a 5-minute seat hold and creates a pending_payment BusBooking inside a transaction.
 */
async function createBusSeatHold(
  riderId,
  { scheduleId, seatNumbers, passengers, boardingPoint, droppingPoint }
) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw new AppError('Invalid schedule ID', 400);
  }

  const normalizedSeats = seatNumbers.map((s) => s.trim().toUpperCase());
  const session = await mongoose.startSession();
  let createdBookingId;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const scheduleMeta = await Schedule.findById(scheduleId).session(session);
      if (!scheduleMeta) {
        throw new AppError('Schedule not found', 404);
      }

      if (scheduleMeta.status !== SCHEDULE_STATUS.SCHEDULED) {
        throw new AppError(
          `Cannot reserve seats for a schedule that is ${scheduleMeta.status}`,
          409
        );
      }

      if (scheduleMeta.departureTime <= now) {
        throw new AppError('Cannot book seats after scheduled departure time', 400);
      }

      const [bus, route, operator] = await Promise.all([
        Bus.findOne({ _id: scheduleMeta.busId, isActive: true }).session(session),
        Route.findOne({ _id: scheduleMeta.routeId, isActive: true }).session(session),
        BusOperator.findOne({
          _id: scheduleMeta.operatorId,
          verificationStatus: VERIFICATION_STATUS.VERIFIED,
          isActive: true,
        }).session(session),
      ]);

      if (!bus || !route || !operator) {
        throw new AppError('Schedule bus, route, or operator is no longer active', 409);
      }

      // Validate every selected seat exists in the assigned Bus seatLayout
      const validSeatSet = new Set((bus.seatLayout || []).map((s) => s.seatNumber));
      for (const seat of normalizedSeats) {
        if (!validSeatSet.has(seat)) {
          throw new AppError(`Seat "${seat}" does not exist on this bus`, 400);
        }
      }

      const validBoarding = validateStopChoice(
        boardingPoint,
        route.boardingPoints,
        route.originCity,
        'boarding point'
      );
      const validDropping = validateStopChoice(
        droppingPoint,
        route.droppingPoints,
        route.destinationCity,
        'dropping point'
      );

      // Release expired holds cleanly before attempting the atomic seat lock
      await cleanupExpiredHolds({ scheduleId, session, now });

      const bookingId = new mongoose.Types.ObjectId();
      const holdExpiresAt = new Date(now.getTime() + SEAT_HOLD_MS);

      const lockedSchedule = await Schedule.findOneAndUpdate(
        {
          _id: scheduleId,
          status: SCHEDULE_STATUS.SCHEDULED,
          departureTime: { $gt: now },
          reservedSeats: {
            $not: {
              $elemMatch: {
                seatNumber: { $in: normalizedSeats },
                $or: [
                  { status: SEAT_RESERVATION_STATUS.BOOKED },
                  { status: SEAT_RESERVATION_STATUS.HELD, expiresAt: { $gt: now } },
                ],
              },
            },
          },
        },
        {
          $push: {
            reservedSeats: {
              $each: normalizedSeats.map((seatNumber) => ({
                seatNumber,
                bookingId,
                status: SEAT_RESERVATION_STATUS.HELD,
                expiresAt: holdExpiresAt,
              })),
            },
          },
        },
        { returnDocument: 'after', session }
      );

      if (!lockedSchedule) {
        throw new AppError(
          'One or more selected seats are already held or booked. Please choose different seats.',
          409
        );
      }

      const bookingCode = `RFB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const serverTotalAmount = Number((scheduleMeta.baseFare * normalizedSeats.length).toFixed(2));

      await BusBooking.create(
        [
          {
            _id: bookingId,
            bookingCode,
            riderId,
            scheduleId: scheduleMeta._id,
            operatorId: operator._id,
            seatNumbers: normalizedSeats,
            passengers: passengers.map((p) => ({
              name: p.name,
              age: p.age,
              gender: p.gender,
              seatNumber: p.seatNumber.trim().toUpperCase(),
            })),
            boardingPoint: validBoarding,
            droppingPoint: validDropping,
            totalAmount: serverTotalAmount,
            status: BUS_BOOKING_STATUS.PENDING_PAYMENT,
            holdExpiresAt,
          },
        ],
        { session }
      );

      createdBookingId = bookingId;
    });
  } finally {
    await session.endSession();
  }

  return getRiderBusBookingById(riderId, createdBookingId);
}

/**
 * Confirms an active held BusBooking before its 5-minute TTL expires and marks seats as booked.
 */
async function confirmBusBooking(riderId, bookingId) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking ID', 400);
  }

  const session = await mongoose.startSession();
  let holdExpiredInTx = false;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const booking = await BusBooking.findById(bookingId).session(session);
      if (!booking) {
        throw new AppError('Bus booking not found', 404);
      }

      if (String(booking.riderId) !== String(riderId)) {
        throw new AppError('You do not have permission to confirm this booking', 403);
      }

      if (booking.status !== BUS_BOOKING_STATUS.PENDING_PAYMENT) {
        throw new AppError(
          `Cannot confirm a booking with status "${booking.status}"`,
          409
        );
      }

      if (!booking.holdExpiresAt || booking.holdExpiresAt <= now) {
        holdExpiredInTx = true;
        booking.status = BUS_BOOKING_STATUS.EXPIRED;
        await booking.save({ session });
        await Schedule.updateOne(
          { _id: booking.scheduleId },
          { $pull: { reservedSeats: { bookingId: booking._id } } },
          { session }
        );
        return; // Commit expired cleanup before returning 410 after transaction completes
      }

      const verifiedPayment = await Payment.findOne({
        bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
        busBookingId: booking._id,
        status: PAYMENT_STATUS.PAID,
        gatewayVerified: true,
      }).session(session);

      if (!verifiedPayment) {
        throw new AppError(
          'Verified Razorpay payment is required to confirm this bus booking. Complete checkout first.',
          402
        );
      }

      const schedule = await Schedule.findById(booking.scheduleId).session(session);
      if (
        !schedule ||
        schedule.status !== SCHEDULE_STATUS.SCHEDULED ||
        schedule.departureTime <= now
      ) {
        throw new AppError('Schedule is no longer open for booking confirmation', 409);
      }

      const bookedSchedule = await Schedule.findOneAndUpdate(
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
      );

      if (!bookedSchedule) {
        throw new AppError('Held seat lock could not be confirmed for this schedule', 409);
      }

      booking.status = BUS_BOOKING_STATUS.CONFIRMED;
      booking.confirmedAt = now;
      booking.holdExpiresAt = null;
      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  if (holdExpiredInTx) {
    throw new AppError('Your 5-minute seat hold has expired. Please select seats again.', 410);
  }

  const confirmedView = await getRiderBusBookingById(riderId, bookingId);
  await emitNotificationSafe({
    recipientId: riderId,
    type: NOTIFICATION_TYPES.BUS_BOOKING_CONFIRMED,
    title: 'Bus Booking Confirmed',
    message: `Booking ${confirmedView.bookingCode} (${confirmedView.seatNumbers.join(', ')}) is confirmed.`,
    entityType: NOTIFICATION_ENTITY_TYPES.BUS_BOOKING,
    entityId: confirmedView.id,
    actionPath: '/rider',
    eventKey: `booking:${String(confirmedView.id)}:confirmed:rider`,
  });

  if (
    confirmedView.operatorId &&
    (mongoose.connection.readyState === 1 || BusOperator.findById !== mongoose.Model.findById)
  ) {
    const opDoc = await BusOperator.findById(confirmedView.operatorId).select('userId');
    if (opDoc?.userId) {
      await emitNotificationSafe({
        recipientId: opDoc.userId,
        type: NOTIFICATION_TYPES.BUS_BOOKING_CONFIRMED,
        title: 'New Confirmed Bus Reservation',
        message: `Booking ${confirmedView.bookingCode} confirmed for ${confirmedView.seatNumbers.length} seat(s).`,
        entityType: NOTIFICATION_ENTITY_TYPES.BUS_BOOKING,
        entityId: confirmedView.id,
        actionPath: '/operator',
        eventKey: `booking:${String(confirmedView.id)}:confirmed:operator`,
      });
    }
  }

  return confirmedView;
}

async function listRiderBusBookings(riderId, { status, page = 1, limit = 10 }) {
  const now = new Date();

  const filter = { riderId };
  if (status === BUS_BOOKING_STATUS.PENDING_PAYMENT) {
    filter.status = BUS_BOOKING_STATUS.PENDING_PAYMENT;
    filter.holdExpiresAt = { $gt: now };
  } else if (status === BUS_BOOKING_STATUS.EXPIRED) {
    filter.$or = [
      { status: BUS_BOOKING_STATUS.EXPIRED },
      { status: BUS_BOOKING_STATUS.PENDING_PAYMENT, holdExpiresAt: { $lte: now } },
    ];
  } else if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;
  const [bookings, total] = await Promise.all([
    BusBooking.find(filter)
      .populate({
        path: 'scheduleId',
        select: 'departureTime arrivalTime baseFare status busId routeId',
        populate: [
          { path: 'busId', select: 'busNumber busName busType' },
          { path: 'routeId', select: 'originCity destinationCity distanceKm' },
        ],
      })
      .populate('operatorId', 'companyName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    BusBooking.countDocuments(filter),
  ]);

  const bookingIds = bookings.map((b) => b._id);
  const paymentMap = await getLatestPaymentMapForTargets(
    PAYMENT_BOOKING_TYPES.BUS_BOOKING,
    bookingIds
  );

  return {
    bookings: bookings.map((b) => ({
      ...formatSafeBusBooking(b, now),
      payment: paymentMap.get(String(b._id)) || null,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getRiderBusBookingById(riderId, bookingId) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking ID', 400);
  }

  const now = new Date();

  const booking = await BusBooking.findById(bookingId)
    .populate({
      path: 'scheduleId',
      select: 'departureTime arrivalTime baseFare status busId routeId',
      populate: [
        { path: 'busId', select: 'busNumber busName busType' },
        { path: 'routeId', select: 'originCity destinationCity distanceKm' },
      ],
    })
    .populate('operatorId', 'companyName');

  if (!booking) {
    throw new AppError('Bus booking not found', 404);
  }

  if (String(booking.riderId) !== String(riderId)) {
    throw new AppError('You do not have permission to access this booking', 403);
  }

  const paymentMap = await getLatestPaymentMapForTargets(
    PAYMENT_BOOKING_TYPES.BUS_BOOKING,
    [booking._id]
  );

  return {
    ...formatSafeBusBooking(booking),
    payment: paymentMap.get(String(booking._id)) || null,
  };
}

/**
 * Cancels an owned pending/confirmed BusBooking before departure and releases seats from Schedule.
 */
async function cancelBusBooking(riderId, bookingId) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking ID', 400);
  }

  const session = await mongoose.startSession();
  let holdAlreadyExpired = false;
  let hasPaidRazorpayToRefund = false;
  let wasPendingPayment = false;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const booking = await BusBooking.findById(bookingId).session(session);
      if (!booking) {
        throw new AppError('Bus booking not found', 404);
      }

      if (String(booking.riderId) !== String(riderId)) {
        throw new AppError('You do not have permission to cancel this booking', 403);
      }

      if (
        ![BUS_BOOKING_STATUS.PENDING_PAYMENT, BUS_BOOKING_STATUS.CONFIRMED].includes(
          booking.status
        )
      ) {
        throw new AppError(`Cannot cancel a booking with status "${booking.status}"`, 409);
      }

      if (
        booking.status === BUS_BOOKING_STATUS.PENDING_PAYMENT &&
        booking.holdExpiresAt &&
        booking.holdExpiresAt <= now
      ) {
        holdAlreadyExpired = true;
        booking.status = BUS_BOOKING_STATUS.EXPIRED;
        await booking.save({ session });
        await Schedule.updateOne(
          { _id: booking.scheduleId },
          { $pull: { reservedSeats: { bookingId: booking._id } } },
          { session }
        );
        return;
      }

      wasPendingPayment = booking.status === BUS_BOOKING_STATUS.PENDING_PAYMENT;

      const schedule = await Schedule.findById(booking.scheduleId).session(session);
      if (
        schedule &&
        (schedule.departureTime <= now ||
          [SCHEDULE_STATUS.DEPARTED, SCHEDULE_STATUS.COMPLETED].includes(schedule.status))
      ) {
        throw new AppError('Cannot cancel booking after scheduled departure', 409);
      }

      booking.status = BUS_BOOKING_STATUS.CANCELLED;
      booking.cancelledAt = now;
      booking.holdExpiresAt = null;
      await booking.save({ session });

      await Schedule.updateOne(
        { _id: booking.scheduleId },
        { $pull: { reservedSeats: { bookingId: booking._id } } },
        { session }
      );

      if (wasPendingPayment) {
        await Payment.updateMany(
          {
            bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
            busBookingId: booking._id,
            status: PAYMENT_STATUS.PENDING,
          },
          {
            $set: {
              status: PAYMENT_STATUS.FAILED,
              failureReason: 'Seat hold cancelled by rider before payment completion',
            },
          },
          { session }
        );
      } else {
        const paidRazorpay = await Payment.findOne({
          bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
          busBookingId: booking._id,
          method: PAYMENT_METHODS.RAZORPAY,
          gatewayVerified: true,
          status: PAYMENT_STATUS.PAID,
        }).session(session);

        if (paidRazorpay) {
          paidRazorpay.refundStatus = REFUND_STATUS.PENDING;
          await paidRazorpay.save({ session });
          hasPaidRazorpayToRefund = true;
        }
      }
    });
  } finally {
    await session.endSession();
  }

  if (holdAlreadyExpired) {
    throw new AppError('Hold had already expired and seats were released', 409);
  }

  let refundError = null;
  if (hasPaidRazorpayToRefund) {
    try {
      await refundBusBookingPaymentIfPaid(bookingId, 'Bus booking cancelled by rider before departure');
    } catch (err) {
      refundError = err.message || 'Refund initiation failed and requires retry';
    }
  }

  const cancelledView = await getRiderBusBookingById(riderId, bookingId);
  await emitNotificationSafe({
    recipientId: riderId,
    type: NOTIFICATION_TYPES.BUS_BOOKING_CANCELLED,
    title: 'Bus Booking Cancelled',
    message: hasPaidRazorpayToRefund
      ? `Booking ${cancelledView.bookingCode} cancelled and seats released.${refundError ? ' Refund initiation pending retry.' : ' Refund has been initiated.'}`
      : `Booking ${cancelledView.bookingCode} has been cancelled and reserved seats were released.`,
    entityType: NOTIFICATION_ENTITY_TYPES.BUS_BOOKING,
    entityId: cancelledView.id,
    actionPath: '/buses',
    eventKey: `booking:${String(cancelledView.id)}:cancelled:rider`,
  });

  return {
    ...cancelledView,
    ...(refundError ? { refundWarning: refundError } : {}),
  };
}

module.exports = {
  formatPublicScheduleSummary,
  formatSafeBusBooking,
  cleanupExpiredHolds,
  searchPublicSchedules,
  getPublicScheduleDetails,
  createBusSeatHold,
  confirmBusBooking,
  listRiderBusBookings,
  getRiderBusBookingById,
  cancelBusBooking,
};
