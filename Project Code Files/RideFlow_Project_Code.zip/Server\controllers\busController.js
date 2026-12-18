const busService = require('../services/busService');
const { generateSeatLayout } = require('../utils/seatLayout');

function previewLayout(req, res) {
  const { totalSeats, busType } = req.query;
  const seatLayout = generateSeatLayout(totalSeats, busType);

  res.status(200).json({
    success: true,
    data: {
      totalSeats,
      busType,
      seatLayout,
    },
  });
}

async function create(req, res) {
  const bus = await busService.createBus(req.busOperator._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Bus created successfully',
    data: { bus },
  });
}

async function list(req, res) {
  const result = await busService.listOperatorBuses(req.busOperator._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function getOne(req, res) {
  const bus = await busService.getOperatorBusById(req.busOperator._id, req.params.id);

  res.status(200).json({
    success: true,
    data: { bus },
  });
}

async function update(req, res) {
  const bus = await busService.updateOperatorBus(req.busOperator._id, req.params.id, req.body);

  res.status(200).json({
    success: true,
    message: 'Bus updated successfully',
    data: { bus },
  });
}

async function updateStatus(req, res) {
  const bus = await busService.updateOperatorBusStatus(
    req.busOperator._id,
    req.params.id,
    req.body.isActive
  );

  res.status(200).json({
    success: true,
    message: `Bus ${bus.isActive ? 'activated' : 'deactivated'} successfully`,
    data: { bus },
  });
}

module.exports = {
  previewLayout,
  create,
  list,
  getOne,
  update,
  updateStatus,
};
