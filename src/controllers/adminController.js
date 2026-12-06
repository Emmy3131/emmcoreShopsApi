const mongoose = require("mongoose");
const User = require("../models/UserModel");
const AppError = require("../utils/appError");
const catchAsync = require("../utils/catchAsync");

const ADMIN_SELECT = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "country",
  "address",
  "dateOfBirth",
  "gender",
  "role",
  "status",
  "isOnline",
  "lastSeen",
  "createdAt",
  "updatedAt",
].join(" ");

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// Find only regular Admin accounts.
// This prevents Super Admin or Assistant Admin accounts
// from being edited through these endpoints.
const findAdmin = async (id) => {
  if (!isValidId(id)) {
    throw new AppError("Invalid Admin ID.", 400);
  }

  const admin = await User.findOne({
    _id: id,
    role: "admin",
  });

  if (!admin) {
    throw new AppError("Admin account not found.", 404);
  }

  return admin;
};

const validateDateOfBirth = (dateOfBirth) => {
  const parsedDate = new Date(dateOfBirth);

  if (
    !dateOfBirth ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate >= new Date()
  ) {
    throw new AppError(
      "Please provide a valid date of birth in the past.",
      400,
    );
  }

  return parsedDate;
};

const handleDuplicateError = (error, next) => {
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0];

    if (field === "email") {
      return next(
        new AppError("This email address is already registered.", 409),
      );
    }

    if (field === "phone") {
      return next(
        new AppError("This phone number is already registered.", 409),
      );
    }

    return next(
      new AppError("An account with these details already exists.", 409),
    );
  }

  return next(error);
};

// ============================================
// CREATE ADMIN
// POST /api/v1/admin-accounts
// ============================================
exports.createAdmin = catchAsync(async (req, res, next) => {
  const {
    firstName,
    lastName,
    email,
    password,
    passwordConfirm,
    phone,
    country,
    address,
    dateOfBirth,
    gender,
  } = req.body;

  if (
    !firstName ||
    !lastName ||
    !email ||
    !password ||
    !passwordConfirm ||
    !phone ||
    !country ||
    !address ||
    !dateOfBirth
  ) {
    return next(
      new AppError("Please provide all required Admin account details.", 400),
    );
  }

  if (password !== passwordConfirm) {
    return next(new AppError("Passwords do not match.", 400));
  }

  // Enforce strong password requirements.
  const isStrongPassword =
    typeof password === "string" &&
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password);

  if (!isStrongPassword) {
    return next(
      new AppError(
        "Password must contain at least 8 characters, one uppercase letter, one lowercase letter, one number, and one special character.",
        400,
      ),
    );
  }

  let parsedDate;

  try {
    parsedDate = validateDateOfBirth(dateOfBirth);
  } catch (error) {
    return next(error);
  }

  try {
    const admin = await User.create({
      firstName,
      lastName,
      email: email.trim().toLowerCase(),
      password,
      passwordConfirm,
      phone,
      country,
      address,
      dateOfBirth: parsedDate,
      gender,
      role: "admin",
      permissions: [],
      status: "active",
    });

    const safeAdmin = await User.findById(admin._id).select(ADMIN_SELECT);

    return res.status(201).json({
      status: "success",
      message: "Admin account created successfully.",
      data: {
        admin: safeAdmin,
      },
    });
  } catch (error) {
    return handleDuplicateError(error, next);
  }
});

// ============================================
// GET ALL ADMIN ACCOUNTS
// GET /api/v1/admin-accounts
// ============================================
exports.getAllAdmins = catchAsync(async (req, res, next) => {
  const admins = await User.find({
    role: "admin",
  })
    .select(ADMIN_SELECT)
    .sort({ createdAt: -1 });

  res.status(200).json({
    status: "success",
    results: admins.length,
    data: {
      admins,
    },
  });
});

// ============================================
// GET ONE ADMIN
// GET /api/v1/admin-accounts/:id
// ============================================
exports.getAdmin = catchAsync(async (req, res, next) => {
  const admin = await findAdmin(req.params.id);

  const safeAdmin = await User.findById(admin._id).select(ADMIN_SELECT);

  res.status(200).json({
    status: "success",
    data: {
      admin: safeAdmin,
    },
  });
});

// ============================================
// UPDATE ADMIN
// PATCH /api/v1/admin-accounts/:id
// ============================================
exports.updateAdmin = catchAsync(async (req, res, next) => {
  const admin = await findAdmin(req.params.id);

  const {
    firstName,
    lastName,
    email,
    phone,
    country,
    address,
    dateOfBirth,
    gender,
  } = req.body;

  // Only these profile fields can be updated.
  // Role, permissions, wallet, referral and account privileges
  // cannot be changed through this endpoint.
  const allowedFields = {
    firstName,
    lastName,
    email: typeof email === "string" ? email.trim().toLowerCase() : email,
    phone,
    country,
    address,
    gender,
  };

  Object.entries(allowedFields).forEach(([key, value]) => {
    if (value !== undefined) {
      admin[key] = value;
    }
  });

  if (dateOfBirth !== undefined) {
    try {
      admin.dateOfBirth = validateDateOfBirth(dateOfBirth);
    } catch (error) {
      return next(error);
    }
  }

  try {
    await admin.save();

    const safeAdmin = await User.findById(admin._id).select(ADMIN_SELECT);

    return res.status(200).json({
      status: "success",
      message: "Admin account updated successfully.",
      data: {
        admin: safeAdmin,
      },
    });
  } catch (error) {
    return handleDuplicateError(error, next);
  }
});

// ============================================
// ACTIVATE / DEACTIVATE ADMIN
// PATCH /api/v1/admin-accounts/:id/toggle-status
// ============================================
exports.toggleAdminStatus = catchAsync(async (req, res, next) => {
  const admin = await findAdmin(req.params.id);

  admin.status = admin.status === "active" ? "inactive" : "active";

  await admin.save();

  const safeAdmin = await User.findById(admin._id).select(ADMIN_SELECT);

  res.status(200).json({
    status: "success",
    message: `Admin account ${
      admin.status === "active" ? "activated" : "deactivated"
    } successfully.`,
    data: {
      admin: safeAdmin,
    },
  });
});

// ============================================
// DELETE ADMIN
// DELETE /api/v1/admin-accounts/:id
// ============================================
exports.deleteAdmin = catchAsync(async (req, res, next) => {
  const admin = await findAdmin(req.params.id);

  await admin.deleteOne();

  res.status(200).json({
    status: "success",
    message: "Admin account deleted successfully.",
  });
});
