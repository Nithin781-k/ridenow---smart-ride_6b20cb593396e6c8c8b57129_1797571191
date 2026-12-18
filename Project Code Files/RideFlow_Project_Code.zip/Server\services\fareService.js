const AppError = require('../utils/AppError');
const { CURRENCY, FARE_RATES } = require('../config/constants');

const EARTH_RADIUS_KM = 6371;
const MIN_TRIP_DISTANCE_KM = 0.1;

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates great-circle distance in kilometers using the Haversine formula.
 */
function calculateHaversineDistanceKm(pickup, dropoff) {
  const dLat = toRadians(dropoff.lat - pickup.lat);
  const dLng = toRadians(dropoff.lng - pickup.lng);
  const lat1 = toRadians(pickup.lat);
  const lat2 = toRadians(dropoff.lat);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Computes distance and INR fare using configurable vehicle-type rates.
 */
function calculateRideFare({ pickupLocation, dropoffLocation, vehicleType }) {
  const rate = FARE_RATES[vehicleType];
  if (!rate) {
    throw new AppError(`Unsupported vehicle type: ${vehicleType}`, 400);
  }

  const distanceKm = calculateHaversineDistanceKm(pickupLocation, dropoffLocation);
  if (distanceKm < MIN_TRIP_DISTANCE_KM) {
    throw new AppError(
      `Pickup and destination must be at least ${MIN_TRIP_DISTANCE_KM} km apart`,
      400
    );
  }

  const distanceFare = Number((distanceKm * rate.perKmRate).toFixed(2));
  const rawTotal = rate.baseFare + distanceFare;
  const estimatedFare = Number(Math.max(rate.minimumFare, rawTotal).toFixed(2));

  return {
    vehicleType,
    distanceKm,
    estimatedFare,
    currency: CURRENCY,
    fareBreakdown: {
      baseFare: rate.baseFare,
      perKmRate: rate.perKmRate,
      distanceFare,
    },
  };
}

module.exports = {
  calculateHaversineDistanceKm,
  calculateRideFare,
};
