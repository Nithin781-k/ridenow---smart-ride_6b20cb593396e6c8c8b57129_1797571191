const mongoose = require('mongoose');
const DriverProfile = require('../models/DriverProfile');
const BusOperator = require('../models/BusOperator');
const Vehicle = require('../models/Vehicle');
const Ride = require('../models/Ride');
const Payment = require('../models/Payment');
const AppError = require('../utils/AppError');
const {
  CURRENCY,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  RIDE_STATUS,
  ROLES,
  VERIFICATION_STATUS,
} = require('../config/constants');

function maskLicenseNumber(license) {
  if (!license || license.length <= 4) return '****';
  return `${'*'.repeat(license.length - 4)}${license.slice(-4)}`;
}

function formatSafeDriverProfile(profile) {
  if (!profile) return null;
  return {
    id: profile._id,
    userId: profile.userId,
    licenseNumberMasked: maskLicenseNumber(profile.licenseNumber),
    licenseExpiry: profile.licenseExpiry,
    verificationStatus: profile.verificationStatus,
    rejectionReason: profile.rejectionReason,
    verifiedAt: profile.verifiedAt,
    isAvailable: profile.isAvailable,
    ratingAverage: profile.ratingAverage,
    ratingCount: profile.ratingCount || 0,
    totalCompletedRides: profile.totalCompletedRides,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

function formatSafeVehicle(vehicle) {
  if (!vehicle) return null;
  return {
    id: vehicle._id,
    driverProfileId: vehicle.driverProfileId,
    driverUserId: vehicle.driverUserId,
    vehicleType: vehicle.vehicleType,
    make: vehicle.make,
    model: vehicle.model,
    color: vehicle.color,
    plateNumber: vehicle.plateNumber,
    seatCapacity: vehicle.seatCapacity,
    isActive: vehicle.isActive,
    createdAt: vehicle.createdAt,
    updatedAt: vehicle.updatedAt,
  };
}

/**
 * Submits (or resubmits after rejection) a driver licence + vehicle application for an active rider.
 */
async function applyAsDriver(user, { licenseNumber, licenseExpiry, vehicle }) {
  if (!user || !user.isActive) {
    throw new AppError('Active user account is required', 403);
  }

  if (user.role !== ROLES.RIDER) {
    throw new AppError('Only active rider accounts can apply to become a driver', 403);
  }

  const [existingProfile, activeOperatorApp] = await Promise.all([
    DriverProfile.findOne({ userId: user._id }),
    BusOperator.findOne({
      userId: user._id,
      verificationStatus: { $in: [VERIFICATION_STATUS.PENDING, VERIFICATION_STATUS.VERIFIED] },
    }).select('_id verificationStatus'),
  ]);

  if (activeOperatorApp) {
    throw new AppError(
      'You already have an active or pending bus operator application on this account',
      409
    );
  }

  if (existingProfile && existingProfile.verificationStatus !== VERIFICATION_STATUS.REJECTED) {
    throw new AppError('You have already submitted a driver application', 409);
  }

  const excludeProfileId = existingProfile ? { _id: { $ne: existingProfile._id } } : {};
  const excludeVehicleByProfile = existingProfile
    ? { driverProfileId: { $ne: existingProfile._id } }
    : {};

  const [duplicateLicense, duplicatePlate] = await Promise.all([
    DriverProfile.findOne({ licenseNumber, ...excludeProfileId }),
    Vehicle.findOne({ plateNumber: vehicle.plateNumber, ...excludeVehicleByProfile }),
  ]);

  if (duplicateLicense) {
    throw new AppError('A driver application with this license number already exists', 409);
  }
  if (duplicatePlate) {
    throw new AppError('A vehicle with this plate number is already registered', 409);
  }

  const session = await mongoose.startSession();
  let createdProfile;
  let createdVehicle;

  try {
    await session.withTransaction(async () => {
      if (existingProfile) {
        existingProfile.licenseNumber = licenseNumber;
        existingProfile.licenseExpiry = licenseExpiry;
        existingProfile.verificationStatus = VERIFICATION_STATUS.PENDING;
        existingProfile.rejectionReason = null;
        existingProfile.verifiedAt = null;
        existingProfile.verifiedBy = null;
        existingProfile.isAvailable = false;
        await existingProfile.save({ session });

        let existingVehicle = await Vehicle.findOne({ driverProfileId: existingProfile._id }).session(
          session
        );
        if (existingVehicle) {
          existingVehicle.vehicleType = vehicle.vehicleType;
          existingVehicle.make = vehicle.make;
          existingVehicle.model = vehicle.model;
          existingVehicle.color = vehicle.color;
          existingVehicle.plateNumber = vehicle.plateNumber;
          existingVehicle.seatCapacity = vehicle.seatCapacity;
          existingVehicle.isActive = true;
          await existingVehicle.save({ session });
        } else {
          const [newVeh] = await Vehicle.create(
            [
              {
                driverProfileId: existingProfile._id,
                driverUserId: user._id,
                vehicleType: vehicle.vehicleType,
                make: vehicle.make,
                model: vehicle.model,
                color: vehicle.color,
                plateNumber: vehicle.plateNumber,
                seatCapacity: vehicle.seatCapacity,
                isActive: true,
              },
            ],
            { session }
          );
          existingVehicle = newVeh;
        }

        createdProfile = existingProfile;
        createdVehicle = existingVehicle;
        return;
      }

      const [profileDoc] = await DriverProfile.create(
        [
          {
            userId: user._id,
            licenseNumber,
            licenseExpiry,
            verificationStatus: VERIFICATION_STATUS.PENDING,
            isAvailable: false,
          },
        ],
        { session }
      );

      const [vehicleDoc] = await Vehicle.create(
        [
          {
            driverProfileId: profileDoc._id,
            driverUserId: user._id,
            vehicleType: vehicle.vehicleType,
            make: vehicle.make,
            model: vehicle.model,
            color: vehicle.color,
            plateNumber: vehicle.plateNumber,
            seatCapacity: vehicle.seatCapacity,
            isActive: true,
          },
        ],
        { session }
      );

      createdProfile = profileDoc;
      createdVehicle = vehicleDoc;
    });
  } finally {
    await session.endSession();
  }

  return {
    profile: formatSafeDriverProfile(createdProfile),
    vehicle: formatSafeVehicle(createdVehicle),
  };
}

/**
 * Returns the authenticated user's driver profile (if any) and vehicles.
 */
async function getMyDriverProfile(userId) {
  const [profile, vehicles] = await Promise.all([
    DriverProfile.findOne({ userId }),
    Vehicle.find({ driverUserId: userId }).sort({ createdAt: -1 }),
  ]);

  return {
    profile: formatSafeDriverProfile(profile),
    vehicles: vehicles.map(formatSafeVehicle),
  };
}

/**
 * Toggles availability for an already-verified driver with an active vehicle.
 */
async function updateDriverAvailability(userId, isAvailable) {
  if (isAvailable) {
    const activeVehicle = await Vehicle.findOne({ driverUserId: userId, isActive: true });
    if (!activeVehicle) {
      throw new AppError('An active registered vehicle is required to go available', 400);
    }
  }

  const updated = await DriverProfile.findOneAndUpdate(
    { userId, verificationStatus: VERIFICATION_STATUS.VERIFIED },
    { $set: { isAvailable } },
    { new: true }
  );

  if (!updated) {
    throw new AppError('Verified driver profile not found', 403);
  }

  return formatSafeDriverProfile(updated);
}

/**
 * Computes performance, completion rate, rating, and fare/payment aggregates strictly for the authenticated driver.
 */
async function getDriverPerformanceMetrics(driverUserId) {
  const driverObjectId = new mongoose.Types.ObjectId(String(driverUserId));

  const [profile, rideGroups, driverRideDocs] = await Promise.all([
    DriverProfile.findOne({ userId: driverUserId }).select(
      'ratingAverage ratingCount totalCompletedRides verificationStatus isAvailable'
    ),
    Ride.aggregate([
      { $match: { driverId: driverObjectId } },
      {
        $group: {
          _id: {
            status: '$status',
            cancelledBy: '$cancelledBy',
            preferredPaymentMethod: '$preferredPaymentMethod',
          },
          count: { $sum: 1 },
          estimatedTotal: { $sum: '$estimatedFare' },
          finalTotal: { $sum: { $ifNull: ['$finalFare', 0] } },
          distanceTotal: { $sum: '$distanceKm' },
        },
      },
    ]),
    Ride.find({ driverId: driverUserId }).select('_id'),
  ]);

  if (!profile) {
    throw new AppError('Driver profile not found', 404);
  }

  const rideIds = driverRideDocs.map((r) => r._id);
  const paymentGroups =
    rideIds.length > 0
      ? await Payment.aggregate([
          {
            $match: {
              bookingType: PAYMENT_BOOKING_TYPES.RIDE,
              rideId: { $in: rideIds },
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

  let totalAssigned = 0;
  let completed = 0;
  let cancelledByDriver = 0;
  let cancelledTotal = 0;
  let active = 0;
  let totalDistanceKm = 0;
  let completedRideFareValue = 0;
  let cashPreferredFareValue = 0;
  let razorpayPreferredFareValue = 0;
  let simulatedOnlinePreferredFareValue = 0;

  for (const row of rideGroups) {
    const st = row._id?.status;
    const cancelledBy = row._id?.cancelledBy;
    const prefMethod = row._id?.preferredPaymentMethod;
    const count = row.count || 0;
    const fareSum = row.finalTotal > 0 ? row.finalTotal : row.estimatedTotal || 0;

    totalAssigned += count;

    if (st === RIDE_STATUS.COMPLETED) {
      completed += count;
      totalDistanceKm += row.distanceTotal || 0;
      completedRideFareValue += fareSum;
      if (prefMethod === PAYMENT_METHODS.CASH) {
        cashPreferredFareValue += fareSum;
      } else if (prefMethod === PAYMENT_METHODS.RAZORPAY) {
        razorpayPreferredFareValue += fareSum;
      } else if (prefMethod === PAYMENT_METHODS.SIMULATED_ONLINE) {
        simulatedOnlinePreferredFareValue += fareSum;
      }
    } else if (st === RIDE_STATUS.CANCELLED) {
      cancelledTotal += count;
      if (cancelledBy === 'driver') {
        cancelledByDriver += count;
      }
    } else if ([RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVED, RIDE_STATUS.IN_PROGRESS].includes(st)) {
      active += count;
    }
  }

  let recordedCashPaidAmount = 0;
  let recordedSimulatedPaidAmount = 0;
  let recordedQrDemoPaidAmount = 0;
  let recordedRazorpayPaidAmount = 0;
  let pendingPaymentAmount = 0;

  for (const row of paymentGroups) {
    const st = row._id?.status;
    const method = row._id?.method;
    const gatewayVerified = Boolean(row._id?.gatewayVerified);
    const amt = row.amountTotal || 0;

    if (st === PAYMENT_STATUS.PAID) {
      if (method === PAYMENT_METHODS.RAZORPAY && gatewayVerified) recordedRazorpayPaidAmount += amt;
      else if (method === PAYMENT_METHODS.CASH) recordedCashPaidAmount += amt;
      else if (method === PAYMENT_METHODS.SIMULATED_ONLINE) recordedSimulatedPaidAmount += amt;
    } else if (st === PAYMENT_STATUS.SIMULATED_PAID) {
      // Demo QR settlements are reported separately and never counted as real cash or gateway earnings
      recordedQrDemoPaidAmount += amt;
    } else if (st === PAYMENT_STATUS.PENDING) {
      pendingPaymentAmount += amt;
    }
  }

  const denominator = completed + cancelledByDriver;
  const completionRatePercent =
    denominator > 0 ? Number(((completed / denominator) * 100).toFixed(1)) : 0;

  return {
    currency: CURRENCY,
    rides: {
      totalAssigned,
      completed,
      cancelledByDriver,
      cancelledTotal,
      active,
      completionRatePercent,
      completionRateBasis: 'completed / (completed + cancelledByDriver)',
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    },
    ratings: {
      ratingAverage: profile.ratingAverage || 0,
      ratingCount: profile.ratingCount || 0,
    },
    earnings: {
      completedRideFareValue: Number(completedRideFareValue.toFixed(2)),
      cashPreferredFareValue: Number(cashPreferredFareValue.toFixed(2)),
      razorpayPreferredFareValue: Number(razorpayPreferredFareValue.toFixed(2)),
      simulatedOnlinePreferredFareValue: Number(simulatedOnlinePreferredFareValue.toFixed(2)),
      recordedCashPaidAmount: Number(recordedCashPaidAmount.toFixed(2)),
      recordedSimulatedPaidAmount: Number(recordedSimulatedPaidAmount.toFixed(2)),
      recordedQrDemoPaidAmount: Number(recordedQrDemoPaidAmount.toFixed(2)),
      pendingPaymentAmount: Number(pendingPaymentAmount.toFixed(2)),
      gatewayVerifiedAmount: Number(recordedRazorpayPaidAmount.toFixed(2)),
    },
  };
}

module.exports = {
  formatSafeDriverProfile,
  formatSafeVehicle,
  applyAsDriver,
  getMyDriverProfile,
  updateDriverAvailability,
  getDriverPerformanceMetrics,
};
