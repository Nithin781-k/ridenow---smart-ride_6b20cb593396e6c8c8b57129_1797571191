const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const Vehicle = require('../models/Vehicle');
const DriverProfile = require('../models/DriverProfile');
const Review = require('../models/Review');
const AppError = require('../utils/AppError');
const {
  CURRENCY,
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
  PAYMENT_BOOKING_TYPES,
  RIDER_CANCELLABLE_RIDE_STATUSES,
  RIDE_STATUS,
} = require('../config/constants');
const { calculateRideFare } = require('./fareService');
const { emitNotificationSafe } = require('./notificationService');
const {
  cancelActiveQrDemoSessionsForRide,
  getLatestPaymentMapForTargets,
} = require('./paymentService');
const {
  emitRideCancelled,
  emitRideStatusUpdate,
  terminateRideRoom,
} = require('./socketService');
const {
  clearDriverLiveLocation,
  buildActiveRideEtaSnapshot,
} = require('./rideLocationService');
const { extractDriverCoordinates } = require('../utils/eta');

const ACTIVE_RIDE_STATUSES = [
  RIDE_STATUS.ACCEPTED,
  RIDE_STATUS.ARRIVED,
  RIDE_STATUS.IN_PROGRESS,
];

const VALID_DRIVER_TRANSITIONS = Object.freeze({
  [RIDE_STATUS.ACCEPTED]: [RIDE_STATUS.ARRIVED, RIDE_STATUS.CANCELLED],
  [RIDE_STATUS.ARRIVED]: [RIDE_STATUS.IN_PROGRESS, RIDE_STATUS.CANCELLED],
  [RIDE_STATUS.IN_PROGRESS]: [RIDE_STATUS.COMPLETED],
});

function formatVehicleSummary(vehicle) {
  if (!vehicle || typeof vehicle !== 'object' || !vehicle.plateNumber) return null;
  return {
    id: vehicle._id,
    vehicleType: vehicle.vehicleType,
    make: vehicle.make,
    model: vehicle.model,
    color: vehicle.color,
    plateNumber: vehicle.plateNumber,
  };
}

function formatSafeRide(ride) {
  const populatedDriver =
    ride.driverId && typeof ride.driverId === 'object' && ride.driverId.name
      ? { id: ride.driverId._id, name: ride.driverId.name }
      : null;

  const driverRating =
    ride.driverId && typeof ride.driverId === 'object' && ride.driverId.ratingAverage !== undefined
      ? {
          ratingAverage: ride.driverId.ratingAverage,
          ratingCount: ride.driverId.ratingCount || 0,
        }
      : null;

  return {
    id: ride._id,
    riderId: ride.riderId,
    driverId: populatedDriver ? populatedDriver.id : ride.driverId,
    driver: populatedDriver ? { ...populatedDriver, ...(driverRating || {}) } : null,
    vehicleId:
      ride.vehicleId && typeof ride.vehicleId === 'object' && ride.vehicleId._id
        ? ride.vehicleId._id
        : ride.vehicleId,
    vehicle: formatVehicleSummary(ride.vehicleId),
    vehicleType: ride.vehicleType,
    pickupLocation: ride.pickupLocation,
    dropoffLocation: ride.dropoffLocation,
    distanceKm: ride.distanceKm,
    fareBreakdown: ride.fareBreakdown,
    estimatedFare: ride.estimatedFare,
    finalFare: ride.finalFare,
    preferredPaymentMethod: ride.preferredPaymentMethod,
    status: ride.status,
    cancelledBy: ride.cancelledBy || null,
    cancellationReason: ride.cancellationReason || null,
    acceptedAt: ride.acceptedAt || null,
    arrivedAt: ride.arrivedAt || null,
    startedAt: ride.startedAt || null,
    completedAt: ride.completedAt || null,
    cancelledAt: ride.cancelledAt || null,
    currency: CURRENCY,
    createdAt: ride.createdAt,
    updatedAt: ride.updatedAt,
  };
}

/**
 * Formats a ride for drivers without exposing rider email, phone, or internal account data.
 */
function formatDriverRide(ride) {
  const riderName =
    ride.riderId && typeof ride.riderId === 'object' && ride.riderId.name
      ? ride.riderId.name
      : null;

  return {
    id: ride._id,
    rider: riderName ? { name: riderName } : null,
    driverId: ride.driverId,
    vehicleId:
      ride.vehicleId && typeof ride.vehicleId === 'object' && ride.vehicleId._id
        ? ride.vehicleId._id
        : ride.vehicleId,
    vehicle: formatVehicleSummary(ride.vehicleId),
    vehicleType: ride.vehicleType,
    pickupLocation: ride.pickupLocation,
    dropoffLocation: ride.dropoffLocation,
    distanceKm: ride.distanceKm,
    fareBreakdown: ride.fareBreakdown,
    estimatedFare: ride.estimatedFare,
    finalFare: ride.finalFare,
    preferredPaymentMethod: ride.preferredPaymentMethod,
    status: ride.status,
    cancelledBy: ride.cancelledBy || null,
    cancellationReason: ride.cancellationReason || null,
    acceptedAt: ride.acceptedAt || null,
    arrivedAt: ride.arrivedAt || null,
    startedAt: ride.startedAt || null,
    completedAt: ride.completedAt || null,
    cancelledAt: ride.cancelledAt || null,
    currency: CURRENCY,
    createdAt: ride.createdAt,
    updatedAt: ride.updatedAt,
  };
}

function estimateRideFare(payload) {
  return calculateRideFare(payload);
}

/**
 * Creates a ride request with backend-recalculated distance & fare and authenticated riderId.
 */
async function createRideRequest(
  riderId,
  { pickupLocation, dropoffLocation, vehicleType, preferredPaymentMethod }
) {
  const fareQuote = calculateRideFare({
    pickupLocation,
    dropoffLocation,
    vehicleType,
  });

  const ride = await Ride.create({
    riderId,
    vehicleType: fareQuote.vehicleType,
    pickupLocation,
    dropoffLocation,
    distanceKm: fareQuote.distanceKm,
    fareBreakdown: fareQuote.fareBreakdown,
    estimatedFare: fareQuote.estimatedFare,
    preferredPaymentMethod,
    status: RIDE_STATUS.REQUESTED,
  });

  return formatSafeRide(ride);
}

/**
 * Returns paginated rides belonging strictly to the authenticated rider, newest first.
 */
async function getRiderRides(riderId, { page = 1, limit = 10 }) {
  const skip = (page - 1) * limit;

  const [rides, total] = await Promise.all([
    Ride.find({ riderId })
      .populate('driverId', 'name')
      .populate('vehicleId', 'vehicleType make model color plateNumber')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Ride.countDocuments({ riderId }),
  ]);

  const rideIds = rides.map((r) => r._id);
  const driverIds = [
    ...new Set(
      rides
        .map((r) => (r.driverId && r.driverId._id ? r.driverId._id : r.driverId))
        .filter(Boolean)
        .map(String)
    ),
  ];

  const canQueryReviews =
    rideIds.length > 0 &&
    (mongoose.connection.readyState === 1 || Review.find !== mongoose.Model.find);
  const canQueryProfiles =
    driverIds.length > 0 &&
    (mongoose.connection.readyState === 1 || DriverProfile.find !== mongoose.Model.find);

  const [reviewDocs, driverProfiles, paymentByRideId] = await Promise.all([
    canQueryReviews
      ? Review.find({ rideId: { $in: rideIds } }).select('rideId rating comment createdAt')
      : Promise.resolve([]),
    canQueryProfiles
      ? DriverProfile.find({ userId: { $in: driverIds } }).select(
          'userId ratingAverage ratingCount currentLocation locationHeading locationUpdatedAt'
        )
      : Promise.resolve([]),
    getLatestPaymentMapForTargets(PAYMENT_BOOKING_TYPES.RIDE, rideIds),
  ]);

  const reviewByRideId = new Map(reviewDocs.map((rev) => [String(rev.rideId), rev]));
  const profileByUserId = new Map(driverProfiles.map((dp) => [String(dp.userId), dp]));

  const formattedRides = rides.map((ride) => {
    const base = formatSafeRide(ride);
    const dId = base.driverId ? String(base.driverId) : null;
    const dp = dId ? profileByUserId.get(dId) : null;
    const rev = reviewByRideId.get(String(ride._id));

    // Only expose live driver coordinates / pickup ETA during active trip states
    const isActiveForEta = ACTIVE_RIDE_STATUSES.includes(base.status);
    const driverLoc = isActiveForEta && dp ? extractDriverCoordinates(dp) : null;
    const pickupEta = isActiveForEta ? buildActiveRideEtaSnapshot(ride, driverLoc) : null;

    return {
      ...base,
      pickupEta,
      payment: paymentByRideId.get(String(ride._id)) || null,
      driver: base.driver
        ? {
            ...base.driver,
            ratingAverage: dp ? dp.ratingAverage || 0 : base.driver.ratingAverage ?? null,
            ratingCount: dp ? dp.ratingCount || 0 : base.driver.ratingCount ?? 0,
          }
        : null,
      review: rev
        ? {
            id: rev._id,
            rating: rev.rating,
            comment: rev.comment || '',
            createdAt: rev.createdAt,
          }
        : null,
    };
  });

  return {
    rides: formattedRides,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Lists open requested rides matching the verified driver's active vehicle types.
 */
async function getAvailableRidesForDriver(driverUserId, { page = 1, limit = 10 }) {
  const activeVehicles = await Vehicle.find({ driverUserId, isActive: true });
  if (activeVehicles.length === 0) {
    throw new AppError('An active registered vehicle is required to view ride requests', 400);
  }

  const allowedVehicleTypes = [...new Set(activeVehicles.map((v) => v.vehicleType))];
  const filter = {
    status: RIDE_STATUS.REQUESTED,
    driverId: null,
    vehicleType: { $in: allowedVehicleTypes },
  };
  const skip = (page - 1) * limit;

  const [rides, total] = await Promise.all([
    Ride.find(filter)
      .populate('riderId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Ride.countDocuments(filter),
  ]);

  return {
    rides: rides.map(formatDriverRide),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Lists rides assigned to the authenticated verified driver, plus any currently active ride.
 */
async function getDriverRides(driverUserId, { page = 1, limit = 10 }) {
  const skip = (page - 1) * limit;

  const [activeRideDoc, rides, total] = await Promise.all([
    Ride.findOne({ driverId: driverUserId, status: { $in: ACTIVE_RIDE_STATUSES } })
      .populate('riderId', 'name')
      .populate('vehicleId', 'vehicleType make model color plateNumber'),
    Ride.find({ driverId: driverUserId })
      .populate('riderId', 'name')
      .populate('vehicleId', 'vehicleType make model color plateNumber')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Ride.countDocuments({ driverId: driverUserId }),
  ]);

  const rideTargetIds = rides.map((r) => r._id);
  if (
    activeRideDoc?._id &&
    !rideTargetIds.some((id) => String(id) === String(activeRideDoc._id))
  ) {
    rideTargetIds.push(activeRideDoc._id);
  }

  const paymentByRideId = await getLatestPaymentMapForTargets(
    PAYMENT_BOOKING_TYPES.RIDE,
    rideTargetIds
  );

  return {
    activeRide: activeRideDoc
      ? {
          ...formatDriverRide(activeRideDoc),
          payment: paymentByRideId.get(String(activeRideDoc._id)) || null,
        }
      : null,
    rides: rides.map((r) => ({
      ...formatDriverRide(r),
      payment: paymentByRideId.get(String(r._id)) || null,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Atomically claims a requested ride for the authenticated verified driver.
 */
async function acceptRideRequest(driverUserId, rideId) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const existingActive = await Ride.findOne({
    driverId: driverUserId,
    status: { $in: ACTIVE_RIDE_STATUSES },
  });
  if (existingActive) {
    throw new AppError('You already have an active ride in progress', 409);
  }

  const [rideMeta, activeVehicles] = await Promise.all([
    Ride.findById(rideId).select('vehicleType status driverId'),
    Vehicle.find({ driverUserId, isActive: true }),
  ]);

  if (!rideMeta) {
    throw new AppError('Ride request not found', 404);
  }

  if (activeVehicles.length === 0) {
    throw new AppError('An active registered vehicle is required to accept rides', 400);
  }

  const matchingVehicle = activeVehicles.find(
    (vehicle) => vehicle.vehicleType === rideMeta.vehicleType
  );
  if (!matchingVehicle) {
    throw new AppError(
      `Your active vehicle does not match this ${rideMeta.vehicleType} ride request`,
      403
    );
  }

  // Atomic conditional update + DB partial unique index (`uniq_active_driver_ride`)
  // ensure at most one driver per ride AND at most one active ride per driver concurrently
  let acceptedRide;
  try {
    acceptedRide = await Ride.findOneAndUpdate(
      {
        _id: rideId,
        status: RIDE_STATUS.REQUESTED,
        driverId: null,
      },
      {
        $set: {
          driverId: driverUserId,
          vehicleId: matchingVehicle._id,
          status: RIDE_STATUS.ACCEPTED,
          acceptedAt: new Date(),
        },
      },
      { new: true }
    )
      .populate('riderId', 'name')
      .populate('vehicleId', 'vehicleType make model color plateNumber');
  } catch (err) {
    if (err && err.code === 11000) {
      throw new AppError('You already have an active ride in progress', 409);
    }
    throw err;
  }

  if (!acceptedRide) {
    throw new AppError('This ride request has already been accepted or is no longer available', 409);
  }

  const rideRecipientId =
    acceptedRide.riderId && acceptedRide.riderId._id
      ? acceptedRide.riderId._id
      : acceptedRide.riderId;
  await emitNotificationSafe({
    recipientId: rideRecipientId,
    type: NOTIFICATION_TYPES.RIDE_ACCEPTED,
    title: 'Driver Accepted Your Ride',
    message: `A verified driver accepted your ${acceptedRide.vehicleType} ride request.`,
    entityType: NOTIFICATION_ENTITY_TYPES.RIDE,
    entityId: acceptedRide._id,
    actionPath: '/rider',
    eventKey: `ride:${String(acceptedRide._id)}:accepted`,
  });

  emitRideStatusUpdate({
    ...formatSafeRide(acceptedRide),
    driver: { id: driverUserId },
  });

  return formatDriverRide(acceptedRide);
}

/**
 * Advances or cancels an assigned ride following valid lifecycle transitions.
 */
async function updateRideStatusByDriver(
  driverUserId,
  rideId,
  { status: nextStatus, cancellationReason }
) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const ride = await Ride.findById(rideId);
  if (!ride) {
    throw new AppError('Ride not found', 404);
  }

  if (!ride.driverId || String(ride.driverId) !== String(driverUserId)) {
    throw new AppError('You are not authorized to update this ride', 403);
  }

  const allowedNext = VALID_DRIVER_TRANSITIONS[ride.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new AppError(
      `Invalid ride status transition from ${ride.status} to ${nextStatus}`,
      400
    );
  }

  const now = new Date();
  const updateSet = { status: nextStatus };

  if (nextStatus === RIDE_STATUS.ARRIVED) {
    updateSet.arrivedAt = now;
  } else if (nextStatus === RIDE_STATUS.IN_PROGRESS) {
    updateSet.startedAt = now;
  } else if (nextStatus === RIDE_STATUS.COMPLETED) {
    updateSet.completedAt = now;
    updateSet.finalFare = ride.estimatedFare;
  } else if (nextStatus === RIDE_STATUS.CANCELLED) {
    updateSet.cancelledAt = now;
    updateSet.cancelledBy = 'driver';
    updateSet.cancellationReason = cancellationReason || 'Cancelled by driver';
  }

  const updatedRide = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      driverId: driverUserId,
      status: ride.status,
    },
    { $set: updateSet },
    { new: true }
  )
    .populate('riderId', 'name')
    .populate('vehicleId', 'vehicleType make model color plateNumber');

  if (!updatedRide) {
    throw new AppError('Ride status changed concurrently; please refresh and try again', 409);
  }

  if (nextStatus === RIDE_STATUS.COMPLETED) {
    await DriverProfile.updateOne(
      { userId: driverUserId },
      { $inc: { totalCompletedRides: 1 } }
    );
  }

  const riderRecipientId =
    updatedRide.riderId && updatedRide.riderId._id
      ? updatedRide.riderId._id
      : updatedRide.riderId;

  if (nextStatus === RIDE_STATUS.COMPLETED) {
    await Promise.all([
      emitNotificationSafe({
        recipientId: riderRecipientId,
        type: NOTIFICATION_TYPES.RIDE_COMPLETED,
        title: 'Ride Completed',
        message: 'Your ride is complete. You can now rate your driver from your Ride History.',
        entityType: NOTIFICATION_ENTITY_TYPES.RIDE,
        entityId: updatedRide._id,
        actionPath: '/rider',
        eventKey: `ride:${String(updatedRide._id)}:completed:rider`,
      }),
      emitNotificationSafe({
        recipientId: driverUserId,
        type: NOTIFICATION_TYPES.RIDE_COMPLETED,
        title: 'Trip Completed',
        message: `Completed ${updatedRide.vehicleType} trip recorded (${updatedRide.distanceKm} km).`,
        entityType: NOTIFICATION_ENTITY_TYPES.RIDE,
        entityId: updatedRide._id,
        actionPath: '/driver',
        eventKey: `ride:${String(updatedRide._id)}:completed:driver`,
      }),
    ]);
  } else {
    const statusLabelMap = {
      [RIDE_STATUS.ARRIVED]: 'Driver Has Arrived',
      [RIDE_STATUS.IN_PROGRESS]: 'Ride Started',
      [RIDE_STATUS.CANCELLED]: 'Ride Cancelled by Driver',
    };
    await emitNotificationSafe({
      recipientId: riderRecipientId,
      type: NOTIFICATION_TYPES.RIDE_STATUS_UPDATED,
      title: statusLabelMap[nextStatus] || 'Ride Status Updated',
      message: `Your ${updatedRide.vehicleType} ride status changed to ${nextStatus.replace('_', ' ')}.`,
      entityType: NOTIFICATION_ENTITY_TYPES.RIDE,
      entityId: updatedRide._id,
      actionPath: '/rider',
      eventKey: `ride:${String(updatedRide._id)}:status:${nextStatus}`,
    });
  }

  const safeDriverPayload = formatDriverRide(updatedRide);
  if (nextStatus === RIDE_STATUS.CANCELLED) {
    await Promise.all([
      clearDriverLiveLocation(driverUserId),
      cancelActiveQrDemoSessionsForRide(updatedRide._id, now),
    ]);
    emitRideCancelled({
      ...safeDriverPayload,
      riderId: riderRecipientId,
      driverId: driverUserId,
    });
  } else {
    emitRideStatusUpdate({
      ...safeDriverPayload,
      riderId: riderRecipientId,
      driverId: driverUserId,
    });
    if (nextStatus === RIDE_STATUS.COMPLETED) {
      await clearDriverLiveLocation(driverUserId);
      terminateRideRoom(updatedRide._id);
    }
  }

  return safeDriverPayload;
}

/**
 * Allows the owning rider to cancel an eligible ride before the trip is in progress.
 * Note: Gateway payments/refunds are deferred; preferredPaymentMethod stays recorded without creating fake refunds.
 */
async function cancelRideByRider(riderId, rideId, { reason = 'Cancelled by rider' } = {}) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const existing = await Ride.findById(rideId);
  if (!existing) {
    throw new AppError('Ride not found', 404);
  }

  if (String(existing.riderId) !== String(riderId)) {
    throw new AppError('You do not have permission to cancel this ride', 403);
  }

  if (!RIDER_CANCELLABLE_RIDE_STATUSES.includes(existing.status)) {
    if (existing.status === RIDE_STATUS.IN_PROGRESS) {
      throw new AppError('Cannot cancel ride after the trip has started', 409);
    }
    throw new AppError(`Cannot cancel a ride with status "${existing.status}"`, 409);
  }

  const now = new Date();
  const cancelledRide = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      riderId,
      status: { $in: RIDER_CANCELLABLE_RIDE_STATUSES },
    },
    {
      $set: {
        status: RIDE_STATUS.CANCELLED,
        cancelledBy: 'rider',
        cancelledAt: now,
        cancellationReason: reason || 'Cancelled by rider',
      },
    },
    { new: true }
  )
    .populate('driverId', 'name')
    .populate('vehicleId', 'vehicleType make model color plateNumber');

  if (!cancelledRide) {
    throw new AppError('Ride status changed concurrently; please refresh and try again', 409);
  }

  const safeRide = formatSafeRide(cancelledRide);
  const assignedDriverId = safeRide.driverId ? String(safeRide.driverId) : null;

  await cancelActiveQrDemoSessionsForRide(safeRide.id, now);

  if (assignedDriverId) {
    await clearDriverLiveLocation(assignedDriverId);
    await emitNotificationSafe({
      recipientId: assignedDriverId,
      type: NOTIFICATION_TYPES.RIDE_CANCELLED,
      title: 'Ride Cancelled by Rider',
      message: `Your assigned ${safeRide.vehicleType} ride was cancelled by the rider.`,
      entityType: NOTIFICATION_ENTITY_TYPES.RIDE,
      entityId: safeRide.id,
      actionPath: '/driver',
      eventKey: `ride:${String(safeRide.id)}:cancelled:driver`,
    });
  }

  emitRideCancelled(safeRide);

  return safeRide;
}

module.exports = {
  formatSafeRide,
  formatDriverRide,
  estimateRideFare,
  createRideRequest,
  getRiderRides,
  getAvailableRidesForDriver,
  getDriverRides,
  acceptRideRequest,
  updateRideStatusByDriver,
  cancelRideByRider,
};
