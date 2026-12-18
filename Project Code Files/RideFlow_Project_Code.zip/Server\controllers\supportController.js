const supportService = require('../services/supportService');

/**
 * POST /api/support/tickets
 */
async function createTicket(req, res) {
  const result = await supportService.createSupportTicket(req.user, req.body);

  res.status(201).json({
    success: true,
    message: 'Support ticket created',
    data: result,
  });
}

/**
 * GET /api/support/tickets
 */
async function listMyTickets(req, res) {
  const result = await supportService.listMySupportTickets(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/support/tickets/:id
 */
async function getMyTicket(req, res) {
  const result = await supportService.getMySupportTicketById(req.user._id, req.params.id);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * POST /api/support/tickets/:id/replies
 */
async function replyToMyTicket(req, res) {
  const result = await supportService.addCustomerReply(req.user, req.params.id, req.body);

  res.status(201).json({
    success: true,
    message: 'Reply added to ticket',
    data: result,
  });
}

module.exports = {
  createTicket,
  listMyTickets,
  getMyTicket,
  replyToMyTicket,
};
