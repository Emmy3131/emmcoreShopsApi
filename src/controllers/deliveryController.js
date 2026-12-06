const mongoose = require("mongoose");

const DeliveryZone = require("../models/DeliveryZoneModel");

const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");

/*
=====================================================
HELPERS
=====================================================
*/

const isValidObjectId = (id) => mongoose.isValidObjectId(id);

const isValidState = (state) => {
  const allowedStates = DeliveryZone.schema.path("state").enumValues;

  return allowedStates.includes(state);
};

const isDuplicateKeyError = (error) => error?.code === 11000;

/*
=====================================================
INITIALIZE ALL NIGERIAN DELIVERY ZONES
=====================================================
*/

exports.initializeDeliveryZones = catchAsync(async (req, res, next) => {
  // Get the 36 states and FCT directly from the model enum.
  const states = DeliveryZone.schema.path("state").enumValues;

  if (!Array.isArray(states) || states.length !== 37) {
    return next(
      new AppError(
        "Nigerian delivery states are not configured correctly.",
        500,
      ),
    );
  }

  // Create missing states only.
  // Existing delivery fees and settings will NOT be overwritten.
  const operations = states.map((state) => ({
    updateOne: {
      filter: { state },
      update: {
        $setOnInsert: {
          state,
          fee: 0,
          estimatedDays: 3,
          isActive: false,
        },
      },
      upsert: true,
    },
  }));

  const result = await DeliveryZone.bulkWrite(operations, {
    ordered: false,
  });

  res.status(200).json({
    status: "success",
    message: "Nigerian delivery zones initialized successfully.",
    data: {
      totalStates: states.length,
      newlyCreated: result.upsertedCount || 0,
      alreadyExisting: result.matchedCount || 0,
      note: "New delivery zones are inactive until you configure and activate their fees.",
    },
  });
});

/*
=====================================================
GET ACTIVE DELIVERY ZONES
=====================================================

Public endpoint.
Customers can see available delivery prices.
=====================================================
*/

exports.getActiveDeliveryZones = catchAsync(async (req, res) => {
  const zones = await DeliveryZone.find({
    isActive: true,
  })
    .select("state fee estimatedDays")
    .sort("state");

  res.status(200).json({
    status: "success",
    results: zones.length,
    data: zones,
  });
});

/*
=====================================================
GET ALL DELIVERY ZONES
=====================================================

Admin and superadmin only.
Includes inactive delivery zones.
=====================================================
*/

exports.getAllDeliveryZones = catchAsync(async (req, res) => {
  const zones = await DeliveryZone.find().sort("state");

  res.status(200).json({
    status: "success",
    results: zones.length,
    data: zones,
  });
});

/*
=====================================================
CREATE DELIVERY ZONE
=====================================================
*/

exports.createDeliveryZone = catchAsync(async (req, res, next) => {
  const state = String(req.body.state || "").trim();

  const fee = Number(req.body.fee);

  const estimatedDays =
    req.body.estimatedDays === undefined ? 3 : Number(req.body.estimatedDays);

  if (!state || !isValidState(state)) {
    return next(new AppError("Please provide a valid Nigerian state.", 400));
  }

  if (!Number.isSafeInteger(fee) || fee < 0) {
    return next(
      new AppError("Delivery fee must be a valid whole amount in naira.", 400),
    );
  }

  if (!Number.isInteger(estimatedDays) || estimatedDays < 1) {
    return next(
      new AppError("Estimated delivery days must be at least one day.", 400),
    );
  }

  const existingZone = await DeliveryZone.findOne({ state });

  if (existingZone) {
    return next(
      new AppError(
        "A delivery zone already exists for this state. Update the existing zone instead.",
        409,
      ),
    );
  }

  try {
    const zone = await DeliveryZone.create({
      state,
      fee,
      estimatedDays,
      isActive: true,
    });

    res.status(201).json({
      status: "success",
      message: "Delivery zone created successfully.",
      data: zone,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return next(
        new AppError("A delivery zone already exists for this state.", 409),
      );
    }

    throw error;
  }
});

/*
=====================================================
UPDATE DELIVERY ZONE
=====================================================

Allowed fields:
- state
- fee
- estimatedDays
- isActive
=====================================================
*/

exports.updateDeliveryZone = catchAsync(async (req, res, next) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return next(new AppError("Invalid delivery zone ID.", 400));
  }

  const zone = await DeliveryZone.findById(id);

  if (!zone) {
    return next(new AppError("Delivery zone not found.", 404));
  }

  const updates = {};

  if (req.body.state !== undefined) {
    const state = String(req.body.state).trim();

    if (!isValidState(state)) {
      return next(new AppError("Please provide a valid Nigerian state.", 400));
    }

    updates.state = state;
  }

  if (req.body.fee !== undefined) {
    const fee = Number(req.body.fee);

    if (!Number.isSafeInteger(fee) || fee < 0) {
      return next(
        new AppError(
          "Delivery fee must be a valid whole amount in naira.",
          400,
        ),
      );
    }

    updates.fee = fee;
  }

  if (req.body.estimatedDays !== undefined) {
    const estimatedDays = Number(req.body.estimatedDays);

    if (!Number.isInteger(estimatedDays) || estimatedDays < 1) {
      return next(
        new AppError("Estimated delivery days must be at least one day.", 400),
      );
    }

    updates.estimatedDays = estimatedDays;
  }

  if (req.body.isActive !== undefined) {
    if (typeof req.body.isActive !== "boolean") {
      return next(new AppError("isActive must be true or false.", 400));
    }

    updates.isActive = req.body.isActive;
  }

  if (Object.keys(updates).length === 0) {
    return next(new AppError("No valid update fields were provided.", 400));
  }

  Object.assign(zone, updates);

  try {
    await zone.save();

    res.status(200).json({
      status: "success",
      message: "Delivery zone updated successfully.",
      data: zone,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return next(
        new AppError("A delivery zone already exists for that state.", 409),
      );
    }

    throw error;
  }
});

/*
=====================================================
CHANGE DELIVERY ZONE STATUS
=====================================================

Activate or deactivate a delivery state.
=====================================================
*/

exports.updateDeliveryZoneStatus = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  const { isActive } = req.body;

  if (!isValidObjectId(id)) {
    return next(new AppError("Invalid delivery zone ID.", 400));
  }

  if (typeof isActive !== "boolean") {
    return next(new AppError("Please provide isActive as true or false.", 400));
  }

  const zone = await DeliveryZone.findByIdAndUpdate(
    id,
    {
      $set: { isActive },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!zone) {
    return next(new AppError("Delivery zone not found.", 404));
  }

  res.status(200).json({
    status: "success",
    message: isActive
      ? "Delivery has been activated for this state."
      : "Delivery has been deactivated for this state.",
    data: zone,
  });
});
