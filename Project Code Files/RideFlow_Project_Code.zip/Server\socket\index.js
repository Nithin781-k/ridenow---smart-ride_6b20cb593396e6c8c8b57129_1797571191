const { Server } = require('socket.io');
const mongoose = require('mongoose');
const User = require('../models/User');
const Ride = require('../models/Ride');
const DriverProfile = require('../models/DriverProfile');
const {
  verifyAuthToken,
  isTokenIssuedBeforePasswordChange,
} = require('../utils/jwt');
const {
  AUTH_COOKIE_NAME,
  RIDE_STATUS,
  ROLES,
  SOCKET_EVENTS,
} = require('../config/constants');
const { setSocketServer, clearSocketServer } = require('../services/socketService');
const {
  buildActiveRideEtaSnapshot,
  updateActiveRideDriverLocation,
} = require('../services/rideLocationService');
const { extractDriverCoordinates } = require('../utils/eta');

function parseCookieHeader(cookieHeader = '') {
  const parsed = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return parsed;

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    try {
      parsed[key] = decodeURIComponent(rawVal);
    } catch {
      parsed[key] = rawVal;
    }
  }
  return parsed;
}

/**
 * Attaches an authenticated, origin-restricted Socket.IO server to an existing HTTP server.
 */
function initSocketServer(httpServer, { allowedOrigin, corsOrigin } = {}) {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin || allowedOrigin,
      credentials: true,
      methods: ['GET', 'POST'],
    },
  });

  // Authenticate handshake strictly from httpOnly rideflow_token cookie (never client payload)
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
      const token = cookies[AUTH_COOKIE_NAME];

      if (!token) {
        return next(new Error('Authentication required'));
      }

      let decoded;
      try {
        decoded = verifyAuthToken(token);
      } catch {
        return next(new Error('Invalid or expired authentication token'));
      }

      const user = await User.findById(decoded.userId);
      if (!user || !user.isActive) {
        return next(new Error('User account is unavailable or suspended'));
      }

      if (isTokenIssuedBeforePasswordChange(user, decoded)) {
        return next(new Error('Session invalidated after password change'));
      }

      socket.data.user = user;
      return next();
    } catch {
      return next(new Error('Socket authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const authUser = socket.data.user;
    if (!authUser?._id) {
      socket.disconnect(true);
      return;
    }

    socket.join(`user:${String(authUser._id)}`);

    socket.on(SOCKET_EVENTS.RIDE_JOIN, async (payload, ack) => {
      try {
        const rideId = typeof payload === 'string' ? payload : payload?.rideId;
        if (!rideId || !mongoose.isValidObjectId(rideId)) {
          const errPayload = { code: 'INVALID_RIDE_ID', message: 'Invalid ride ID' };
          socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
          if (typeof ack === 'function') ack({ success: false, ...errPayload });
          return;
        }

        const ride = await Ride.findById(rideId).select(
          'riderId driverId status pickupLocation vehicleType'
        );
        if (!ride) {
          const errPayload = { code: 'RIDE_NOT_FOUND', message: 'Ride not found' };
          socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
          if (typeof ack === 'function') ack({ success: false, ...errPayload });
          return;
        }

        if ([RIDE_STATUS.COMPLETED, RIDE_STATUS.CANCELLED].includes(ride.status)) {
          const errPayload = {
            code: 'RIDE_TERMINATED',
            message: `Cannot join ride room when ride status is "${ride.status}"`,
          };
          socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
          if (typeof ack === 'function') ack({ success: false, ...errPayload });
          return;
        }

        const isAssignedRider = String(ride.riderId) === String(authUser._id);
        const isAssignedDriver =
          ride.driverId && String(ride.driverId) === String(authUser._id);

        if (!isAssignedRider && !isAssignedDriver) {
          const errPayload = {
            code: 'FORBIDDEN_RIDE_ROOM',
            message: 'You are not authorized to join this ride room',
          };
          socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
          if (typeof ack === 'function') ack({ success: false, ...errPayload });
          return;
        }

        const roomName = `ride:${String(ride._id)}`;
        await socket.join(roomName);

        // Provide immediate location & approximate ETA snapshot when joining an active assigned ride
        if (ride.driverId && [RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVED, RIDE_STATUS.IN_PROGRESS].includes(ride.status)) {
          const dp = await DriverProfile.findOne({ userId: ride.driverId }).select(
            'currentLocation locationHeading locationUpdatedAt'
          );
          const driverLocation = extractDriverCoordinates(dp);
          const eta = buildActiveRideEtaSnapshot(ride, driverLocation);

          socket.emit(SOCKET_EVENTS.DRIVER_LOCATION_UPDATED, {
            rideId: String(ride._id),
            location: eta.status === 'available' || eta.status === 'in_progress' || eta.status === 'stale'
              ? eta.driverLocation
              : null,
          });
          socket.emit(SOCKET_EVENTS.RIDE_ETA_UPDATED, {
            rideId: String(ride._id),
            eta,
          });
        }

        if (typeof ack === 'function') {
          ack({ success: true, rideId: String(ride._id) });
        }
      } catch (err) {
        const errPayload = { code: 'JOIN_ERROR', message: err.message || 'Unable to join ride room' };
        socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
        if (typeof ack === 'function') ack({ success: false, ...errPayload });
      }
    });

    socket.on(SOCKET_EVENTS.RIDE_LEAVE, async (payload, ack) => {
      const rideId = typeof payload === 'string' ? payload : payload?.rideId;
      if (rideId && mongoose.isValidObjectId(rideId)) {
        await socket.leave(`ride:${String(rideId)}`);
      }
      if (typeof ack === 'function') ack({ success: true });
    });

    socket.on(SOCKET_EVENTS.DRIVER_LOCATION_UPDATE, async (payload, ack) => {
      try {
        if (authUser.role !== ROLES.DRIVER) {
          const errPayload = {
            code: 'FORBIDDEN',
            statusCode: 403,
            message: 'Only verified drivers can publish ride location updates',
          };
          socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
          if (typeof ack === 'function') ack({ success: false, ...errPayload });
          return;
        }

        const result = await updateActiveRideDriverLocation(authUser._id, payload);
        if (typeof ack === 'function') {
          ack({ success: true, data: result });
        }
      } catch (err) {
        const errPayload = {
          code: 'LOCATION_UPDATE_FAILED',
          statusCode: err.statusCode || 400,
          message: err.message || 'Failed to update location',
        };
        socket.emit(SOCKET_EVENTS.RIDE_ERROR, errPayload);
        if (typeof ack === 'function') ack({ success: false, ...errPayload });
      }
    });
  });

  io.on('close', () => {
    clearSocketServer();
  });

  setSocketServer(io);
  return io;
}

module.exports = {
  parseCookieHeader,
  initSocketServer,
};
