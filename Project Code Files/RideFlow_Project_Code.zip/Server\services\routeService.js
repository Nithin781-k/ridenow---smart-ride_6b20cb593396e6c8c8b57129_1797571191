const mongoose = require('mongoose');
const Route = require('../models/Route');
const Schedule = require('../models/Schedule');
const AppError = require('../utils/AppError');
const { SCHEDULE_STATUS } = require('../config/constants');

const ACTIVE_SCHEDULE_STATUSES = [
  SCHEDULE_STATUS.SCHEDULED,
  SCHEDULE_STATUS.BOARDING,
  SCHEDULE_STATUS.DEPARTED,
];

function formatSafeRoute(route) {
  if (!route) return null;
  return {
    id: route._id,
    operatorId: route.operatorId,
    originCity: route.originCity,
    destinationCity: route.destinationCity,
    distanceKm: route.distanceKm,
    estimatedDurationMinutes: route.estimatedDurationMinutes,
    boardingPoints: (route.boardingPoints || []).map((stop) => ({
      name: stop.name,
      address: stop.address || '',
      offsetMinutes: stop.offsetMinutes ?? 0,
    })),
    droppingPoints: (route.droppingPoints || []).map((stop) => ({
      name: stop.name,
      address: stop.address || '',
      offsetMinutes: stop.offsetMinutes ?? 0,
    })),
    isActive: route.isActive,
    createdAt: route.createdAt,
    updatedAt: route.updatedAt,
  };
}

async function ensureNoActiveSchedulesForRoute(operatorId, routeId, actionLabel) {
  const existingSchedule = await Schedule.findOne({
    operatorId,
    routeId,
    status: { $in: ACTIVE_SCHEDULE_STATUSES },
  });

  if (existingSchedule) {
    throw new AppError(
      `Cannot ${actionLabel} while upcoming or active schedules reference this route`,
      409
    );
  }
}

async function findOwnedRouteOrThrow(operatorId, routeId) {
  if (!mongoose.isValidObjectId(routeId)) {
    throw new AppError('Invalid route ID', 400);
  }

  const route = await Route.findOne({ _id: routeId, operatorId });
  if (!route) {
    throw new AppError('Route not found', 404);
  }
  return route;
}

async function createRoute(operatorId, payload) {
  const route = await Route.create({
    operatorId,
    originCity: payload.originCity,
    destinationCity: payload.destinationCity,
    distanceKm: payload.distanceKm,
    estimatedDurationMinutes: payload.estimatedDurationMinutes,
    boardingPoints: payload.boardingPoints || [],
    droppingPoints: payload.droppingPoints || [],
    isActive: true,
  });

  return formatSafeRoute(route);
}

async function listOperatorRoutes(operatorId, { isActive, page = 1, limit = 20 }) {
  const filter = { operatorId };
  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }

  const skip = (page - 1) * limit;
  const [routes, total] = await Promise.all([
    Route.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Route.countDocuments(filter),
  ]);

  return {
    routes: routes.map(formatSafeRoute),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getOperatorRouteById(operatorId, routeId) {
  const route = await findOwnedRouteOrThrow(operatorId, routeId);
  return formatSafeRoute(route);
}

async function updateOperatorRoute(operatorId, routeId, payload) {
  const route = await findOwnedRouteOrThrow(operatorId, routeId);

  const nextOrigin = payload.originCity !== undefined ? payload.originCity : route.originCity;
  const nextDestination =
    payload.destinationCity !== undefined ? payload.destinationCity : route.destinationCity;

  if (nextOrigin.trim().toLowerCase() === nextDestination.trim().toLowerCase()) {
    throw new AppError('Destination city must differ from origin city', 400);
  }

  await ensureNoActiveSchedulesForRoute(operatorId, route._id, 'modify route details');

  if (payload.originCity !== undefined) route.originCity = payload.originCity;
  if (payload.destinationCity !== undefined) route.destinationCity = payload.destinationCity;
  if (payload.distanceKm !== undefined) route.distanceKm = payload.distanceKm;
  if (payload.estimatedDurationMinutes !== undefined) {
    route.estimatedDurationMinutes = payload.estimatedDurationMinutes;
  }
  if (payload.boardingPoints !== undefined) route.boardingPoints = payload.boardingPoints;
  if (payload.droppingPoints !== undefined) route.droppingPoints = payload.droppingPoints;

  await route.save();
  return formatSafeRoute(route);
}

async function updateOperatorRouteStatus(operatorId, routeId, isActive) {
  const route = await findOwnedRouteOrThrow(operatorId, routeId);

  if (!isActive && route.isActive) {
    await ensureNoActiveSchedulesForRoute(operatorId, route._id, 'deactivate this route');
  }

  route.isActive = isActive;
  await route.save();

  return formatSafeRoute(route);
}

module.exports = {
  formatSafeRoute,
  createRoute,
  listOperatorRoutes,
  getOperatorRouteById,
  updateOperatorRoute,
  updateOperatorRouteStatus,
};
