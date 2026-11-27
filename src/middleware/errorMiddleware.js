const ApiError = require('../utils/ApiError');

const notFoundHandler = (req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

// Centralized error handler normalizing Mongoose, JWT, and custom ApiErrors
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errors = err.errors || [];

  // Invalid MongoDB ObjectId cast
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier provided for field '${err.path}': ${err.value}`;
  }

  // MongoDB duplicate key constraint (code 11000)
  if (err.code === 11000) {
    statusCode = 409;
    const duplicateFields = Object.keys(err.keyValue || {}).join(', ');
    message = `Duplicate record conflict on field(s): ${duplicateFields}`;
  }

  // Mongoose schema validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Database validation error';
    errors = Object.values(err.errors).map((val) => ({
      field: val.path,
      message: val.message
    }));
  }

  const payload = {
    success: false,
    message,
    ...(errors.length > 0 ? { errors } : {}),
    ...(process.env.NODE_ENV === 'development' && statusCode === 500 ? { stack: err.stack } : {})
  };

  res.status(statusCode).json(payload);
};

module.exports = { notFoundHandler, errorHandler };
