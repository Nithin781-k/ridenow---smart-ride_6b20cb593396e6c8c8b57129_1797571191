const mongoose = require('mongoose');
const Bus = require('../models/Bus');
const Schedule = require('../models/Schedule');
const AppError = require('../utils/AppError');
const { SCHEDULE_STATUS } = require('../config/constants');
const { generateSeatLayout, validateSeatLayout } = require('../utils/seatLayout');

const ACTIVE_SCHEDULE_STATUSES = [
  SCHEDULE_STATUS.SCHEDULED,
  SCHEDULE_STATUS.BOARDING,
  SCHEDULE_STATUS.DEPARTED,
];

function formatSafeBus(bus) {
  if (!bus) return null;
  return {
    id: bus._id,
    operatorId: bus.operatorId,
    busNumber: bus.busNumber,
    busName: bus.busName,
    busType: bus.busType,
    totalSeats: bus.totalSeats,
    seatLayout: (bus.seatLayout || []).map((seat) => ({
      seatNumber: seat.seatNumber,
      row: seat.row,
      col: seat.col,
      deck: seat.deck,
      seatType: seat.seatType,
    })),
    amenities: bus.amenities || [],
    isActive: bus.isActive,
    createdAt: bus.createdAt,
    updatedAt: bus.updatedAt,
  };
}

function normalizeAmenities(amenities = []) {
  return [...new Set(amenities.map((item) => item.trim()).filter(Boolean))];
}

function resolveSeatLayout({ seatLayout, totalSeats, busType }) {
  if (Array.isArray(seatLayout)) {
    return validateSeatLayout(seatLayout, totalSeats);
  }
  return generateSeatLayout(totalSeats, busType);
}

async function ensureNoActiveSchedulesForBus(operatorId, busId, actionLabel) {
  const existingSchedule = await Schedule.findOne({
    operatorId,
    busId,
    status: { $in: ACTIVE_SCHEDULE_STATUSES },
  });

  if (existingSchedule) {
    throw new AppError(
      `Cannot ${actionLabel} while upcoming or active schedules exist for this bus`,
      409
    );
  }
}

async function createBus(operatorId, payload) {
  const existing = await Bus.findOne({ busNumber: payload.busNumber });
  if (existing) {
    throw new AppError('A bus with this registration number already exists', 409);
  }

  const resolvedLayout = resolveSeatLayout({
    seatLayout: payload.seatLayout,
    totalSeats: payload.totalSeats,
    busType: payload.busType,
  });

  try {
    const bus = await Bus.create({
      operatorId,
      busNumber: payload.busNumber,
      busName: payload.busName,
      busType: payload.busType,
      totalSeats: payload.totalSeats,
      seatLayout: resolvedLayout,
      amenities: normalizeAmenities(payload.amenities),
      isActive: true,
    });
    return formatSafeBus(bus);
  } catch (error) {
    if (error && error.code === 11000) {
      throw new AppError('A bus with this registration number already exists', 409);
    }
    throw error;
  }
}

async function listOperatorBuses(operatorId, { isActive, page = 1, limit = 20 }) {
  const filter = { operatorId };
  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }

  const skip = (page - 1) * limit;
  const [buses, total] = await Promise.all([
    Bus.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Bus.countDocuments(filter),
  ]);

  return {
    buses: buses.map(formatSafeBus),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function findOwnedBusOrThrow(operatorId, busId) {
  if (!mongoose.isValidObjectId(busId)) {
    throw new AppError('Invalid bus ID', 400);
  }

  const bus = await Bus.findOne({ _id: busId, operatorId });
  if (!bus) {
    throw new AppError('Bus not found', 404);
  }
  return bus;
}

async function getOperatorBusById(operatorId, busId) {
  const bus = await findOwnedBusOrThrow(operatorId, busId);
  return formatSafeBus(bus);
}

async function updateOperatorBus(operatorId, busId, payload) {
  const bus = await findOwnedBusOrThrow(operatorId, busId);

  const isCapacityOrTypeOrLayoutChanged =
    (payload.totalSeats !== undefined && payload.totalSeats !== bus.totalSeats) ||
    (payload.busType !== undefined && payload.busType !== bus.busType) ||
    payload.seatLayout !== undefined ||
    (payload.busNumber !== undefined && payload.busNumber !== bus.busNumber);

  if (isCapacityOrTypeOrLayoutChanged) {
    await ensureNoActiveSchedulesForBus(
      operatorId,
      bus._id,
      'change bus number, type, seat count, or seat layout'
    );
  }

  if (payload.busNumber !== undefined && payload.busNumber !== bus.busNumber) {
    const duplicate = await Bus.findOne({ busNumber: payload.busNumber, _id: { $ne: bus._id } });
    if (duplicate) {
      throw new AppError('A bus with this registration number already exists', 409);
    }
    bus.busNumber = payload.busNumber;
  }

  if (payload.busName !== undefined) bus.busName = payload.busName;
  if (payload.amenities !== undefined) bus.amenities = normalizeAmenities(payload.amenities);

  const nextBusType = payload.busType !== undefined ? payload.busType : bus.busType;
  const nextTotalSeats = payload.totalSeats !== undefined ? payload.totalSeats : bus.totalSeats;

  if (
    payload.seatLayout !== undefined ||
    payload.totalSeats !== undefined ||
    payload.busType !== undefined
  ) {
    bus.busType = nextBusType;
    bus.totalSeats = nextTotalSeats;
    bus.seatLayout = resolveSeatLayout({
      seatLayout: payload.seatLayout,
      totalSeats: nextTotalSeats,
      busType: nextBusType,
    });
  }

  try {
    await bus.save();
  } catch (error) {
    if (error && error.code === 11000) {
      throw new AppError('A bus with this registration number already exists', 409);
    }
    throw error;
  }

  return formatSafeBus(bus);
}

async function updateOperatorBusStatus(operatorId, busId, isActive) {
  const bus = await findOwnedBusOrThrow(operatorId, busId);

  if (!isActive && bus.isActive) {
    await ensureNoActiveSchedulesForBus(operatorId, bus._id, 'deactivate this bus');
  }

  bus.isActive = isActive;
  await bus.save();

  return formatSafeBus(bus);
}

module.exports = {
  formatSafeBus,
  createBus,
  listOperatorBuses,
  getOperatorBusById,
  updateOperatorBus,
  updateOperatorBusStatus,
};
