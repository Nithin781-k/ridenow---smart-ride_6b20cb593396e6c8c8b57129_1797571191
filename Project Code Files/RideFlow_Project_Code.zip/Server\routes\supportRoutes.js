const express = require('express');
const supportController = require('../controllers/supportController');
const { protect } = require('../middleware/authMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  createSupportTicketSchema,
  mySupportTicketsQuerySchema,
  customerSupportReplySchema,
} = require('../utils/validators');

const router = express.Router();

router.use(protect);

router.post(
  '/tickets',
  csrfProtect,
  validate(createSupportTicketSchema),
  supportController.createTicket
);

router.get(
  '/tickets',
  validate(mySupportTicketsQuerySchema, 'query'),
  supportController.listMyTickets
);

router.get('/tickets/:id', supportController.getMyTicket);

router.post(
  '/tickets/:id/replies',
  csrfProtect,
  validate(customerSupportReplySchema),
  supportController.replyToMyTicket
);

module.exports = router;
