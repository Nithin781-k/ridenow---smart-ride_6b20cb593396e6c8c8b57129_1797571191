const routeService = require('../services/routeService');

async function create(req, res) {
  const route = await routeService.createRoute(req.busOperator._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Route created successfully',
    data: { route },
  });
}

async function list(req, res) {
  const result = await routeService.listOperatorRoutes(req.busOperator._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function getOne(req, res) {
  const route = await routeService.getOperatorRouteById(req.busOperator._id, req.params.id);

  res.status(200).json({
    success: true,
    data: { route },
  });
}

async function update(req, res) {
  const route = await routeService.updateOperatorRoute(
    req.busOperator._id,
    req.params.id,
    req.body
  );

  res.status(200).json({
    success: true,
    message: 'Route updated successfully',
    data: { route },
  });
}

async function updateStatus(req, res) {
  const route = await routeService.updateOperatorRouteStatus(
    req.busOperator._id,
    req.params.id,
    req.body.isActive
  );

  res.status(200).json({
    success: true,
    message: `Route ${route.isActive ? 'activated' : 'deactivated'} successfully`,
    data: { route },
  });
}

module.exports = {
  create,
  list,
  getOne,
  update,
  updateStatus,
};
