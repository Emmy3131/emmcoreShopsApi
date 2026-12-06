const mongoose = require("mongoose");
const validator = require("validator");

const NewsletterModel = require("../models/NewsLetterModel");
const AppError = require("../utils/appError");
const catchAsync = require("../utils/catchAsync");

/*
=====================================================
ADMIN AUTHORIZATION
=====================================================
*/

const requireAdmin = (req) => {
  if (!["admin", "superadmin"].includes(req.user?.role)) {
    throw new AppError(
      "You are not authorized to manage newsletter subscribers.",
      403,
    );
  }
};

/*
=====================================================
SUBSCRIBE TO NEWSLETTER
PUBLIC
=====================================================
*/

exports.subscribeNewsletter = catchAsync(async (req, res, next) => {
  let { email } = req.body;

  if (!email || typeof email !== "string") {
    return next(new AppError("A valid email address is required.", 400));
  }

  // Normalize email
  email = email.trim().toLowerCase();

  // Validate email
  if (!validator.isEmail(email)) {
    return next(new AppError("Please provide a valid email address.", 400));
  }

  // Check existing subscription
  const existingSubscription = await NewsletterModel.findOne({ email });

  if (existingSubscription) {
    return next(new AppError("This email is already subscribed.", 409));
  }

  try {
    const newSubscription = await NewsletterModel.create({ email });

    res.status(201).json({
      status: "success",
      data: newSubscription,
      message: "You have successfully subscribed to the newsletter.",
    });
  } catch (error) {
    // Handle duplicate subscription race condition
    if (error.code === 11000) {
      return next(new AppError("This email is already subscribed.", 409));
    }

    return next(error);
  }
});

/*
=====================================================
GET ALL SUBSCRIBERS
ADMIN AND SUPER ADMIN ONLY
=====================================================
*/

exports.getAllSubscribers = catchAsync(async (req, res) => {
  requireAdmin(req);

  const subscribers = await NewsletterModel.find()
    .select("email createdAt")
    .sort({ createdAt: -1 });

  res.status(200).json({
    status: "success",
    count: subscribers.length,
    subscribers,
  });
});

/*
=====================================================
DELETE SUBSCRIBER
ADMIN AND SUPER ADMIN ONLY
=====================================================
*/

exports.deleteSubscriber = catchAsync(async (req, res) => {
  requireAdmin(req);

  const { id } = req.params;

  if (!mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid subscriber ID.", 400);
  }

  const subscriber = await NewsletterModel.findByIdAndDelete(id);

  if (!subscriber) {
    throw new AppError("Subscriber not found.", 404);
  }

  res.status(200).json({
    status: "success",
    message: "Subscriber deleted successfully.",
  });
});

/*
=====================================================
GET SUBSCRIBER COUNT
ADMIN AND SUPER ADMIN ONLY
=====================================================
*/

exports.getSubscriberCount = catchAsync(async (req, res) => {
  requireAdmin(req);

  const count = await NewsletterModel.countDocuments();

  res.status(200).json({
    status: "success",
    count,
  });
});
