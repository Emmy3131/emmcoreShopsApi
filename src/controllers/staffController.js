const mongoose = require("mongoose");
const User = require("../models/UserModel");
const AppError = require("../utils/appError");
const catchAsync = require("../utils/catchAsync");

// Available Assistant Admin profiles and their default permissions.
const PROFILE_PERMISSIONS = {
  "product-manager": [
    "products:read",
    "products:create",
    "products:update",
    "products:delete",
  ],

  "order-manager": ["orders:read", "orders:update"],

  "customer-relations-manager": ["customers:read", "customers:update"],
};

const VALID_PROFILES = [...Object.keys(PROFILE_PERMISSIONS), "custom"];

const VALID_PERMISSIONS = [
  "products:read",
  "products:create",
  "products:update",
  "products:delete",
  "orders:read",
  "orders:update",
  "customers:read",
  "customers:update",
];

const STAFF_SELECT = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "country",
  "address",
  "dateOfBirth",
  "gender",
  "role",
  "permissions",
  "staffProfile",
  "staffSlot",
  "status",
  "isOnline",
  "lastSeen",
  "createdAt",
  "updatedAt",
].join(" ");

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const findAssistantAdmin = async (id) => {
  if (!isValidId(id)) {
    throw new AppError("Invalid Assistant Admin ID.", 400);
  }

  const staff = await User.findOne({
    _id: id,
    role: "subadmin",
  });

  if (!staff) {
    throw new AppError("Assistant Admin not found.", 404);
  }

  return staff;
};

const validatePermissions = (permissions) => {
  if (!Array.isArray(permissions)) {
    throw new AppError("Permissions must be an array.", 400);
  }

  const invalidPermissions = permissions.filter(
    (permission) => !VALID_PERMISSIONS.includes(permission),
  );

  if (invalidPermissions.length > 0) {
    throw new AppError(
      `Invalid permissions: ${invalidPermissions.join(", ")}`,
      400,
    );
  }

  return [...new Set(permissions)];
};

const applyProfile = (staff, profile, permissions) => {
  if (!VALID_PROFILES.includes(profile)) {
    throw new AppError("Invalid Assistant Admin profile.", 400);
  }

  staff.staffProfile = profile;

  if (profile === "custom") {
    if (!Array.isArray(permissions)) {
      throw new AppError(
        "Provide a permissions array for a custom profile.",
        400,
      );
    }

    staff.permissions = validatePermissions(permissions);
    return;
  }

  staff.permissions = [...PROFILE_PERMISSIONS[profile]];
};

// CREATE ASSISTANT ADMIN
exports.createStaff = catchAsync(async (req, res, next) => {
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
    staffProfile,
    permissions,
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
    !dateOfBirth ||
    !staffProfile
  ) {
    return next(
      new AppError("Please provide all required Assistant Admin details.", 400),
    );
  }

  if (password !== passwordConfirm) {
    return next(new AppError("Passwords do not match.", 400));
  }

  if (
    password.length < 8 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return next(
      new AppError(
        "Password must contain at least 8 characters, including an uppercase letter, a lowercase letter, a number, and a special character.",
        400,
      ),
    );
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedPhone = String(phone).trim();

  const existingStaffAccount = await User.findOne({
    $or: [{ email: normalizedEmail }, { phone: normalizedPhone }],
  });

  if (existingStaffAccount) {
    return next(
      new AppError(
        "An account with this email or phone number already exists.",
        409,
      ),
    );
  }

  const parsedDate = new Date(dateOfBirth);

  if (Number.isNaN(parsedDate.getTime()) || parsedDate >= new Date()) {
    return next(
      new AppError("Please provide a valid date of birth in the past.", 400),
    );
  }

  if (!VALID_PROFILES.includes(staffProfile)) {
    return next(new AppError("Invalid Assistant Admin profile.", 400));
  }

  // Find the first available slot: 1, 2, or 3.
  const existingStaff = await User.find({
    role: "subadmin",
  }).select("staffSlot");

  const occupiedSlots = existingStaff.map((staff) => staff.staffSlot);

  const availableSlot = [1, 2, 3].find((slot) => !occupiedSlots.includes(slot));

  if (!availableSlot) {
    return next(
      new AppError(
        "The maximum of three Assistant Admin accounts has been reached.",
        400,
      ),
    );
  }

  // Build permissions from the selected profile.
  let assignedPermissions;

  if (staffProfile === "custom") {
    if (!Array.isArray(permissions)) {
      return next(
        new AppError(
          "Provide permissions when creating a custom Assistant Admin.",
          400,
        ),
      );
    }

    assignedPermissions = validatePermissions(permissions);
  } else {
    assignedPermissions = [...PROFILE_PERMISSIONS[staffProfile]];
  }

  try {
    const staff = await User.create({
      firstName,
      lastName,
      email: normalizedEmail,
      phone: normalizedPhone,
      password,
      passwordConfirm,
      country,
      address,
      dateOfBirth: parsedDate,
      gender,
      role: "subadmin",
      staffProfile,
      staffSlot: availableSlot,
      permissions: assignedPermissions,
      status: "active",
    });

    const safeStaff = await User.findById(staff._id).select(STAFF_SELECT);

    res.status(201).json({
      status: "success",
      message: "Assistant Admin created successfully.",
      data: {
        staff: safeStaff,
      },
    });
  } catch (error) {
    // Handles simultaneous requests trying to claim the same slot.
    if (error.code === 11000 && error.keyPattern?.staffSlot) {
      return next(
        new AppError(
          "That Assistant Admin slot was just taken. Please try again.",
          409,
        ),
      );
    }

    throw error;
  }
});

// GET ALL ASSISTANT ADMINS
exports.getAllStaff = catchAsync(async (req, res, next) => {
  const staff = await User.find({
    role: "subadmin",
  })
    .select(STAFF_SELECT)
    .sort({ staffSlot: 1 });

  res.status(200).json({
    status: "success",
    results: staff.length,
    data: {
      staff,
    },
  });
});

// GET ONE ASSISTANT ADMIN
exports.getStaff = catchAsync(async (req, res, next) => {
  const staff = await findAssistantAdmin(req.params.id);

  res.status(200).json({
    status: "success",
    data: {
      staff: await User.findById(staff._id).select(STAFF_SELECT),
    },
  });
});

// UPDATE ASSISTANT ADMIN
exports.updateStaff = catchAsync(async (req, res, next) => {
  const staff = await findAssistantAdmin(req.params.id);

  const {
    firstName,
    lastName,
    email,
    phone,
    country,
    address,
    dateOfBirth,
    gender,
    staffProfile,
    permissions,
  } = req.body;

  // Update ordinary profile fields using an allowlist.
  const allowedFields = {
    firstName,
    lastName,
    email,
    phone,
    country,
    address,
    gender,
  };

  Object.entries(allowedFields).forEach(([key, value]) => {
    if (value !== undefined) {
      staff[key] = value;
    }
  });

  if (dateOfBirth !== undefined) {
    const parsedDate = new Date(dateOfBirth);

    if (Number.isNaN(parsedDate.getTime()) || parsedDate >= new Date()) {
      return next(
        new AppError("Please provide a valid date of birth in the past.", 400),
      );
    }

    staff.dateOfBirth = parsedDate;
  }

  // Update profile and permissions.
  if (staffProfile !== undefined) {
    applyProfile(staff, staffProfile, permissions);
  } else if (permissions !== undefined) {
    staff.staffProfile = "custom";
    staff.permissions = validatePermissions(permissions);
  }

  await staff.save();

  const safeStaff = await User.findById(staff._id).select(STAFF_SELECT);

  res.status(200).json({
    status: "success",
    message: "Assistant Admin updated successfully.",
    data: {
      staff: safeStaff,
    },
  });
});

// ACTIVATE OR DEACTIVATE ASSISTANT ADMIN
exports.toggleStaffStatus = catchAsync(async (req, res, next) => {
  const staff = await findAssistantAdmin(req.params.id);

  staff.status = staff.status === "active" ? "inactive" : "active";

  await staff.save();

  const safeStaff = await User.findById(staff._id).select(STAFF_SELECT);

  res.status(200).json({
    status: "success",
    message: `Assistant Admin ${
      staff.status === "active" ? "activated" : "deactivated"
    } successfully.`,
    data: {
      staff: safeStaff,
    },
  });
});

// DELETE ASSISTANT ADMIN
exports.deleteStaff = catchAsync(async (req, res, next) => {
  const staff = await findAssistantAdmin(req.params.id);

  await staff.deleteOne();

  res.status(200).json({
    status: "success",
    message: "Assistant Admin deleted successfully.",
  });
});
