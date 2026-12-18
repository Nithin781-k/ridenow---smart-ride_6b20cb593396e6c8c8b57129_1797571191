const mongoose = require('mongoose');
const DriverProfile = require('../models/DriverProfile');
const Vehicle = require('../models/Vehicle');
const BusOperator = require('../models/BusOperator');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const Schedule = require('../models/Schedule');
const Ride = require('../models/Ride');
const BusBooking = require('../models/BusBooking');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
  ROLES,
  VERIFICATION_STATUS,
} = require('../config/constants');
const { formatSafeDriverProfile, formatSafeVehicle } = require('./driverService');
const { formatSafeBusOperator } = require('./operatorService');
const { formatSafeBus } = require('./busService');
const { formatSafeRoute } = require('./routeService');
const { formatSafeSchedule } = require('./scheduleService');
const { emitNotificationSafe } = require('./notificationService');
const { disconnectUserSockets } = require('./socketService');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatSafeApplicant(userDoc) {
  if (!userDoc || typeof userDoc !== 'object') return null;
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email,
    phone: userDoc.phone,
    role: userDoc.role,
    isActive: userDoc.isActive,
  };
}

function formatSafeReviewer(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc.name) return null;
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email,
  };
}

function formatSafeAdminUser(userDoc) {
  if (!userDoc) return null;
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email,
    phone: userDoc.phone,
    role: userDoc.role,
    isActive: userDoc.isActive,
    createdAt: userDoc.createdAt,
    updatedAt: userDoc.updatedAt,
  };
}

async function findMatchingUserIds({ search, isActive }) {
  const userFilter = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    userFilter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }
  if (typeof isActive === 'boolean') {
    userFilter.isActive = isActive;
  }
  if (Object.keys(userFilter).length === 0) return null;

  const matched = await User.find(userFilter).select('_id');
  return matched.map((u) => u._id);
}

/* ================================
 * 1. USER MANAGEMENT
 * ================================ */

async function listUsers({ search, role, isActive, page = 1, limit = 10 }) {
  const filter = {};
  if (role) filter.role = role;
  if (typeof isActive === 'boolean') filter.isActive = isActive;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    users: users.map(formatSafeAdminUser),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getUserDetails(userId) {
  if (!mongoose.isValidObjectId(userId)) {
    throw new AppError('Invalid user ID', 400);
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  const [driverProfile, busOperator, riderRideCount, busBookingCount] = await Promise.all([
    DriverProfile.findOne({ userId: user._id }),
    BusOperator.findOne({ userId: user._id }),
    Ride.countDocuments({ riderId: user._id }),
    BusBooking.countDocuments({ riderId: user._id }),
  ]);

  return {
    user: formatSafeAdminUser(user),
    driverProfile: formatSafeDriverProfile(driverProfile),
    busOperator: formatSafeBusOperator(busOperator),
    activity: {
      riderRideCount,
      busBookingCount,
    },
  };
}

async function updateUserStatus(adminUserId, targetUserId, isActive) {
  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new AppError('Invalid user ID', 400);
  }

  if (!isActive && String(adminUserId) === String(targetUserId)) {
    throw new AppError('Administrators cannot deactivate their own account', 403);
  }

  const session = await mongoose.startSession();
  let updatedUser;

  try {
    await session.withTransaction(async () => {
      const user = await User.findById(targetUserId).session(session);
      if (!user) {
        throw new AppError('User not found', 404);
      }

      user.isActive = isActive;
      await user.save({ session });
      updatedUser = user;

      if (!isActive) {
        if (user.role === ROLES.DRIVER) {
          await DriverProfile.updateOne(
            { userId: user._id },
            { $set: { isAvailable: false } },
            { session }
          );
        } else if (user.role === ROLES.BUS_OPERATOR) {
          await BusOperator.updateOne(
            { userId: user._id },
            { $set: { isActive: false } },
            { session }
          );
        }
      } else if (user.role === ROLES.BUS_OPERATOR) {
        await BusOperator.updateOne(
          { userId: user._id },
          { $set: { isActive: true } },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  if (!isActive && updatedUser) {
    disconnectUserSockets(updatedUser._id);
  }

  return {
    user: formatSafeAdminUser(updatedUser),
  };
}

/* ================================
 * 2. DRIVER MANAGEMENT
 * ================================ */

async function listDriverApplications({
  status,
  isAvailable,
  isActive,
  search,
  page = 1,
  limit = 10,
}) {
  const filter = {};
  if (status) filter.verificationStatus = status;
  if (typeof isAvailable === 'boolean') filter.isAvailable = isAvailable;

  const matchedUserIds = await findMatchingUserIds({ search, isActive });
  if (matchedUserIds !== null) {
    filter.userId = { $in: matchedUserIds };
  }

  const skip = (page - 1) * limit;

  const [profiles, total] = await Promise.all([
    DriverProfile.find(filter)
      .populate('userId', 'name email phone role isActive')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    DriverProfile.countDocuments(filter),
  ]);

  const profileIds = profiles.map((p) => p._id);
  const vehicles = profileIds.length
    ? await Vehicle.find({ driverProfileId: { $in: profileIds } })
    : [];

  const vehiclesByProfile = new Map();
  for (const v of vehicles) {
    const key = String(v.driverProfileId);
    if (!vehiclesByProfile.has(key)) vehiclesByProfile.set(key, []);
    vehiclesByProfile.get(key).push(formatSafeVehicle(v));
  }

  const applications = profiles.map((profile) => {
    const safeProfile = formatSafeDriverProfile(profile);

    return {
      ...safeProfile,
      applicant: formatSafeApplicant(profile.userId),
      verifiedByUser: formatSafeReviewer(profile.verifiedBy),
      vehicles: vehiclesByProfile.get(String(profile._id)) || [],
    };
  });

  return {
    applications,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getDriverDetails(driverProfileId) {
  if (!mongoose.isValidObjectId(driverProfileId)) {
    throw new AppError('Invalid driver profile ID', 400);
  }

  const profile = await DriverProfile.findById(driverProfileId)
    .populate('userId', 'name email phone role isActive')
    .populate('verifiedBy', 'name email');

  if (!profile) {
    throw new AppError('Driver profile not found', 404);
  }

  const driverUserId = profile.userId?._id || profile.userId;
  const [vehicles, rideCount] = await Promise.all([
    Vehicle.find({ driverProfileId: profile._id }),
    Ride.countDocuments({ driverId: driverUserId }),
  ]);

  return {
    driver: {
      ...formatSafeDriverProfile(profile),
      applicant: formatSafeApplicant(profile.userId),
      verifiedByUser: formatSafeReviewer(profile.verifiedBy),
      vehicles: vehicles.map(formatSafeVehicle),
      rideCount,
    },
  };
}

async function updateDriverAccountStatus(adminUserId, driverProfileId, isActive) {
  if (!mongoose.isValidObjectId(driverProfileId)) {
    throw new AppError('Invalid driver profile ID', 400);
  }

  const session = await mongoose.startSession();
  let updatedProfile;
  let updatedUser;

  try {
    await session.withTransaction(async () => {
      const profile = await DriverProfile.findById(driverProfileId).session(session);
      if (!profile) {
        throw new AppError('Driver profile not found', 404);
      }

      if (!isActive && String(profile.userId) === String(adminUserId)) {
        throw new AppError('Administrators cannot deactivate their own account', 403);
      }

      const user = await User.findById(profile.userId).session(session);
      if (!user) {
        throw new AppError('Driver user account not found', 404);
      }

      user.isActive = isActive;
      await user.save({ session });
      updatedUser = user;

      if (!isActive && profile.isAvailable) {
        profile.isAvailable = false;
        await profile.save({ session });
      }
      updatedProfile = profile;
    });
  } finally {
    await session.endSession();
  }

  if (!isActive && updatedUser) {
    disconnectUserSockets(updatedUser._id);
  }

  return {
    profile: formatSafeDriverProfile(updatedProfile),
    user: formatSafeAdminUser(updatedUser),
  };
}

async function verifyDriverApplication(adminUserId, driverProfileId, { status, rejectionReason }) {
  if (!mongoose.isValidObjectId(driverProfileId)) {
    throw new AppError('Invalid driver profile ID', 400);
  }

  const session = await mongoose.startSession();
  let updatedProfile;
  let updatedUser;

  try {
    await session.withTransaction(async () => {
      const profile = await DriverProfile.findById(driverProfileId).session(session);
      if (!profile) {
        throw new AppError('Driver application not found', 404);
      }

      if (String(profile.userId) === String(adminUserId)) {
        throw new AppError('Administrators cannot verify their own driver application', 403);
      }

      const applicantUser = await User.findById(profile.userId).session(session);
      if (!applicantUser) {
        throw new AppError('Applicant user account not found', 404);
      }

      if (status === VERIFICATION_STATUS.VERIFIED) {
        if (!applicantUser.isActive) {
          throw new AppError('Cannot approve a suspended user account', 409);
        }

        if (![ROLES.RIDER, ROLES.DRIVER].includes(applicantUser.role)) {
          throw new AppError(
            `Cannot promote user with role "${applicantUser.role}" to driver`,
            409
          );
        }

        updatedUser = await User.findOneAndUpdate(
          { _id: profile.userId, role: { $in: [ROLES.RIDER, ROLES.DRIVER] } },
          { $set: { role: ROLES.DRIVER } },
          { returnDocument: 'after', session }
        );

        if (!updatedUser) {
          throw new AppError('Failed to promote applicant user account to driver', 409);
        }
      } else {
        updatedUser = applicantUser;
      }

      profile.verificationStatus = status;
      profile.verifiedAt = new Date();
      profile.verifiedBy = adminUserId;
      profile.rejectionReason =
        status === VERIFICATION_STATUS.REJECTED ? rejectionReason || 'Application rejected' : null;

      if (status === VERIFICATION_STATUS.REJECTED) {
        profile.isAvailable = false;
      }

      await profile.save({ session });
      updatedProfile = profile;
    });
  } finally {
    await session.endSession();
  }

  const vehicles = await Vehicle.find({ driverProfileId: updatedProfile._id });

  const isVerified = updatedProfile.verificationStatus === VERIFICATION_STATUS.VERIFIED;
  await emitNotificationSafe({
    recipientId: updatedProfile.userId,
    type: NOTIFICATION_TYPES.DRIVER_VERIFICATION,
    title: isVerified ? 'Driver Application Approved' : 'Driver Application Rejected',
    message: isVerified
      ? 'Your driver profile is verified. You can now open the Driver Dashboard and accept rides.'
      : `Your driver verification was rejected: ${updatedProfile.rejectionReason}`,
    entityType: NOTIFICATION_ENTITY_TYPES.DRIVER_PROFILE,
    entityId: updatedProfile._id,
    actionPath: isVerified ? '/driver' : '/driver/apply',
    eventKey: `driver_verify:${String(updatedProfile._id)}:${updatedProfile.verificationStatus}:${updatedProfile.verifiedAt.getTime()}`,
  });

  return {
    profile: formatSafeDriverProfile(updatedProfile),
    user: updatedUser ? updatedUser.toJSON() : null,
    vehicles: vehicles.map(formatSafeVehicle),
  };
}

/* ================================
 * 3. BUS OPERATOR MANAGEMENT
 * ================================ */

async function listBusOperatorApplications({
  status,
  isActive,
  search,
  page = 1,
  limit = 10,
}) {
  const filter = {};
  if (status) filter.verificationStatus = status;
  if (typeof isActive === 'boolean') filter.isActive = isActive;

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const matchedUserIds = await findMatchingUserIds({ search });
    filter.$or = [{ companyName: regex }, { contactEmail: regex }, { contactPhone: regex }];
    if (matchedUserIds && matchedUserIds.length > 0) {
      filter.$or.push({ userId: { $in: matchedUserIds } });
    }
  }

  const skip = (page - 1) * limit;

  const [operators, total] = await Promise.all([
    BusOperator.find(filter)
      .populate('userId', 'name email phone role isActive')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    BusOperator.countDocuments(filter),
  ]);

  const operatorIds = operators.map((o) => o._id);
  const [busesList, routesList, schedulesList] = operatorIds.length
    ? await Promise.all([
        Bus.find({ operatorId: { $in: operatorIds } }).select('operatorId'),
        Route.find({ operatorId: { $in: operatorIds } }).select('operatorId'),
        Schedule.find({ operatorId: { $in: operatorIds } }).select('operatorId'),
      ])
    : [[], [], []];

  const countByOp = (items) => {
    const map = new Map();
    for (const item of items) {
      const k = String(item.operatorId);
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  };

  const busCounts = countByOp(busesList);
  const routeCounts = countByOp(routesList);
  const scheduleCounts = countByOp(schedulesList);

  const applications = operators.map((operator) => ({
    ...formatSafeBusOperator(operator),
    applicant: formatSafeApplicant(operator.userId),
    verifiedByUser: formatSafeReviewer(operator.verifiedBy),
    counts: {
      buses: busCounts.get(String(operator._id)) || 0,
      routes: routeCounts.get(String(operator._id)) || 0,
      schedules: scheduleCounts.get(String(operator._id)) || 0,
    },
  }));

  return {
    applications,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getBusOperatorDetails(operatorId) {
  if (!mongoose.isValidObjectId(operatorId)) {
    throw new AppError('Invalid bus operator profile ID', 400);
  }

  const operator = await BusOperator.findById(operatorId)
    .populate('userId', 'name email phone role isActive')
    .populate('verifiedBy', 'name email');

  if (!operator) {
    throw new AppError('Bus operator not found', 404);
  }

  const [buses, routes, schedules] = await Promise.all([
    Bus.find({ operatorId: operator._id }).sort({ createdAt: -1 }),
    Route.find({ operatorId: operator._id }).sort({ createdAt: -1 }),
    Schedule.find({ operatorId: operator._id })
      .populate('busId', 'busNumber busName busType totalSeats isActive')
      .populate('routeId', 'originCity destinationCity distanceKm estimatedDurationMinutes isActive')
      .sort({ departureTime: 1 }),
  ]);

  return {
    operator: {
      ...formatSafeBusOperator(operator),
      applicant: formatSafeApplicant(operator.userId),
      verifiedByUser: formatSafeReviewer(operator.verifiedBy),
    },
    buses: buses.map(formatSafeBus),
    routes: routes.map(formatSafeRoute),
    schedules: schedules.map(formatSafeSchedule),
  };
}

async function updateBusOperatorStatus(adminUserId, operatorId, isActive) {
  if (!mongoose.isValidObjectId(operatorId)) {
    throw new AppError('Invalid bus operator profile ID', 400);
  }

  const session = await mongoose.startSession();
  let updatedOperator;
  let updatedUser;

  try {
    await session.withTransaction(async () => {
      const operator = await BusOperator.findById(operatorId).session(session);
      if (!operator) {
        throw new AppError('Bus operator not found', 404);
      }

      if (!isActive && String(operator.userId) === String(adminUserId)) {
        throw new AppError('Administrators cannot deactivate their own account', 403);
      }

      const user = await User.findById(operator.userId).session(session);
      if (!user) {
        throw new AppError('Operator user account not found', 404);
      }

      operator.isActive = isActive;
      await operator.save({ session });
      updatedOperator = operator;

      user.isActive = isActive;
      await user.save({ session });
      updatedUser = user;
    });
  } finally {
    await session.endSession();
  }

  if (!isActive && updatedUser) {
    disconnectUserSockets(updatedUser._id);
  }

  const isVerified = updatedOperator.verificationStatus === VERIFICATION_STATUS.VERIFIED;
  const transitionTime =
    updatedOperator.updatedAt instanceof Date && !Number.isNaN(updatedOperator.updatedAt.getTime())
      ? updatedOperator.updatedAt.getTime()
      : Date.now();

  await emitNotificationSafe({
    recipientId: updatedOperator.userId,
    type: NOTIFICATION_TYPES.OPERATOR_VERIFICATION,
    title: isActive
      ? 'Bus Operator Account Reactivated'
      : 'Bus Operator Account Suspended',
    message: isActive
      ? `Your bus operator account "${updatedOperator.companyName}" has been reactivated.`
      : `Your bus operator account "${updatedOperator.companyName}" has been suspended by an administrator.`,
    entityType: NOTIFICATION_ENTITY_TYPES.BUS_OPERATOR,
    entityId: updatedOperator._id,
    actionPath: isVerified ? '/operator' : '/operator/apply',
    eventKey: `operator_status:${String(updatedOperator._id)}:${isActive ? 'active' : 'suspended'}:${transitionTime}`,
  });

  return {
    operator: formatSafeBusOperator(updatedOperator),
    user: formatSafeAdminUser(updatedUser),
  };
}

async function verifyBusOperatorApplication(
  adminUserId,
  operatorId,
  { status, rejectionReason }
) {
  if (!mongoose.isValidObjectId(operatorId)) {
    throw new AppError('Invalid bus operator profile ID', 400);
  }

  const session = await mongoose.startSession();
  let updatedOperator;
  let updatedUser;

  try {
    await session.withTransaction(async () => {
      const operator = await BusOperator.findById(operatorId).session(session);
      if (!operator) {
        throw new AppError('Bus operator application not found', 404);
      }

      if (String(operator.userId) === String(adminUserId)) {
        throw new AppError('Administrators cannot verify their own bus operator application', 403);
      }

      if (operator.verificationStatus !== VERIFICATION_STATUS.PENDING) {
        throw new AppError(
          `Bus operator application has already been ${operator.verificationStatus}`,
          409
        );
      }

      const applicantUser = await User.findById(operator.userId).session(session);
      if (!applicantUser) {
        throw new AppError('Applicant user account not found', 404);
      }

      if (status === VERIFICATION_STATUS.VERIFIED) {
        if (!applicantUser.isActive) {
          throw new AppError('Cannot approve a suspended user account', 409);
        }

        if (applicantUser.role !== ROLES.RIDER) {
          throw new AppError(
            `Cannot promote user with role "${applicantUser.role}" to bus operator`,
            409
          );
        }

        updatedUser = await User.findOneAndUpdate(
          { _id: operator.userId, role: ROLES.RIDER, isActive: true },
          { $set: { role: ROLES.BUS_OPERATOR } },
          { returnDocument: 'after', session }
        );

        if (!updatedUser) {
          throw new AppError('Failed to promote applicant user account to bus operator', 409);
        }
      } else {
        updatedUser = applicantUser;
      }

      operator.verificationStatus = status;
      operator.verifiedAt = new Date();
      operator.verifiedBy = adminUserId;
      operator.rejectionReason =
        status === VERIFICATION_STATUS.REJECTED ? rejectionReason || 'Application rejected' : null;

      await operator.save({ session });
      updatedOperator = operator;
    });
  } finally {
    await session.endSession();
  }

  const isVerified = updatedOperator.verificationStatus === VERIFICATION_STATUS.VERIFIED;
  await emitNotificationSafe({
    recipientId: updatedOperator.userId,
    type: NOTIFICATION_TYPES.OPERATOR_VERIFICATION,
    title: isVerified
      ? 'Bus Operator Application Approved'
      : 'Bus Operator Application Rejected',
    message: isVerified
      ? `Your company "${updatedOperator.companyName}" has been verified. You can now manage buses, routes, and schedules.`
      : `Your bus operator application was rejected: ${updatedOperator.rejectionReason}`,
    entityType: NOTIFICATION_ENTITY_TYPES.BUS_OPERATOR,
    entityId: updatedOperator._id,
    actionPath: isVerified ? '/operator' : '/operator/apply',
    eventKey: `operator_verify:${String(updatedOperator._id)}:${updatedOperator.verificationStatus}:${updatedOperator.verifiedAt.getTime()}`,
  });

  return {
    operator: formatSafeBusOperator(updatedOperator),
    user: updatedUser ? updatedUser.toJSON() : null,
  };
}

/* ================================
 * 4. READ-ONLY FLEET OVERSIGHT
 * ================================ */

async function listAdminFleet({ assetType = 'all', isActive, search, page = 1, limit = 10 }) {
  const statusFilter = typeof isActive === 'boolean' ? { isActive } : {};
  const regex = search ? new RegExp(escapeRegex(search), 'i') : null;

  const vehicleFilter = { ...statusFilter };
  if (regex) {
    vehicleFilter.$or = [
      { plateNumber: regex },
      { make: regex },
      { model: regex },
      { vehicleType: regex },
    ];
  }

  const busFilter = { ...statusFilter };
  if (regex) {
    busFilter.$or = [{ busNumber: regex }, { busName: regex }, { busType: regex }];
  }

  const [totalVehicles, activeVehicles, totalBuses, activeBuses] = await Promise.all([
    Vehicle.countDocuments(),
    Vehicle.countDocuments({ isActive: true }),
    Bus.countDocuments(),
    Bus.countDocuments({ isActive: true }),
  ]);

  const includeVehicles = assetType === 'all' || assetType === 'vehicles';
  const includeBuses = assetType === 'all' || assetType === 'buses';

  const [vehicles, buses] = await Promise.all([
    includeVehicles
      ? Vehicle.find(vehicleFilter)
          .populate('driverUserId', 'name email phone isActive')
          .populate('driverProfileId', 'verificationStatus isAvailable')
          .sort({ createdAt: -1 })
      : [],
    includeBuses
      ? Bus.find(busFilter)
          .populate('operatorId', 'companyName contactEmail contactPhone verificationStatus isActive')
          .sort({ createdAt: -1 })
      : [],
  ]);

  const normalizedVehicles = vehicles.map((v) => ({
    id: v._id,
    assetCategory: 'vehicle',
    registrationNumber: v.plateNumber,
    displayName: `${v.make} ${v.model} (${v.color})`,
    subType: v.vehicleType,
    capacity: v.seatCapacity,
    isActive: v.isActive,
    owner: {
      id: v.driverUserId?._id || v.driverUserId,
      ownerType: 'driver',
      name: v.driverUserId?.name || 'Driver',
      contact: v.driverUserId?.email || v.driverUserId?.phone || '',
      verificationStatus: v.driverProfileId?.verificationStatus || 'unknown',
      isActive: Boolean(v.driverUserId?.isActive),
    },
    createdAt: v.createdAt,
  }));

  const normalizedBuses = buses.map((b) => ({
    id: b._id,
    assetCategory: 'bus',
    registrationNumber: b.busNumber,
    displayName: b.busName,
    subType: b.busType,
    capacity: b.totalSeats,
    isActive: b.isActive,
    owner: {
      id: b.operatorId?._id || b.operatorId,
      ownerType: 'bus_operator',
      name: b.operatorId?.companyName || 'Bus Operator',
      contact: b.operatorId?.contactEmail || b.operatorId?.contactPhone || '',
      verificationStatus: b.operatorId?.verificationStatus || 'unknown',
      isActive: Boolean(b.operatorId?.isActive),
    },
    createdAt: b.createdAt,
  }));

  const combined = [...normalizedVehicles, ...normalizedBuses].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const total = combined.length;
  const start = (page - 1) * limit;
  const items = combined.slice(start, start + limit);

  return {
    items,
    summary: {
      totalVehicles,
      activeVehicles,
      totalBuses,
      activeBuses,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

module.exports = {
  listUsers,
  getUserDetails,
  updateUserStatus,
  listDriverApplications,
  getDriverDetails,
  updateDriverAccountStatus,
  verifyDriverApplication,
  listBusOperatorApplications,
  getBusOperatorDetails,
  updateBusOperatorStatus,
  verifyBusOperatorApplication,
  listAdminFleet,
};
