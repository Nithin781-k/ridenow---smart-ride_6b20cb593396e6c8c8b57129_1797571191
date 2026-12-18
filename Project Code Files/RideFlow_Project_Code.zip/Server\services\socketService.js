const { SOCKET_EVENTS } = require('../config/constants');

let ioInstance = null;

function setSocketServer(io) {
  ioInstance = io;
}

function getSocketServer() {
  return ioInstance;
}

function clearSocketServer() {
  ioInstance = null;
}

function extractId(val) {
  if (!val) return null;
  if (typeof val === 'object' && val._id) return String(val._id);
  return String(val);
}

/**
 * Broadcasts ride lifecycle status changes to the ride room and authorized participant user rooms.
 */
function emitRideStatusUpdate(ride) {
  if (!ioInstance || !ride) return;
  const rideId = extractId(ride.id || ride._id);
  const riderId = extractId(ride.riderId);
  const driverId = extractId(ride.driverId);

  const payload = { ride };
  if (rideId) {
    ioInstance.to(`ride:${rideId}`).emit(SOCKET_EVENTS.RIDE_STATUS_UPDATED, payload);
  }
  if (riderId) {
    ioInstance.to(`user:${riderId}`).emit(SOCKET_EVENTS.RIDE_STATUS_UPDATED, payload);
  }
  if (driverId) {
    ioInstance.to(`user:${driverId}`).emit(SOCKET_EVENTS.RIDE_STATUS_UPDATED, payload);
  }
}

/**
 * Broadcasts live driver coordinates and approximate ETA strictly to the authorized ride room.
 */
function emitDriverLocationAndEta(rideId, { location, eta }) {
  if (!ioInstance || !rideId) return;
  const id = String(rideId);
  ioInstance.to(`ride:${id}`).emit(SOCKET_EVENTS.DRIVER_LOCATION_UPDATED, {
    rideId: id,
    location,
  });
  ioInstance.to(`ride:${id}`).emit(SOCKET_EVENTS.RIDE_ETA_UPDATED, {
    rideId: id,
    eta,
  });
}

/**
 * Removes all sockets from a terminated ride room so no further room events or locations are received.
 */
function terminateRideRoom(rideId) {
  if (!ioInstance || !rideId) return;
  const room = `ride:${String(rideId)}`;
  ioInstance.in(room).socketsLeave(room);
}

/**
 * Disconnects all active sockets belonging to a user (e.g., on logout, password change, or suspension).
 */
function disconnectUserSockets(userId) {
  if (!ioInstance || !userId) return;
  ioInstance.in(`user:${String(userId)}`).disconnectSockets(true);
}

/**
 * Emits ride cancellation to participants and immediately closes active ride room access.
 */
function emitRideCancelled(ride) {
  if (!ioInstance || !ride) return;
  const rideId = extractId(ride.id || ride._id);
  const riderId = extractId(ride.riderId);
  const driverId = extractId(ride.driverId);

  const payload = { ride };
  if (rideId) {
    ioInstance.to(`ride:${rideId}`).emit(SOCKET_EVENTS.RIDE_CANCELLED, payload);
    ioInstance.to(`ride:${rideId}`).emit(SOCKET_EVENTS.RIDE_STATUS_UPDATED, payload);
  }
  if (riderId) {
    ioInstance.to(`user:${riderId}`).emit(SOCKET_EVENTS.RIDE_CANCELLED, payload);
    ioInstance.to(`user:${riderId}`).emit(SOCKET_EVENTS.RIDE_STATUS_UPDATED, payload);
  }
  if (driverId) {
    ioInstance.to(`user:${driverId}`).emit(SOCKET_EVENTS.RIDE_CANCELLED, payload);
    ioInstance.to(`user:${driverId}`).emit(SOCKET_EVENTS.RIDE_STATUS_UPDATED, payload);
  }
  if (rideId) {
    terminateRideRoom(rideId);
  }
}

module.exports = {
  setSocketServer,
  getSocketServer,
  clearSocketServer,
  emitRideStatusUpdate,
  emitDriverLocationAndEta,
  emitRideCancelled,
  terminateRideRoom,
  disconnectUserSockets,
};
