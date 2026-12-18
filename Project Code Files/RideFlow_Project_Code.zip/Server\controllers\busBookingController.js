const busBookingService = require('../services/busBookingService');

async function createHold(req, res) {
  const booking = await busBookingService.createBusSeatHold(req.user._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Seats held for 5 minutes. Confirm your booking before the hold expires.',
    data: { booking },
  });
}

async function confirm(req, res) {
  const booking = await busBookingService.confirmBusBooking(req.user._id, req.params.id);

  res.status(200).json({
    success: true,
    message: 'Bus booking confirmed successfully',
    data: { booking },
  });
}

async function listMy(req, res) {
  const result = await busBookingService.listRiderBusBookings(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function getOne(req, res) {
  const booking = await busBookingService.getRiderBusBookingById(req.user._id, req.params.id);

  res.status(200).json({
    success: true,
    data: { booking },
  });
}

async function cancel(req, res) {
  const booking = await busBookingService.cancelBusBooking(req.user._id, req.params.id);

  res.status(200).json({
    success: true,
    message: 'Bus booking cancelled and seats released',
    data: { booking },
  });
}

module.exports = {
  createHold,
  confirm,
  listMy,
  getOne,
  cancel,
};
