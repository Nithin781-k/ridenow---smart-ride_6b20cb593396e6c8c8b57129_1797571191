const express = require('express');
const adminController = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  adminUsersQuerySchema,
  adminDriverListQuerySchema,
  verifyDriverSchema,
  adminOperatorListQuerySchema,
  verifyOperatorSchema,
  adminFleetQuerySchema,
  adminRidesQuerySchema,
  adminBusBookingsQuerySchema,
  adminPaymentsQuerySchema,
  adminSupportTicketsQuerySchema,
  adminSupportReplySchema,
  adminUpdateSupportStatusSchema,
  toggleActiveStatusSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.use(protect, authorize(ROLES.ADMIN));

// Users
router.get('/users', validate(adminUsersQuerySchema, 'query'), adminController.listUsers);
router.get('/users/:id', adminController.getUserDetails);
router.patch(
  '/users/:id/status',
  csrfProtect,
  validate(toggleActiveStatusSchema),
  adminController.updateUserStatus
);

// Drivers
router.get(
  '/drivers',
  validate(adminDriverListQuerySchema, 'query'),
  adminController.listDrivers
);
router.get('/drivers/:id', adminController.getDriverDetails);
router.patch(
  '/drivers/:id/status',
  csrfProtect,
  validate(toggleActiveStatusSchema),
  adminController.updateDriverStatus
);
router.patch(
  '/drivers/:id/verify',
  csrfProtect,
  validate(verifyDriverSchema),
  adminController.verifyDriver
);

// Bus Operators
router.get(
  '/operators',
  validate(adminOperatorListQuerySchema, 'query'),
  adminController.listOperators
);
router.get('/operators/:id', adminController.getOperatorDetails);
router.patch(
  '/operators/:id/status',
  csrfProtect,
  validate(toggleActiveStatusSchema),
  adminController.updateOperatorStatus
);
router.patch(
  '/operators/:id/verify',
  csrfProtect,
  validate(verifyOperatorSchema),
  adminController.verifyOperator
);

// Fleet Oversight (Read-Only)
router.get('/fleet', validate(adminFleetQuerySchema, 'query'), adminController.listFleet);

// Batch 2: Platform Analytics & Read-Only Monitoring
router.get('/analytics', adminController.getAnalytics);

router.get('/rides', validate(adminRidesQuerySchema, 'query'), adminController.listRides);
router.get('/rides/:id', adminController.getRideDetails);

router.get(
  '/bus-bookings',
  validate(adminBusBookingsQuerySchema, 'query'),
  adminController.listBusBookings
);
router.get('/bus-bookings/:id', adminController.getBusBookingDetails);

router.get('/payments', validate(adminPaymentsQuerySchema, 'query'), adminController.listPayments);
router.get('/payments/:id', adminController.getPaymentDetails);

// Support & Complaint Management
router.get(
  '/support/tickets',
  validate(adminSupportTicketsQuerySchema, 'query'),
  adminController.listSupportTickets
);
router.get('/support/tickets/:id', adminController.getSupportTicketDetails);
router.post(
  '/support/tickets/:id/replies',
  csrfProtect,
  validate(adminSupportReplySchema),
  adminController.replySupportTicket
);
router.patch(
  '/support/tickets/:id/status',
  csrfProtect,
  validate(adminUpdateSupportStatusSchema),
  adminController.updateSupportTicketStatus
);

module.exports = router;
