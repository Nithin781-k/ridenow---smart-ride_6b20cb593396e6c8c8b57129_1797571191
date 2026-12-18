const scheduleService = require('../services/scheduleService');

async function create(req, res) {
  const schedule = await scheduleService.createSchedule(req.busOperator._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Schedule created successfully',
    data: { schedule },
  });
}

async function list(req, res) {
  const result = await scheduleService.listOperatorSchedules(req.busOperator._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function getOne(req, res) {
  const schedule = await scheduleService.getOperatorScheduleById(req.busOperator._id, req.params.id);

  res.status(200).json({
    success: true,
    data: { schedule },
  });
}

async function update(req, res) {
  const schedule = await scheduleService.updateOperatorSchedule(
    req.busOperator._id,
    req.params.id,
    req.body
  );

  res.status(200).json({
    success: true,
    message: 'Schedule updated successfully',
    data: { schedule },
  });
}

async function updateStatus(req, res) {
  const schedule = await scheduleService.updateOperatorScheduleStatus(
    req.busOperator._id,
    req.params.id,
    req.body.status
  );

  res.status(200).json({
    success: true,
    message: `Schedule marked as ${schedule.status}`,
    data: { schedule },
  });
}

module.exports = {
  create,
  list,
  getOne,
  update,
  updateStatus,
};
