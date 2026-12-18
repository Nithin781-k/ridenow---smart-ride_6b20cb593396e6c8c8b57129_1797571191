const mongoose = require('mongoose');
const User = require('../models/User');
const DriverProfile = require('../models/DriverProfile');
const Vehicle = require('../models/Vehicle');
const BusOperator = require('../models/BusOperator');
const Bus = require('../models/Bus');
const Schedule = require('../models/Schedule');
const Ride = require('../models/Ride');
const BusBooking = require('../models/BusBooking');
const Payment = require('../models/Payment');
const AppError = require('../utils/AppError');
const {
  BUS_BOOKING_STATUS,
  CURRENCY,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  RIDE_STATUS,
  ROLES,
  SCHEDULE_STATUS,
  VERIFICATION_STATUS,
} = require('../config/constants');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function maskPhone(phone) {
  if (!phone || phone.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, phone.length - 4))}${phone.slice(-4)}`;
}

function formatRedactedPerson(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc.name) return null;
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email || null,
    phoneMasked: userDoc.phone ? maskPhone(userDoc.phone) : null,
  };
}

function buildUtcDayBounds(dateStr, tzOffsetMinutes = 0) {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) + tzOffsetMinutes * 60_000);
  const end = new Date(start.getTime() + 24 * 60 * 60_000 - 1);
  return { start, end };
}

async function searchMatchingUserIds(search) {
  if (!search) return [];
  const regex = new RegExp(escapeRegex(search), 'i');
  const users = await User.find({
    $or: [{ name: regex }, { email: regex }, { phone: regex }],
  }).select('_id');
  return users.map((u) => u._id);
}

/* ================================
 * 1. READ-ONLY RIDE MONITORING
 * ================================ */

function formatAdminRide(ride) {
  if (!ride) return null;
  const vDoc = ride.vehicleId && typeof ride.vehicleId === 'object' && ride.vehicleId.plateNumber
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
    pickupLocation: ride.pickupLocation,
    dropoffLocation: ride.dropoffLocation,
    distanceKm: ride.distanceKm,
    fareBreakdown: ride.fareBreakdown,
    estimatedFare: ride.estimatedFare,
    finalFare: ride.finalFare,
    currency: CURRENCY,
    preferredPaymentMethod: ride.preferredPaymentMethod,
    cancelledBy: ride.cancelledBy || null,
    cancellationReason: ride.cancellationReason || null,
    rider: formatRedactedPerson(ride.riderId),
    driver: formatRedactedPerson(ride.driverId),
    vehicle: vDoc,
    timestamps: {
      createdAt: ride.createdAt,
      acceptedAt: ride.acceptedAt || null,
      arrivedAt: ride.arrivedAt || null,
      startedAt: ride.startedAt || null,
      completedAt: ride.completedAt || null,
      cancelledAt: ride.cancelledAt || null,
    },
  };
}

async function listAdminRides({
  status,
  vehicleType,
  date,
  tzOffsetMinutes = 0,
  search,
  page = 1,
  limit = 10,
}) {
  const filter = {};
  if (status) filter.status = status;
  if (vehicleType) filter.vehicleType = vehicleType;

  const dayBounds = buildUtcDayBounds(date, tzOffsetMinutes);
  if (dayBounds) {
    filter.createdAt = { $gte: dayBounds.start, $lte: dayBounds.end };
  }

  if (search) {
    const orClauses = [];
    if (mongoose.isValidObjectId(search)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(search) });
    }
    const regex = new RegExp(escapeRegex(search), 'i');
    orClauses.push({ 'pickupLocation.address': regex }, { 'dropoffLocation.address': regex });

    const matchedUserIds = await searchMatchingUserIds(search);
    if (matchedUserIds.length > 0) {
      orClauses.push({ riderId: { $in: matchedUserIds } }, { driverId: { $in: matchedUserIds } });
    }
    filter.$or = orClauses;
  }

  const skip = (page - 1) * limit;
  const [rides, total] = await Promise.all([
    Ride.find(filter)
      .populate('riderId', 'name email phone')
      .populate('driverId', 'name email phone')
      .populate('vehicleId', 'vehicleType make model color plateNumber')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Ride.countDocuments(filter),
  ]);

  return {
    rides: rides.map(formatAdminRide),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getAdminRideDetails(rideId) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const ride = await Ride.findById(rideId)
    .populate('riderId', 'name email phone')
    .populate('driverId', 'name email phone')
    .populate('vehicleId', 'vehicleType make model color plateNumber');

  if (!ride) {
    throw new AppError('Ride not found', 404);
  }

  return { ride: formatAdminRide(ride) };
}

/* ================================
 * 2. READ-ONLY BUS BOOKING MONITORING
 * ================================ */

function formatAdminBusBooking(booking, includePassengers = false) {
  if (!booking) return null;

  const sched =
    booking.scheduleId && typeof booking.scheduleId === 'object' && booking.scheduleId.departureTime
      ? booking.scheduleId
      : null;

  const bus =
    sched?.busId && typeof sched.busId === 'object' && sched.busId.busNumber
      ? {
          id: sched.busId._id,
          busNumber: sched.busId.busNumber,
          busName: sched.busId.busName,
          busType: sched.busId.busType,
        }
      : null;

  const route =
    sched?.routeId && typeof sched.routeId === 'object' && sched.routeId.originCity
      ? {
          id: sched.routeId._id,
          originCity: sched.routeId.originCity,
          destinationCity: sched.routeId.destinationCity,
          distanceKm: sched.routeId.distanceKm,
        }
      : null;

  const operator =
    booking.operatorId && typeof booking.operatorId === 'object' && booking.operatorId.companyName
      ? {
          id: booking.operatorId._id,
          companyName: booking.operatorId.companyName,
          contactEmail: booking.operatorId.contactEmail || null,
        }
      : null;

  return {
    id: booking._id,
    bookingCode: booking.bookingCode,
    status: booking.status,
    seatNumbers: booking.seatNumbers || [],
    passengerCount: (booking.passengers || []).length,
    ...(includePassengers && {
      passengers: (booking.passengers || []).map((p) => ({
        name: p.name,
        age: p.age,
        gender: p.gender,
        seatNumber: p.seatNumber,
      })),
    }),
    boardingPoint: booking.boardingPoint,
    droppingPoint: booking.droppingPoint,
    totalAmount: booking.totalAmount,
    currency: CURRENCY,
    rider: formatRedactedPerson(booking.riderId),
    operator,
    schedule: sched
      ? {
          id: sched._id,
          departureTime: sched.departureTime,
          arrivalTime: sched.arrivalTime,
          baseFare: sched.baseFare,
          status: sched.status,
          bus,
          route,
        }
      : null,
    timestamps: {
      createdAt: booking.createdAt,
      holdExpiresAt: booking.holdExpiresAt || null,
      confirmedAt: booking.confirmedAt || null,
      cancelledAt: booking.cancelledAt || null,
    },
  };
}

async function listAdminBusBookings({
  status,
  date,
  tzOffsetMinutes = 0,
  search,
  page = 1,
  limit = 10,
}) {
  const filter = {};
  if (status) filter.status = status;

  const dayBounds = buildUtcDayBounds(date, tzOffsetMinutes);
  if (dayBounds) {
    const matchedSchedules = await Schedule.find({
      departureTime: { $gte: dayBounds.start, $lte: dayBounds.end },
    }).select('_id');
    filter.scheduleId = { $in: matchedSchedules.map((s) => s._id) };
  }

  if (search) {
    const orClauses = [];
    if (mongoose.isValidObjectId(search)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(search) });
    }
    const regex = new RegExp(escapeRegex(search), 'i');
    orClauses.push({ bookingCode: regex }, { 'passengers.name': regex });

    const matchedUserIds = await searchMatchingUserIds(search);
    if (matchedUserIds.length > 0) {
      orClauses.push({ riderId: { $in: matchedUserIds } });
    }
    filter.$or = orClauses;
  }

  const skip = (page - 1) * limit;
  const [bookings, total] = await Promise.all([
    BusBooking.find(filter)
      .populate('riderId', 'name email phone')
      .populate('operatorId', 'companyName contactEmail')
      .populate({
        path: 'scheduleId',
        select: 'departureTime arrivalTime baseFare status busId routeId',
        populate: [
          { path: 'busId', select: 'busNumber busName busType' },
          { path: 'routeId', select: 'originCity destinationCity distanceKm' },
        ],
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    BusBooking.countDocuments(filter),
  ]);

  return {
    bookings: bookings.map((b) => formatAdminBusBooking(b, false)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getAdminBusBookingDetails(bookingId) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new AppError('Invalid bus booking ID', 400);
  }

  const booking = await BusBooking.findById(bookingId)
    .populate('riderId', 'name email phone')
    .populate('operatorId', 'companyName contactEmail')
    .populate({
      path: 'scheduleId',
      select: 'departureTime arrivalTime baseFare status busId routeId',
      populate: [
        { path: 'busId', select: 'busNumber busName busType' },
        { path: 'routeId', select: 'originCity destinationCity distanceKm' },
      ],
    });

  if (!booking) {
    throw new AppError('Bus booking not found', 404);
  }

  return { booking: formatAdminBusBooking(booking, true) };
}

/* ================================
 * 3. READ-ONLY PAYMENT MONITORING
 * ================================ */

function formatAdminPayment(payment) {
  if (!payment) return null;

  const isQrDemo =
    payment.method === PAYMENT_METHODS.QR_DEMO ||
    payment.status === PAYMENT_STATUS.SIMULATED_PAID ||
    Boolean(payment.metadata?.isDemo);
  const isSimulated = payment.method === PAYMENT_METHODS.SIMULATED_ONLINE;
  const isRazorpay = payment.method === PAYMENT_METHODS.RAZORPAY;
  const gatewayVerified = Boolean(payment.gatewayVerified);
  let verificationSource = 'cash_record';
  if (isQrDemo) {
    verificationSource = 'qr_demo_simulation';
  } else if (isRazorpay) {
    verificationSource = gatewayVerified ? 'razorpay_gateway' : 'razorpay_unverified';
  } else if (isSimulated) {
    verificationSource = 'simulated_online';
  }

  const associatedRide =
    payment.rideId && typeof payment.rideId === 'object' && payment.rideId.status
      ? {
          id: payment.rideId._id,
          status: payment.rideId.status,
          vehicleType: payment.rideId.vehicleType,
          estimatedFare: payment.rideId.estimatedFare,
          finalFare: payment.rideId.finalFare,
        }
      : null;

  const associatedBusBooking =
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
    amount: payment.amount,
    amountPaise: payment.amountPaise ?? Math.round((payment.amount || 0) * 100),
    currency: payment.currency || CURRENCY,
    method: payment.method,
    gateway: payment.gateway || 'none',
    status: payment.status,
    refundStatus: payment.refundStatus || 'none',
    razorpayOrderId: payment.razorpayOrderId || null,
    razorpayPaymentId: payment.razorpayPaymentId || null,
    razorpayRefundId: payment.razorpayRefundId || null,
    transactionRef: payment.transactionRef || null,
    failureReason: payment.failureReason || null,
    gatewayVerified,
    isDemo: isQrDemo,
    verificationSource,
    payer: formatRedactedPerson(payment.payerId),
    ride: associatedRide,
    busBooking: associatedBusBooking,
    timestamps: {
      createdAt: payment.createdAt,
      paidAt: payment.paidAt || null,
      refundedAt: payment.refundedAt || null,
    },
  };
}

async function listAdminPayments({ status, method, bookingType, search, page = 1, limit = 10 }) {
  const filter = {};
  if (status) filter.status = status;
  if (method) filter.method = method;
  if (bookingType) filter.bookingType = bookingType;

  if (search) {
    const orClauses = [];
    if (mongoose.isValidObjectId(search)) {
      const objId = new mongoose.Types.ObjectId(search);
      orClauses.push({ _id: objId }, { rideId: objId }, { busBookingId: objId });
    }
    const regex = new RegExp(escapeRegex(search), 'i');
    orClauses.push(
      { transactionRef: regex },
      { razorpayOrderId: regex },
      { razorpayPaymentId: regex },
      { razorpayRefundId: regex }
    );

    const [matchedUsers, matchedBookings] = await Promise.all([
      searchMatchingUserIds(search),
      BusBooking.find({ bookingCode: regex }).select('_id'),
    ]);

    if (matchedUsers.length > 0) {
      orClauses.push({ payerId: { $in: matchedUsers } });
    }
    if (matchedBookings.length > 0) {
      orClauses.push({ busBookingId: { $in: matchedBookings.map((b) => b._id) } });
    }

    filter.$or = orClauses;
  }

  const skip = (page - 1) * limit;
  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate('payerId', 'name email phone')
      .populate('rideId', 'status vehicleType estimatedFare finalFare')
      .populate('busBookingId', 'bookingCode status totalAmount seatNumbers')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  return {
    payments: payments.map(formatAdminPayment),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getAdminPaymentDetails(paymentId) {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new AppError('Invalid payment ID', 400);
  }

  const payment = await Payment.findById(paymentId)
    .populate('payerId', 'name email phone')
    .populate('rideId', 'status vehicleType estimatedFare finalFare')
    .populate('busBookingId', 'bookingCode status totalAmount seatNumbers');

  if (!payment) {
    throw new AppError('Payment record not found', 404);
  }

  return { payment: formatAdminPayment(payment) };
}

/* ================================
 * 4. PLATFORM ANALYTICS / OVERVIEW
 * ================================ */

async function getAdminPlatformAnalytics() {
  const [
    userGroups,
    pendingDrivers,
    verifiedDrivers,
    pendingOperators,
    verifiedOperators,
    rideGroups,
    bookingGroups,
    totalVehicles,
    activeVehicles,
    totalBuses,
    activeBuses,
    totalSchedules,
    activeSchedules,
    paymentGroups,
  ] = await Promise.all([
    User.aggregate([
      { $group: { _id: { role: '$role', isActive: '$isActive' }, count: { $sum: 1 } } },
    ]),
    DriverProfile.countDocuments({ verificationStatus: VERIFICATION_STATUS.PENDING }),
    DriverProfile.countDocuments({ verificationStatus: VERIFICATION_STATUS.VERIFIED }),
    BusOperator.countDocuments({ verificationStatus: VERIFICATION_STATUS.PENDING }),
    BusOperator.countDocuments({ verificationStatus: VERIFICATION_STATUS.VERIFIED }),
    Ride.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          estimatedFareTotal: { $sum: '$estimatedFare' },
          finalFareTotal: { $sum: { $ifNull: ['$finalFare', 0] } },
        },
      },
    ]),
    BusBooking.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          bookingValueTotal: { $sum: '$totalAmount' },
        },
      },
    ]),
    Vehicle.countDocuments(),
    Vehicle.countDocuments({ isActive: true }),
    Bus.countDocuments(),
    Bus.countDocuments({ isActive: true }),
    Schedule.countDocuments(),
    Schedule.countDocuments({
      status: {
        $in: [SCHEDULE_STATUS.SCHEDULED, SCHEDULE_STATUS.BOARDING, SCHEDULE_STATUS.DEPARTED],
      },
    }),
    Payment.aggregate([
      {
        $group: {
          _id: {
            status: '$status',
            method: '$method',
            gatewayVerified: '$gatewayVerified',
          },
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' },
        },
      },
    ]),
  ]);

  const usersByRole = {
    [ROLES.RIDER]: 0,
    [ROLES.DRIVER]: 0,
    [ROLES.BUS_OPERATOR]: 0,
    [ROLES.ADMIN]: 0,
  };
  let totalUsers = 0;
  let activeUsers = 0;

  for (const row of userGroups) {
    const role = row._id?.role;
    const count = row.count || 0;
    totalUsers += count;
    if (row._id?.isActive) activeUsers += count;
    if (role in usersByRole) usersByRole[role] += count;
  }

  const ridesByStatus = {};
  for (const st of Object.values(RIDE_STATUS)) ridesByStatus[st] = 0;
  let totalRides = 0;
  let completedRideFareValue = 0;

  for (const row of rideGroups) {
    const st = row._id;
    const count = row.count || 0;
    totalRides += count;
    if (st in ridesByStatus) ridesByStatus[st] = count;
    if (st === RIDE_STATUS.COMPLETED) {
      completedRideFareValue = Number(
        (row.finalFareTotal > 0 ? row.finalFareTotal : row.estimatedFareTotal || 0).toFixed(2)
      );
    }
  }

  const bookingsByStatus = {};
  for (const st of Object.values(BUS_BOOKING_STATUS)) bookingsByStatus[st] = 0;
  let totalBusBookings = 0;
  let confirmedBookingValue = 0;

  for (const row of bookingGroups) {
    const st = row._id;
    const count = row.count || 0;
    totalBusBookings += count;
    if (st in bookingsByStatus) bookingsByStatus[st] = count;
    if (st === BUS_BOOKING_STATUS.CONFIRMED || st === BUS_BOOKING_STATUS.COMPLETED) {
      confirmedBookingValue += row.bookingValueTotal || 0;
    }
  }
  confirmedBookingValue = Number(confirmedBookingValue.toFixed(2));

  const paymentsByStatus = {};
  for (const st of Object.values(PAYMENT_STATUS)) {
    paymentsByStatus[st] = { count: 0, amount: 0 };
  }

  let totalPaymentRecords = 0;
  let simulatedPaidAmount = 0;
  let qrDemoPaidAmount = 0;
  let cashRecordedPaidAmount = 0;
  let razorpayPaidAmount = 0;

  for (const row of paymentGroups) {
    const st = row._id?.status;
    const method = row._id?.method;
    const gatewayVerified = Boolean(row._id?.gatewayVerified);
    const count = row.count || 0;
    const amount = row.totalAmount || 0;
    totalPaymentRecords += count;

    if (st in paymentsByStatus) {
      paymentsByStatus[st].count += count;
      paymentsByStatus[st].amount = Number((paymentsByStatus[st].amount + amount).toFixed(2));
    }

    if (st === PAYMENT_STATUS.PAID) {
      if (method === PAYMENT_METHODS.RAZORPAY && gatewayVerified) razorpayPaidAmount += amount;
      else if (method === PAYMENT_METHODS.SIMULATED_ONLINE) simulatedPaidAmount += amount;
      else if (method === PAYMENT_METHODS.CASH) cashRecordedPaidAmount += amount;
    } else if (st === PAYMENT_STATUS.SIMULATED_PAID) {
      // Demo QR settlements are reported separately and never included in real revenue
      qrDemoPaidAmount += amount;
    }
  }

  return {
    currency: CURRENCY,
    users: {
      total: totalUsers,
      active: activeUsers,
      inactive: Math.max(0, totalUsers - activeUsers),
      byRole: usersByRole,
    },
    applications: {
      pendingDrivers,
      verifiedDrivers,
      pendingOperators,
      verifiedOperators,
    },
    rides: {
      total: totalRides,
      byStatus: ridesByStatus,
      completedRideFareValue,
    },
    busBookings: {
      total: totalBusBookings,
      byStatus: bookingsByStatus,
      confirmedBookingValue, // Booking value ONLY — NOT verified payment revenue
    },
    fleet: {
      totalVehicles,
      activeVehicles,
      totalBuses,
      activeBuses,
      totalSchedules,
      activeSchedules,
    },
    payments: {
      totalRecords: totalPaymentRecords,
      byStatus: paymentsByStatus,
      simulatedPaidAmount: Number(simulatedPaidAmount.toFixed(2)),
      qrDemoPaidAmount: Number(qrDemoPaidAmount.toFixed(2)),
      cashRecordedPaidAmount: Number(cashRecordedPaidAmount.toFixed(2)),
      pendingPaymentAmount: paymentsByStatus[PAYMENT_STATUS.PENDING].amount,
      refundedAmount: paymentsByStatus[PAYMENT_STATUS.REFUNDED].amount,
      gatewayVerifiedAmount: Number(razorpayPaidAmount.toFixed(2)),
    },
  };
}

module.exports = {
  listAdminRides,
  getAdminRideDetails,
  listAdminBusBookings,
  getAdminBusBookingDetails,
  listAdminPayments,
  getAdminPaymentDetails,
  getAdminPlatformAnalytics,
};
