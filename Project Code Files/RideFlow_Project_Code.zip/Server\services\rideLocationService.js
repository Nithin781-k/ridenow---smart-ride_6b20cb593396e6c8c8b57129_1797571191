const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const DriverProfile = require('../models/DriverProfile');
const AppError = require('../utils/AppError');
const {
  LOCATION_FUTURE_SKEW_MS,
  LOCATION_MAX_AGE_MS,
  LOCATION_THROTTLE_MS,
  RIDE_STATUS,
  VERIFICATION_STATUS,
} = require('../config/constants');
const { driverLocationUpdateSchema } = require('../utils/validators');
const {
  calculateApproximatePickupEta,
  extractDriverCoordinates,
} = require('../utils/eta');
const { emitDriverLocationAndEta, terminateRideRoom } = require('./socketService');

const ACTIVE_LOCATION_STATUSES = [
  RIDE_STATUS.ACCEPTED,
  RIDE_STATUS.ARRIVED,
  RIDE_STATUS.IN_PROGRESS,
];

// In-memory per-driver throttle map so high-frequency pings cannot overwhelm MongoDB/sockets
const lastLocationPingByDriver = new Map();

function clearDriverLocationThrottle(driverUserId) {
  if (driverUserId) {
    lastLocationPingByDriver.delete(String(driverUserId));
  }
}

/**
 * Removes transient GPS coordinates from DriverProfile once a ride ends so location is not retained.
 */
async function clearDriverLiveLocation(driverUserId) {
  if (!driverUserId) return;
  clearDriverLocationThrottle(driverUserId);

  if (
    mongoose.connection.readyState !== 1 &&
    DriverProfile.updateOne === mongoose.Model.updateOne
  ) {
    return;
  }

  await DriverProfile.updateOne(
    { userId: driverUserId },
    {
      $unset: { currentLocation: 1 },
      $set: { locationHeading: null, locationUpdatedAt: null },
    }
  );
}

function buildActiveRideEtaSnapshot(ride, driverLocation, now = new Date()) {
  if (!ride) return null;
  if (ride.status === RIDE_STATUS.IN_PROGRESS) {
    return {
      status: 'in_progress',
      isApproximate: true,
      method: 'trip_in_progress',
      disclaimer: 'Trip is currently in progress toward the destination.',
      straightLineDistanceKm: null,
      estimatedMinutes: null,
      locationAgeSeconds: driverLocation?.updatedAt
        ? Math.max(0, Math.round((now.getTime() - new Date(driverLocation.updatedAt).getTime()) / 1000))
        : null,
      driverLocation: driverLocation || null,
    };
  }

  return calculateApproximatePickupEta({
    driverLocation,
    pickupLocation: ride.pickupLocation,
    vehicleType: ride.vehicleType,
    now,
  });
}

/**
 * Validates, throttles, stores (latest point only), and broadcasts live driver coordinates for an active ride.
 */
async function updateActiveRideDriverLocation(driverUserId, rawPayload, { skipThrottle = false } = {}) {
  const parsed = driverLocationUpdateSchema.safeParse(rawPayload);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new AppError('Invalid location payload', 400, details);
  }

  const { rideId, lat, lng, heading = null, recordedAt } = parsed.data;
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const now = new Date();
  let effectiveUpdatedAt = now;
  if (recordedAt !== undefined) {
    const parsedTime = new Date(recordedAt);
    if (Number.isNaN(parsedTime.getTime())) {
      throw new AppError('Invalid location timestamp', 400);
    }
    const ageMs = now.getTime() - parsedTime.getTime();
    if (ageMs > LOCATION_MAX_AGE_MS) {
      throw new AppError('Location update rejected because timestamp is stale', 400);
    }
    if (parsedTime.getTime() - now.getTime() > LOCATION_FUTURE_SKEW_MS) {
      throw new AppError('Location timestamp cannot be far in the future', 400);
    }
    effectiveUpdatedAt = parsedTime;
  }

  const driverKey = String(driverUserId);
  if (!skipThrottle) {
    const lastPing = lastLocationPingByDriver.get(driverKey) || 0;
    if (now.getTime() - lastPing < LOCATION_THROTTLE_MS) {
      throw new AppError(
        `Location updates are limited to once every ${Math.ceil(LOCATION_THROTTLE_MS / 1000)} seconds`,
        429
      );
    }
  }

  const ride = await Ride.findById(rideId).select('driverId status pickupLocation vehicleType');
  if (!ride) {
    throw new AppError('Ride not found', 404);
  }

  if (!ride.driverId || String(ride.driverId) !== String(driverUserId)) {
    throw new AppError('Only the assigned driver can update location for this ride', 403);
  }

  if (!ACTIVE_LOCATION_STATUSES.includes(ride.status)) {
    throw new AppError(
      `Location sharing is disabled when ride status is "${ride.status}"`,
      409
    );
  }

  const updatedProfile = await DriverProfile.findOneAndUpdate(
    { userId: driverUserId, verificationStatus: VERIFICATION_STATUS.VERIFIED },
    {
      $set: {
        currentLocation: { type: 'Point', coordinates: [lng, lat] },
        locationHeading: heading ?? null,
        locationUpdatedAt: effectiveUpdatedAt,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updatedProfile) {
    throw new AppError('Verified driver profile not found', 403);
  }

  // Re-verify ride stayed active across DriverProfile write to eliminate cancellation race leaks
  const activeCheckQuery = Ride.findOne({
    _id: rideId,
    driverId: driverUserId,
    status: { $in: ACTIVE_LOCATION_STATUSES },
  });
  const stillActive =
    typeof activeCheckQuery?.select === 'function'
      ? await activeCheckQuery.select('_id')
      : await activeCheckQuery;

  if (!stillActive) {
    await clearDriverLiveLocation(driverUserId);
    terminateRideRoom(rideId);
    throw new AppError('Location sharing aborted because the ride is no longer active', 409);
  }

  lastLocationPingByDriver.set(driverKey, now.getTime());

  const location = extractDriverCoordinates(updatedProfile) || {
    lat,
    lng,
    heading: heading ?? null,
    updatedAt: effectiveUpdatedAt,
  };
  const eta = buildActiveRideEtaSnapshot(ride, location, now);

  emitDriverLocationAndEta(ride._id, { location, eta });

  return {
    rideId: ride._id,
    location,
    eta,
  };
}

module.exports = {
  ACTIVE_LOCATION_STATUSES,
  clearDriverLocationThrottle,
  clearDriverLiveLocation,
  buildActiveRideEtaSnapshot,
  updateActiveRideDriverLocation,
};
