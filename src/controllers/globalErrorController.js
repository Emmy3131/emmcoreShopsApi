const AppError = require("../utils/appError");

// ==========================
// DEV ERROR
// ==========================

const sendErrorDev = (err, res) => {
  res.status(err.statusCode).json({
    status: err.status,
    message: err.message,
    error: err,
    stack: err.stack,
  });
};

// ==========================
// PROD ERROR
// ==========================

const sendErrorProd = (err, res) => {
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
      errors: err,
    });
  }

  console.error("ERROR", err);

  return res.status(500).json({
    status: "error",
    message: "Something went wrong!",
  });
};

// ==========================
// DATABASE ERROR HANDLERS
// ==========================

// Invalid ID
const handleCastErrorDB = (err) => {
  const message = `Invalid ${err.path}: ${err.value}`;
  return new AppError(message, 400);
};

// Duplicate fields
const handleDuplicateFieldsDB = (err) => {
  const value = Object.values(err.keyValue)[0];

  const message = `Duplicate field value: ${value}. Please use another value`;

  return new AppError(message, 400);
};

// Validation error
const handleValidationErrorDB = (err) => {
  const errors = Object.values(err.errors).reduce((acc, el) => {
    acc[el.path] = el.message;
    return acc;
  }, {});

  return new AppError("Invalid input data.", 400, errors);
};

// ==========================
// JWT ERROR HANDLERS
// ==========================

const handleJWTError = () =>
  new AppError(
    "Your session is invalid. Please log in again to continue.",
    401,
  );

const handleExpireJWT = () =>
  new AppError(
    "Your session has expired. Please log in again to continue.",
    401,
  );

// ==========================
// GLOBAL ERROR HANDLER
// ==========================

module.exports = (err, req, res, next) => {
  // Default values
  err.statusCode = err.statusCode || 500;
  err.status = err.status || "error";

  let error = err;

  // ==========================
  // HANDLE JWT ERRORS
  // IN BOTH DEVELOPMENT AND PRODUCTION
  // ==========================

  if (err.name === "TokenExpiredError") {
    error = handleExpireJWT();
  } else if (err.name === "JsonWebTokenError") {
    error = handleJWTError();
  }

  // ==========================
  // DEVELOPMENT
  // ==========================

  if (process.env.NODE_ENV === "development") {
    return sendErrorDev(error, res);
  }

  // ==========================
  // PRODUCTION
  // ==========================

  if (process.env.NODE_ENV === "production") {
    if (err.name === "CastError") {
      error = handleCastErrorDB(err);
    }

    if (err.code === 11000) {
      error = handleDuplicateFieldsDB(err);
    }

    if (err.name === "ValidationError") {
      error = handleValidationErrorDB(err);
    }

    return sendErrorProd(error, res);
  }

  // Fallback for other environments
  return sendErrorProd(error, res);
};
