const {
  ETA_AVERAGE_SPEED_KMH,
  ETA_ROAD_DETOUR_FACTOR,
  LOCATION_MAX_AGE_MS,
} = require('../config/constants');
const { calculateHaversineDistanceKm } = require('../services/fareService');

function isValidCoord(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Extracts { lat, lng, updatedAt } cleanly from DriverProfile coordinates.
 */
function extractDriverCoordinates(driverProfile) {
  const coords = driverProfile?.currentLocation?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return null;
  const [lng, lat] = coords;
  if (!isValidCoord(lat, lng)) return null;
  return {
    lat,
    lng,
    heading: driverProfile.locationHeading ?? null,
    updatedAt: driverProfile.locationUpdatedAt || null,
  };
}

/**
 * Computes an approximate pickup ETA from straight-line Haversine distance and configurable vehicle speeds.
 * Never claims road-navigation accuracy; marks missing or stale driver coordinates clearly.
 */
function calculateApproximatePickupEta({
  driverLocation,
  pickupLocation,
  vehicleType,
  now = new Date(),
  maxAgeMs = LOCATION_MAX_AGE_MS,
}) {
  const disclaimer =
    'Approximate pickup ETA estimated from straight-line distance (not live road navigation).';

  if (
    !pickupLocation ||
    !isValidCoord(pickupLocation.lat, pickupLocation.lng)
  ) {
    return {
      status: 'unavailable',
      isApproximate: true,
      method: 'haversine_detour_heuristic',
      disclaimer,
      straightLineDistanceKm: null,
      estimatedMinutes: null,
      locationAgeSeconds: null,
      driverLocation: null,
    };
  }

  if (!driverLocation || !isValidCoord(driverLocation.lat, driverLocation.lng)) {
    return {
      status: 'waiting_for_location',
      isApproximate: true,
      method: 'haversine_detour_heuristic',
      disclaimer,
      straightLineDistanceKm: null,
      estimatedMinutes: null,
      locationAgeSeconds: null,
      driverLocation: null,
    };
  }

  const updatedAtMs = driverLocation.updatedAt ? new Date(driverLocation.updatedAt).getTime() : NaN;
  const ageMs = Number.isFinite(updatedAtMs) ? Math.max(0, now.getTime() - updatedAtMs) : Infinity;
  const locationAgeSeconds = Number.isFinite(ageMs) ? Math.round(ageMs / 1000) : null;

  if (!Number.isFinite(ageMs) || ageMs > maxAgeMs) {
    return {
      status: 'stale',
      isApproximate: true,
      method: 'haversine_detour_heuristic',
      disclaimer,
      straightLineDistanceKm: null,
      estimatedMinutes: null,
      locationAgeSeconds,
      driverLocation: {
        lat: driverLocation.lat,
        lng: driverLocation.lng,
        heading: driverLocation.heading ?? null,
        updatedAt: driverLocation.updatedAt || null,
      },
    };
  }

  const straightLineDistanceKm = calculateHaversineDistanceKm(
    { lat: driverLocation.lat, lng: driverLocation.lng },
    { lat: pickupLocation.lat, lng: pickupLocation.lng }
  );

  const speedKmh = ETA_AVERAGE_SPEED_KMH[vehicleType] || 24;
  const estimatedHours = (straightLineDistanceKm * ETA_ROAD_DETOUR_FACTOR) / speedKmh;
  const estimatedMinutes = Math.max(1, Math.round(estimatedHours * 60));

  return {
    status: 'available',
    isApproximate: true,
    method: 'haversine_detour_heuristic',
    disclaimer,
    straightLineDistanceKm,
    estimatedMinutes,
    locationAgeSeconds,
    driverLocation: {
      lat: driverLocation.lat,
      lng: driverLocation.lng,
      heading: driverLocation.heading ?? null,
      updatedAt: driverLocation.updatedAt || null,
    },
  };
}

module.exports = {
  isValidCoord,
  extractDriverCoordinates,
  calculateApproximatePickupEta,
};
