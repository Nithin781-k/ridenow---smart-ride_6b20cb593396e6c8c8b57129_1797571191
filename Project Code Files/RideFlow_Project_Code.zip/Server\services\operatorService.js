const mongoose = require('mongoose');
const BusOperator = require('../models/BusOperator');
const DriverProfile = require('../models/DriverProfile');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const Schedule = require('../models/Schedule');
const BusBooking = require('../models/BusBooking');
const Payment = require('../models/Payment');
const AppError = require('../utils/AppError');
const {
  BUS_BOOKING_STATUS,
  CURRENCY,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  ROLES,
  VERIFICATION_STATUS,
  SCHEDULE_STATUS,
} = require('../config/constants');

function maskLicenseNumber(license) {
  if (!license || license.length <= 4) return '****';
  return `${'*'.repeat(license.length - 4)}${license.slice(-4)}`;
}

/**
 * Formats a BusOperator document into a safe API response object.
 */
function formatSafeBusOperator(operator) {
  if (!operator) return null;
  return {
    id: operator._id,
    userId: operator.userId,
    companyName: operator.companyName,
    licenseNumberMasked: maskLicenseNumber(operator.licenseNumber),
    contactPhone: operator.contactPhone,
    contactEmail: operator.contactEmail,
    verificationStatus: operator.verificationStatus,
    rejectionReason: operator.rejectionReason,
    verifiedAt: operator.verifiedAt,
    isActive: operator.isActive,
    createdAt: operator.createdAt,
    updatedAt: operator.updatedAt,
  };
}

/**
 * Submits (or resubmits after rejection) a Bus Operator onboarding application for an active rider.
 */
async function applyAsBusOperator(
  user,
  { companyName, licenseNumber, contactPhone, contactEmail }
) {
  if (!user || !user.isActive) {
    throw new AppError('Active user account is required', 403);
  }

  if (user.role !== ROLES.RIDER) {
    throw new AppError('Only active rider accounts can apply as a bus operator', 403);
  }

  const [existingProfile, activeDriverApp] = await Promise.all([
    BusOperator.findOne({ userId: user._id }),
    DriverProfile.findOne({
      userId: user._id,
      verificationStatus: { $in: [VERIFICATION_STATUS.PENDING, VERIFICATION_STATUS.VERIFIED] },
    }).select('_id verificationStatus'),
  ]);

  if (activeDriverApp) {
    throw new AppError(
      'You already have an active or pending driver application on this account',
      409
    );
  }

  if (existingProfile && existingProfile.verificationStatus !== VERIFICATION_STATUS.REJECTED) {
    throw new AppError('You have already submitted a bus operator application', 409);
  }

  const excludeSelf = existingProfile ? { _id: { $ne: existingProfile._id } } : {};
  const duplicateLicense = await BusOperator.findOne({ licenseNumber, ...excludeSelf });

  if (duplicateLicense) {
    throw new AppError('A bus operator application with this license number already exists', 409);
  }

  let createdOperator;
  try {
    if (existingProfile) {
      existingProfile.companyName = companyName;
      existingProfile.licenseNumber = licenseNumber;
      existingProfile.contactPhone = contactPhone;
      existingProfile.contactEmail = contactEmail;
      existingProfile.verificationStatus = VERIFICATION_STATUS.PENDING;
      existingProfile.rejectionReason = null;
      existingProfile.verifiedAt = null;
      existingProfile.verifiedBy = null;
      existingProfile.isActive = true;
      createdOperator = await existingProfile.save();
    } else {
      createdOperator = await BusOperator.create({
        userId: user._id,
        companyName,
        licenseNumber,
        contactPhone,
        contactEmail,
        verificationStatus: VERIFICATION_STATUS.PENDING,
        isActive: true,
      });
    }
  } catch (error) {
    // Handle concurrent duplicate submissions hitting unique MongoDB indexes
    if (error && error.code === 11000) {
      const conflictField = Object.keys(error.keyPattern || {})[0];
      if (conflictField === 'userId') {
        throw new AppError('You have already submitted a bus operator application', 409);
      }
      if (conflictField === 'licenseNumber') {
        throw new AppError(
          'A bus operator application with this license number already exists',
          409
        );
      }
      throw new AppError('Bus operator application conflicts with an existing record', 409);
    }
    throw error;
  }

  return formatSafeBusOperator(createdOperator);
}

/**
 * Retrieves the authenticated user's BusOperator application/profile if present.
 */
async function getMyOperatorProfile(userId) {
  const operator = await BusOperator.findOne({ userId });
  return {
    operator: formatSafeBusOperator(operator),
  };
}

/**
 * Retrieves live fleet, route, and schedule counts for a verified bus operator.
 */
async function getOperatorDashboardSummary(busOperator) {
  const operatorId = busOperator._id;

  const [totalBuses, activeBuses, totalRoutes, activeRoutes, totalSchedules, activeSchedules] =
    await Promise.all([
      Bus.countDocuments({ operatorId }),
      Bus.countDocuments({ operatorId, isActive: true }),
      Route.countDocuments({ operatorId }),
      Route.countDocuments({ operatorId, isActive: true }),
      Schedule.countDocuments({ operatorId }),
      Schedule.countDocuments({
        operatorId,
        status: {
          $in: [
            SCHEDULE_STATUS.SCHEDULED,
            SCHEDULE_STATUS.BOARDING,
            SCHEDULE_STATUS.DEPARTED,
          ],
        },
      }),
    ]);

  return {
    operator: formatSafeBusOperator(busOperator),
    stats: {
      totalBuses,
      activeBuses,
      totalRoutes,
      activeRoutes,
      totalSchedules,
      activeSchedules,
    },
  };
}

/**
 * Computes live fleet, occupancy, booking, top-route, and separated financial metrics for the authenticated operator.
 */
async function getOperatorPerformanceMetrics(busOperator) {
  const operatorId = busOperator._id;
  const operatorObjectId = new mongoose.Types.ObjectId(String(operatorId));

  const [
    summary,
    scheduleGroups,
    bookingGroups,
    scheduleBookingGroups,
    operatorBookingDocs,
  ] = await Promise.all([
    getOperatorDashboardSummary(busOperator),
    Schedule.aggregate([
      { $match: { operatorId: operatorObjectId } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalSeatsSum: { $sum: '$totalSeats' },
        },
      },
    ]),
    BusBooking.aggregate([
      { $match: { operatorId: operatorObjectId } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          seatsCount: { $sum: { $size: { $ifNull: ['$seatNumbers', []] } } },
          amountTotal: { $sum: '$totalAmount' },
        },
      },
    ]),
    BusBooking.aggregate([
      {
        $match: {
          operatorId: operatorObjectId,
          status: { $in: [BUS_BOOKING_STATUS.CONFIRMED, BUS_BOOKING_STATUS.COMPLETED] },
        },
      },
      {
        $group: {
          _id: '$scheduleId',
          bookingsCount: { $sum: 1 },
          seatsSold: { $sum: { $size: { $ifNull: ['$seatNumbers', []] } } },
          bookingValue: { $sum: '$totalAmount' },
        },
      },
    ]),
    BusBooking.find({ operatorId }).select('_id'),
  ]);

  const bookingIds = operatorBookingDocs.map((b) => b._id);
  const paymentGroups =
    bookingIds.length > 0
      ? await Payment.aggregate([
          {
            $match: {
              bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
              busBookingId: { $in: bookingIds },
            },
          },
          {
            $group: {
              _id: {
                status: '$status',
                method: '$method',
                gatewayVerified: '$gatewayVerified',
              },
              count: { $sum: 1 },
              amountTotal: { $sum: '$amount' },
            },
          },
        ])
      : [];

  let totalScheduledSeats = 0;
  let completedSchedules = 0;
  let cancelledSchedules = 0;

  for (const row of scheduleGroups) {
    const st = row._id;
    const cnt = row.count || 0;
    if (st !== SCHEDULE_STATUS.CANCELLED) {
      totalScheduledSeats += row.totalSeatsSum || 0;
    } else {
      cancelledSchedules += cnt;
    }
    if (st === SCHEDULE_STATUS.COMPLETED) {
      completedSchedules += cnt;
    }
  }

  const bookingCounts = {
    total: 0,
    confirmed: 0,
    completed: 0,
    pendingPayment: 0,
    cancelled: 0,
    expired: 0,
  };
  let confirmedSeats = 0;
  let confirmedBookingValue = 0;

  for (const row of bookingGroups) {
    const st = row._id;
    const cnt = row.count || 0;
    bookingCounts.total += cnt;

    if (st === BUS_BOOKING_STATUS.CONFIRMED) {
      bookingCounts.confirmed += cnt;
      confirmedSeats += row.seatsCount || 0;
      confirmedBookingValue += row.amountTotal || 0;
    } else if (st === BUS_BOOKING_STATUS.COMPLETED) {
      bookingCounts.completed += cnt;
      confirmedSeats += row.seatsCount || 0;
      confirmedBookingValue += row.amountTotal || 0;
    } else if (st === BUS_BOOKING_STATUS.PENDING_PAYMENT) {
      bookingCounts.pendingPayment += cnt;
    } else if (st === BUS_BOOKING_STATUS.CANCELLED) {
      bookingCounts.cancelled += cnt;
    } else if (st === BUS_BOOKING_STATUS.EXPIRED) {
      bookingCounts.expired += cnt;
    }
  }

  let cashRecordedPaidAmount = 0;
  let simulatedPaidAmount = 0;
  let razorpayPaidAmount = 0;
  let pendingPaymentAmount = 0;
  let refundedAmount = 0;

  for (const row of paymentGroups) {
    const st = row._id?.status;
    const method = row._id?.method;
    const gatewayVerified = Boolean(row._id?.gatewayVerified);
    const amt = row.amountTotal || 0;
    if (st === PAYMENT_STATUS.PAID) {
      if (method === PAYMENT_METHODS.RAZORPAY && gatewayVerified) razorpayPaidAmount += amt;
      else if (method === PAYMENT_METHODS.CASH) cashRecordedPaidAmount += amt;
      else if (method === PAYMENT_METHODS.SIMULATED_ONLINE) simulatedPaidAmount += amt;
    } else if (st === PAYMENT_STATUS.PENDING) {
      pendingPaymentAmount += amt;
    } else if (st === PAYMENT_STATUS.REFUNDED) {
      refundedAmount += amt;
    }
  }

  // Group confirmed booking volume by route for top routes without exposing passenger PII
  let topRoutes = [];
  if (scheduleBookingGroups.length > 0) {
    const scheduleIds = scheduleBookingGroups.map((s) => s._id).filter(Boolean);
    const schedulesWithRoutes = await Schedule.find({
      _id: { $in: scheduleIds },
      operatorId,
    }).populate('routeId', 'originCity destinationCity');

    const scheduleMap = new Map(schedulesWithRoutes.map((s) => [String(s._id), s]));
    const routeStats = new Map();

    for (const grp of scheduleBookingGroups) {
      const sched = scheduleMap.get(String(grp._id));
      const route = sched?.routeId;
      if (!route || typeof route !== 'object' || !route.originCity) continue;

      const rId = String(route._id);
      if (!routeStats.has(rId)) {
        routeStats.set(rId, {
          routeId: route._id,
          originCity: route.originCity,
          destinationCity: route.destinationCity,
          bookingsCount: 0,
          confirmedSeats: 0,
          bookingValue: 0,
        });
      }
      const entry = routeStats.get(rId);
      entry.bookingsCount += grp.bookingsCount || 0;
      entry.confirmedSeats += grp.seatsSold || 0;
      entry.bookingValue = Number((entry.bookingValue + (grp.bookingValue || 0)).toFixed(2));
    }

    topRoutes = [...routeStats.values()]
      .sort((a, b) => b.confirmedSeats - a.confirmedSeats || b.bookingValue - a.bookingValue)
      .slice(0, 5);
  }

  const occupancyRatePercent =
    totalScheduledSeats > 0
      ? Number(Math.min(100, (confirmedSeats / totalScheduledSeats) * 100).toFixed(1))
      : 0;

  return {
    currency: CURRENCY,
    fleet: {
      ...summary.stats,
      completedSchedules,
      cancelledSchedules,
    },
    bookings: bookingCounts,
    occupancy: {
      totalScheduledSeats,
      confirmedSeats,
      occupancyRatePercent,
    },
    financials: {
      confirmedBookingValue: Number(confirmedBookingValue.toFixed(2)),
      cashRecordedPaidAmount: Number(cashRecordedPaidAmount.toFixed(2)),
      simulatedPaidAmount: Number(simulatedPaidAmount.toFixed(2)),
      pendingPaymentAmount: Number(pendingPaymentAmount.toFixed(2)),
      refundedAmount: Number(refundedAmount.toFixed(2)),
      gatewayVerifiedAmount: Number(razorpayPaidAmount.toFixed(2)),
    },
    topRoutes,
  };
}

module.exports = {
  formatSafeBusOperator,
  applyAsBusOperator,
  getMyOperatorProfile,
  getOperatorDashboardSummary,
  getOperatorPerformanceMetrics,
};
