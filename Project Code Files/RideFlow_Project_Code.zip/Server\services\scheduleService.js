const mongoose = require('mongoose');
const Schedule = require('../models/Schedule');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const BusBooking = require('../models/BusBooking');
const AppError = require('../utils/AppError');
const {
  BUS_BOOKING_STATUS,
  SCHEDULE_STATUS,
  SEAT_RESERVATION_STATUS,
} = require('../config/constants');

const BLOCKING_BUS_STATUSES = Object.freeze([
  SCHEDULE_STATUS.SCHEDULED,
  SCHEDULE_STATUS.BOARDING,
  SCHEDULE_STATUS.DEPARTED,
]);

const EDITABLE_SCHEDULE_STATUSES = new Set([
  SCHEDULE_STATUS.SCHEDULED,
  SCHEDULE_STATUS.BOARDING,
]);

const VALID_SCHEDULE_TRANSITIONS = Object.freeze({
  [SCHEDULE_STATUS.SCHEDULED]: [
    SCHEDULE_STATUS.BOARDING,
    SCHEDULE_STATUS.DEPARTED,
    SCHEDULE_STATUS.CANCELLED,
  ],
  [SCHEDULE_STATUS.BOARDING]: [SCHEDULE_STATUS.DEPARTED, SCHEDULE_STATUS.CANCELLED],
  [SCHEDULE_STATUS.DEPARTED]: [SCHEDULE_STATUS.COMPLETED],
  [SCHEDULE_STATUS.COMPLETED]: [],
  [SCHEDULE_STATUS.CANCELLED]: [],
});

function countActiveReservations(schedule, now = new Date()) {
  if (typeof schedule.getActiveReservedSeats === 'function') {
    return schedule.getActiveReservedSeats(now).length;
  }
  return (schedule.reservedSeats || []).filter((entry) => {
    if (entry.status === SEAT_RESERVATION_STATUS.BOOKED) return true;
    if (entry.status === SEAT_RESERVATION_STATUS.HELD) {
      return Boolean(entry.expiresAt && entry.expiresAt > now);
    }
    return false;
  }).length;
}

function formatSafeSchedule(schedule) {
  if (!schedule) return null;
  const now = new Date();
  const activeReservedCount = countActiveReservations(schedule, now);
  const availableSeatsCount =
    typeof schedule.getAvailableSeatsCount === 'function'
      ? schedule.getAvailableSeatsCount(now)
      : Math.max(0, schedule.totalSeats - activeReservedCount);

  const busDoc = schedule.busId && typeof schedule.busId === 'object' && schedule.busId.busNumber
    ? {
        id: schedule.busId._id,
        busNumber: schedule.busId.busNumber,
        busName: schedule.busId.busName,
        busType: schedule.busId.busType,
        totalSeats: schedule.busId.totalSeats,
        isActive: schedule.busId.isActive,
      }
    : null;

  const routeDoc =
    schedule.routeId && typeof schedule.routeId === 'object' && schedule.routeId.originCity
      ? {
          id: schedule.routeId._id,
          originCity: schedule.routeId.originCity,
          destinationCity: schedule.routeId.destinationCity,
          distanceKm: schedule.routeId.distanceKm,
          estimatedDurationMinutes: schedule.routeId.estimatedDurationMinutes,
          isActive: schedule.routeId.isActive,
        }
      : null;

  return {
    id: schedule._id,
    operatorId: schedule.operatorId,
    busId: busDoc ? busDoc.id : schedule.busId,
    routeId: routeDoc ? routeDoc.id : schedule.routeId,
    bus: busDoc,
    route: routeDoc,
    departureTime: schedule.departureTime,
    arrivalTime: schedule.arrivalTime,
    baseFare: schedule.baseFare,
    totalSeats: schedule.totalSeats,
    activeReservedCount,
    availableSeatsCount,
    status: schedule.status,
    createdAt: schedule.createdAt,
    updatedAt: schedule.updatedAt,
  };
}

async function lockOwnedActiveBus(operatorId, busId, session) {
  if (!mongoose.isValidObjectId(busId)) {
    throw new AppError('Invalid bus ID', 400);
  }

  // Write-lock parent Bus inside the replica-set transaction to serialize overlapping schedule writes for the same bus
  const bus = await Bus.findOneAndUpdate(
    { _id: busId, operatorId },
    { $inc: { __v: 1 } },
    { returnDocument: 'after', session }
  );

  if (!bus) {
    throw new AppError('Selected bus not found for this operator', 404);
  }
  if (!bus.isActive) {
    throw new AppError('Selected bus is inactive and cannot be scheduled', 400);
  }
  return bus;
}

async function verifyOwnedActiveRoute(operatorId, routeId, session) {
  if (!mongoose.isValidObjectId(routeId)) {
    throw new AppError('Invalid route ID', 400);
  }

  const route = await Route.findOne({ _id: routeId, operatorId }).session(session);
  if (!route) {
    throw new AppError('Selected route not found for this operator', 404);
  }
  if (!route.isActive) {
    throw new AppError('Selected route is inactive and cannot be scheduled', 400);
  }
  return route;
}

async function ensureNoOverlappingSchedule({
  busId,
  departureTime,
  arrivalTime,
  excludeScheduleId = null,
  session,
}) {
  const overlapFilter = {
    busId,
    status: { $in: BLOCKING_BUS_STATUSES },
    departureTime: { $lt: arrivalTime },
    arrivalTime: { $gt: departureTime },
  };
  if (excludeScheduleId) {
    overlapFilter._id = { $ne: excludeScheduleId };
  }

  const overlapping = await Schedule.findOne(overlapFilter).session(session);
  if (overlapping) {
    throw new AppError(
      'This bus already has an active or scheduled trip overlapping the selected time window',
      409
    );
  }
}

async function ensureNoActiveReservationsOrBookings(schedule, actionLabel, session = null) {
  const now = new Date();
  if (countActiveReservations(schedule, now) > 0) {
    throw new AppError(
      `Cannot ${actionLabel} while active seat holds or booked seats exist on this schedule`,
      409
    );
  }

  const bookingQuery = BusBooking.findOne({
    scheduleId: schedule._id,
    $or: [
      { status: BUS_BOOKING_STATUS.CONFIRMED },
      { status: BUS_BOOKING_STATUS.PENDING_PAYMENT, holdExpiresAt: { $gt: now } },
    ],
  });
  if (session) {
    bookingQuery.session(session);
  }

  const blockingBooking = await bookingQuery;
  if (blockingBooking) {
    throw new AppError(
      `Cannot ${actionLabel} while active seat holds or confirmed bookings exist on this schedule`,
      409
    );
  }
}

/**
 * Creates a schedule for an owned active bus & route inside an ACID transaction.
 */
async function createSchedule(operatorId, { busId, routeId, departureTime, arrivalTime, baseFare }) {
  if (departureTime <= new Date()) {
    throw new AppError('Departure time must be in the future', 400);
  }
  if (arrivalTime <= departureTime) {
    throw new AppError('Arrival time must be after departure time', 400);
  }

  const session = await mongoose.startSession();
  let createdId;

  try {
    await session.withTransaction(async () => {
      const bus = await lockOwnedActiveBus(operatorId, busId, session);
      await verifyOwnedActiveRoute(operatorId, routeId, session);

      await ensureNoOverlappingSchedule({
        busId: bus._id,
        departureTime,
        arrivalTime,
        session,
      });

      const [created] = await Schedule.create(
        [
          {
            operatorId,
            busId: bus._id,
            routeId,
            departureTime,
            arrivalTime,
            baseFare,
            totalSeats: bus.totalSeats,
            reservedSeats: [],
            status: SCHEDULE_STATUS.SCHEDULED,
          },
        ],
        { session }
      );

      createdId = created._id;
    });
  } finally {
    await session.endSession();
  }

  return getOperatorScheduleById(operatorId, createdId);
}

async function listOperatorSchedules(operatorId, { status, page = 1, limit = 20 }) {
  const filter = { operatorId };
  if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;
  const [schedules, total] = await Promise.all([
    Schedule.find(filter)
      .populate('busId', 'busNumber busName busType totalSeats isActive')
      .populate('routeId', 'originCity destinationCity distanceKm estimatedDurationMinutes isActive')
      .sort({ departureTime: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Schedule.countDocuments(filter),
  ]);

  return {
    schedules: schedules.map(formatSafeSchedule),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getOperatorScheduleById(operatorId, scheduleId) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw new AppError('Invalid schedule ID', 400);
  }

  const schedule = await Schedule.findOne({ _id: scheduleId, operatorId })
    .populate('busId', 'busNumber busName busType totalSeats isActive')
    .populate('routeId', 'originCity destinationCity distanceKm estimatedDurationMinutes isActive');

  if (!schedule) {
    throw new AppError('Schedule not found', 404);
  }

  return formatSafeSchedule(schedule);
}

/**
 * Updates editable fields on an owned schedule inside a transaction with overlap and booking guards.
 */
async function updateOperatorSchedule(operatorId, scheduleId, payload) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw new AppError('Invalid schedule ID', 400);
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const schedule = await Schedule.findOne({ _id: scheduleId, operatorId }).session(session);
      if (!schedule) {
        throw new AppError('Schedule not found', 404);
      }

      if (!EDITABLE_SCHEDULE_STATUSES.has(schedule.status)) {
        throw new AppError(
          `Cannot modify a schedule that is already ${schedule.status}`,
          409
        );
      }

      await ensureNoActiveReservationsOrBookings(schedule, 'modify this schedule', session);

      const targetBusId = payload.busId || schedule.busId;
      const targetRouteId = payload.routeId || schedule.routeId;
      const nextDeparture = payload.departureTime || schedule.departureTime;
      const nextArrival = payload.arrivalTime || schedule.arrivalTime;

      if (payload.departureTime && nextDeparture <= new Date()) {
        throw new AppError('Updated departure time must be in the future', 400);
      }
      if (nextArrival <= nextDeparture) {
        throw new AppError('Arrival time must be after departure time', 400);
      }

      const bus = await lockOwnedActiveBus(operatorId, targetBusId, session);
      await verifyOwnedActiveRoute(operatorId, targetRouteId, session);

      await ensureNoOverlappingSchedule({
        busId: bus._id,
        departureTime: nextDeparture,
        arrivalTime: nextArrival,
        excludeScheduleId: schedule._id,
        session,
      });

      schedule.busId = bus._id;
      schedule.routeId = targetRouteId;
      schedule.departureTime = nextDeparture;
      schedule.arrivalTime = nextArrival;
      schedule.totalSeats = bus.totalSeats;
      if (payload.baseFare !== undefined) {
        schedule.baseFare = payload.baseFare;
      }

      await schedule.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return getOperatorScheduleById(operatorId, scheduleId);
}

/**
 * Advances or cancels an owned schedule following valid lifecycle transitions and booking guards.
 */
async function updateOperatorScheduleStatus(operatorId, scheduleId, nextStatus) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw new AppError('Invalid schedule ID', 400);
  }

  const schedule = await Schedule.findOne({ _id: scheduleId, operatorId });
  if (!schedule) {
    throw new AppError('Schedule not found', 404);
  }

  if (schedule.status === nextStatus) {
    throw new AppError(`Schedule is already ${nextStatus}`, 409);
  }

  const allowedNext = VALID_SCHEDULE_TRANSITIONS[schedule.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new AppError(
      `Invalid schedule transition from ${schedule.status} to ${nextStatus}`,
      400
    );
  }

  if (nextStatus === SCHEDULE_STATUS.CANCELLED) {
    await ensureNoActiveReservationsOrBookings(schedule, 'cancel this schedule');
  }

  schedule.status = nextStatus;
  await schedule.save();

  return getOperatorScheduleById(operatorId, schedule._id);
}

module.exports = {
  VALID_SCHEDULE_TRANSITIONS,
  formatSafeSchedule,
  createSchedule,
  listOperatorSchedules,
  getOperatorScheduleById,
  updateOperatorSchedule,
  updateOperatorScheduleStatus,
};
