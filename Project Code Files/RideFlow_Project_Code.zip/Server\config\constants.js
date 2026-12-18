const ROLES = Object.freeze({
  RIDER: 'rider',
  DRIVER: 'driver',
  BUS_OPERATOR: 'bus_operator',
  ADMIN: 'admin',
});

const PUBLIC_REGISTER_ROLES = Object.freeze([ROLES.RIDER]);

const VERIFICATION_STATUS = Object.freeze({
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
});

const VEHICLE_TYPES = Object.freeze({
  BIKE: 'bike',
  AUTO: 'auto',
  CAB: 'cab',
});

const RIDE_STATUS = Object.freeze({
  REQUESTED: 'requested',
  ACCEPTED: 'accepted',
  ARRIVED: 'arrived',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

const BUS_TYPES = Object.freeze({
  STANDARD: 'standard',
  AC: 'ac',
  SLEEPER: 'sleeper',
  SEMI_SLEEPER: 'semi_sleeper',
});

const SCHEDULE_STATUS = Object.freeze({
  SCHEDULED: 'scheduled',
  BOARDING: 'boarding',
  DEPARTED: 'departed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

const BUS_BOOKING_STATUS = Object.freeze({
  PENDING_PAYMENT: 'pending_payment',
  CONFIRMED: 'confirmed',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
});

const SEAT_RESERVATION_STATUS = Object.freeze({
  HELD: 'held',
  BOOKED: 'booked',
});

const PAYMENT_BOOKING_TYPES = Object.freeze({
  RIDE: 'ride',
  BUS_BOOKING: 'bus_booking',
});

const PAYMENT_METHODS = Object.freeze({
  CASH: 'cash',
  SIMULATED_ONLINE: 'simulated_online',
  RAZORPAY: 'razorpay',
  QR_DEMO: 'qr_demo',
});

// Eligible payment methods for new bookings & account preference selections
const ELIGIBLE_PAYMENT_METHODS = Object.freeze([
  PAYMENT_METHODS.CASH,
  PAYMENT_METHODS.RAZORPAY,
]);

const PAYMENT_GATEWAYS = Object.freeze({
  NONE: 'none',
  RAZORPAY: 'razorpay',
});

const REFUND_STATUS = Object.freeze({
  NONE: 'none',
  PENDING: 'pending',
  PROCESSED: 'processed',
  FAILED: 'failed',
});

const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  SIMULATED_PAID: 'simulated_paid',
  FAILED: 'failed',
  REFUNDED: 'refunded',
});

const QR_DEMO_SESSION_STATUS = Object.freeze({
  ACTIVE: 'active',
  USED: 'used',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
});

// QR Demo session time-to-live (10 minutes)
const QR_DEMO_SESSION_TTL_MS = 10 * 60 * 1000;

// Temporary bus seat hold duration before unpaid reservation expires
const SEAT_HOLD_MINUTES = 5;
const SEAT_HOLD_MS = SEAT_HOLD_MINUTES * 60 * 1000;
const BUS_HOLD_MIN_PAYMENT_BUFFER_MS = 30 * 1000;

const SEAT_PREFERENCES = Object.freeze({
  ANY: 'any',
  WINDOW: 'window',
  AISLE: 'aisle',
  SLEEPER: 'sleeper',
});

const NOTIFICATION_TYPES = Object.freeze({
  RIDE_ACCEPTED: 'ride_accepted',
  RIDE_STATUS_UPDATED: 'ride_status_updated',
  RIDE_COMPLETED: 'ride_completed',
  RIDE_CANCELLED: 'ride_cancelled',
  DRIVER_VERIFICATION: 'driver_verification',
  OPERATOR_VERIFICATION: 'operator_verification',
  BUS_BOOKING_CONFIRMED: 'bus_booking_confirmed',
  BUS_BOOKING_CANCELLED: 'bus_booking_cancelled',
  BUS_BOOKING_EXPIRED: 'bus_booking_expired',
  PAYMENT_CAPTURED: 'payment_captured',
  PAYMENT_FAILED: 'payment_failed',
  PAYMENT_REFUNDED: 'payment_refunded',
  SUPPORT_TICKET_CREATED: 'support_ticket_created',
  SUPPORT_TICKET_REPLY: 'support_ticket_reply',
  SUPPORT_TICKET_UPDATED: 'support_ticket_updated',
});

const NOTIFICATION_ENTITY_TYPES = Object.freeze({
  NONE: 'none',
  RIDE: 'ride',
  DRIVER_PROFILE: 'driver_profile',
  BUS_OPERATOR: 'bus_operator',
  BUS_BOOKING: 'bus_booking',
  PAYMENT: 'payment',
  SUPPORT_TICKET: 'support_ticket',
});

const SUPPORT_CATEGORIES = Object.freeze({
  RIDE_ISSUE: 'ride_issue',
  BUS_BOOKING_ISSUE: 'bus_booking_issue',
  PAYMENT_ISSUE: 'payment_issue',
  ACCOUNT_ISSUE: 'account_issue',
  OTHER: 'other',
});

const SUPPORT_PRIORITIES = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
});

const SUPPORT_STATUSES = Object.freeze({
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
});

const SUPPORT_RELATED_TYPES = Object.freeze({
  NONE: 'none',
  RIDE: 'ride',
  BUS_BOOKING: 'bus_booking',
  PAYMENT: 'payment',
});

const CURRENCY = 'INR';

// Configurable sample local-ride fare rates (in INR)
const FARE_RATES = Object.freeze({
  [VEHICLE_TYPES.BIKE]: Object.freeze({ baseFare: 20, perKmRate: 8, minimumFare: 25 }),
  [VEHICLE_TYPES.AUTO]: Object.freeze({ baseFare: 30, perKmRate: 12, minimumFare: 35 }),
  [VEHICLE_TYPES.CAB]: Object.freeze({ baseFare: 50, perKmRate: 18, minimumFare: 65 }),
});

const AUTH_COOKIE_NAME = 'rideflow_token';
const CSRF_COOKIE_NAME = 'csrf_token';
const CSRF_HEADER_NAME = 'x-csrf-token';

const RIDER_CANCELLABLE_RIDE_STATUSES = Object.freeze([
  RIDE_STATUS.REQUESTED,
  RIDE_STATUS.ACCEPTED,
  RIDE_STATUS.ARRIVED,
]);

// Live driver location freshness & throttling rules
const LOCATION_MAX_AGE_MS = 2 * 60 * 1000;
const LOCATION_FUTURE_SKEW_MS = 30 * 1000;
const LOCATION_THROTTLE_MS = 3000;

// Approximate urban average speeds & straight-line detour multiplier (not road navigation)
const ETA_AVERAGE_SPEED_KMH = Object.freeze({
  [VEHICLE_TYPES.BIKE]: 26,
  [VEHICLE_TYPES.AUTO]: 22,
  [VEHICLE_TYPES.CAB]: 25,
});
const ETA_ROAD_DETOUR_FACTOR = 1.25;

const SOCKET_EVENTS = Object.freeze({
  RIDE_JOIN: 'ride:join',
  RIDE_LEAVE: 'ride:leave',
  DRIVER_LOCATION_UPDATE: 'driver:location:update',
  RIDE_STATUS_UPDATED: 'ride:status_updated',
  RIDE_CANCELLED: 'ride:cancelled',
  DRIVER_LOCATION_UPDATED: 'driver:location_updated',
  RIDE_ETA_UPDATED: 'ride:eta_updated',
  RIDE_ERROR: 'ride:error',
});

module.exports = {
  ROLES,
  PUBLIC_REGISTER_ROLES,
  VERIFICATION_STATUS,
  VEHICLE_TYPES,
  RIDE_STATUS,
  BUS_TYPES,
  SCHEDULE_STATUS,
  BUS_BOOKING_STATUS,
  SEAT_RESERVATION_STATUS,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_METHODS,
  ELIGIBLE_PAYMENT_METHODS,
  PAYMENT_GATEWAYS,
  REFUND_STATUS,
  PAYMENT_STATUS,
  QR_DEMO_SESSION_STATUS,
  QR_DEMO_SESSION_TTL_MS,
  SEAT_HOLD_MINUTES,
  SEAT_HOLD_MS,
  BUS_HOLD_MIN_PAYMENT_BUFFER_MS,
  SEAT_PREFERENCES,
  NOTIFICATION_TYPES,
  NOTIFICATION_ENTITY_TYPES,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  SUPPORT_RELATED_TYPES,
  CURRENCY,
  FARE_RATES,
  AUTH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  RIDER_CANCELLABLE_RIDE_STATUSES,
  LOCATION_MAX_AGE_MS,
  LOCATION_FUTURE_SKEW_MS,
  LOCATION_THROTTLE_MS,
  ETA_AVERAGE_SPEED_KMH,
  ETA_ROAD_DETOUR_FACTOR,
  SOCKET_EVENTS,
};
