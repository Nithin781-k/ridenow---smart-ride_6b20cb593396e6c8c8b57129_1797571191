/**
 * Handles requests to undefined API routes.
 */
function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  res.status(404);
  next(error);
}

const MONGO_DRIVER_ERROR_NAMES = new Set([
  'MongooseServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoServerSelectionError',
  'MongoTimeoutError',
  'MongoAPIError',
  'MongoWaitQueueTimeoutError',
]);

function isDatabaseConnectivityError(err) {
  if (!err) return false;
  if (MONGO_DRIVER_ERROR_NAMES.has(err.name)) return true;
  if (err.name === 'MongooseError' && /buffering timed out|connect/i.test(err.message || '')) {
    return true;
  }
  if (err.name === 'MongoServerError' && (err.code === 18 || err.code === 8000 || /bad auth|authentication failed/i.test(err.message || ''))) {
    return true;
  }
  return false;
}

/**
 * Centralized Express error handler returning structured JSON without leaking stack traces in production.
 */
function errorHandler(err, req, res, _next) {
  let statusCode =
    err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  let message = err.message || 'Internal server error';

  if (err.code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys(err.keyPattern || {})[0];
    message = duplicateField
      ? `An account or record with that ${duplicateField} already exists`
      : 'Duplicate value conflicts with an existing record';
  } else if (isDatabaseConnectivityError(err)) {
    statusCode = 503;
    message = 'Database service is temporarily unavailable. Please try again shortly.';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors || {})
      .map((item) => item.message)
      .join(', ') || 'Validation failed';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'identifier'} format`;
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(err.details && { details: err.details }),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

module.exports = {
  notFound,
  errorHandler,
};
