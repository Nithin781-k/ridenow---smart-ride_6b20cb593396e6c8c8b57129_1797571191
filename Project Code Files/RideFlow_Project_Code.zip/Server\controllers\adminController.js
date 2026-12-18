const adminService = require('../services/adminService');
const adminMonitoringService = require('../services/adminMonitoringService');
const supportService = require('../services/supportService');

async function listUsers(req, res) {
  const result = await adminService.listUsers(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getUserDetails(req, res) {
  const result = await adminService.getUserDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function updateUserStatus(req, res) {
  const result = await adminService.updateUserStatus(
    req.user._id,
    req.params.id,
    req.body.isActive
  );
  res.status(200).json({
    success: true,
    message: `User account ${result.user.isActive ? 'activated' : 'deactivated'} successfully`,
    data: result,
  });
}

async function listDrivers(req, res) {
  const result = await adminService.listDriverApplications(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getDriverDetails(req, res) {
  const result = await adminService.getDriverDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function updateDriverStatus(req, res) {
  const result = await adminService.updateDriverAccountStatus(
    req.user._id,
    req.params.id,
    req.body.isActive
  );
  res.status(200).json({
    success: true,
    message: `Driver account ${result.user.isActive ? 'activated' : 'deactivated'} successfully`,
    data: result,
  });
}

async function verifyDriver(req, res) {
  const result = await adminService.verifyDriverApplication(
    req.user._id,
    req.params.id,
    req.body
  );
  res.status(200).json({
    success: true,
    message: `Driver application ${result.profile.verificationStatus}`,
    data: result,
  });
}

async function listOperators(req, res) {
  const result = await adminService.listBusOperatorApplications(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getOperatorDetails(req, res) {
  const result = await adminService.getBusOperatorDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function updateOperatorStatus(req, res) {
  const result = await adminService.updateBusOperatorStatus(
    req.user._id,
    req.params.id,
    req.body.isActive
  );
  res.status(200).json({
    success: true,
    message: `Bus operator account ${result.operator.isActive ? 'activated' : 'deactivated'} successfully`,
    data: result,
  });
}

async function verifyOperator(req, res) {
  const result = await adminService.verifyBusOperatorApplication(
    req.user._id,
    req.params.id,
    req.body
  );
  res.status(200).json({
    success: true,
    message: `Bus operator application ${result.operator.verificationStatus}`,
    data: result,
  });
}

async function listFleet(req, res) {
  const result = await adminService.listAdminFleet(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getAnalytics(_req, res) {
  const result = await adminMonitoringService.getAdminPlatformAnalytics();
  res.status(200).json({ success: true, data: result });
}

async function listRides(req, res) {
  const result = await adminMonitoringService.listAdminRides(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getRideDetails(req, res) {
  const result = await adminMonitoringService.getAdminRideDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function listBusBookings(req, res) {
  const result = await adminMonitoringService.listAdminBusBookings(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getBusBookingDetails(req, res) {
  const result = await adminMonitoringService.getAdminBusBookingDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function listPayments(req, res) {
  const result = await adminMonitoringService.listAdminPayments(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getPaymentDetails(req, res) {
  const result = await adminMonitoringService.getAdminPaymentDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function listSupportTickets(req, res) {
  const result = await supportService.listAdminSupportTickets(req.query);
  res.status(200).json({ success: true, data: result });
}

async function getSupportTicketDetails(req, res) {
  const result = await supportService.getAdminSupportTicketById(req.params.id);
  res.status(200).json({ success: true, data: result });
}

async function replySupportTicket(req, res) {
  const result = await supportService.addAdminSupportReply(
    req.user,
    req.params.id,
    req.body
  );
  res.status(201).json({
    success: true,
    message: req.body.isInternal ? 'Internal admin note added' : 'Reply sent to user',
    data: result,
  });
}

async function updateSupportTicketStatus(req, res) {
  const result = await supportService.updateAdminSupportTicketStatus(
    req.user,
    req.params.id,
    req.body
  );
  res.status(200).json({
    success: true,
    message: `Ticket status updated to ${result.ticket.status}`,
    data: result,
  });
}

module.exports = {
  listUsers,
  getUserDetails,
  updateUserStatus,
  listDrivers,
  getDriverDetails,
  updateDriverStatus,
  verifyDriver,
  listOperators,
  getOperatorDetails,
  updateOperatorStatus,
  verifyOperator,
  listFleet,
  getAnalytics,
  listRides,
  getRideDetails,
  listBusBookings,
  getBusBookingDetails,
  listPayments,
  getPaymentDetails,
  listSupportTickets,
  getSupportTicketDetails,
  replySupportTicket,
  updateSupportTicketStatus,
};
