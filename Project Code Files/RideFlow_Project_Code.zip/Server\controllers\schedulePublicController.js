const busBookingService = require('../services/busBookingService');

async function search(req, res) {
  const result = await busBookingService.searchPublicSchedules(req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function getDetails(req, res) {
  const result = await busBookingService.getPublicScheduleDetails(req.params.id);

  res.status(200).json({
    success: true,
    data: result,
  });
}

module.exports = {
  search,
  getDetails,
};
