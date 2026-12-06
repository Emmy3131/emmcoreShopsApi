const mongoose = require("mongoose");

const Product = require("../models/ProductsModel");
const Review = require("../models/ReviewModel");

const ApiFeatures = require("../utils/ApiFeatures");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");

/*
=====================================================
AUTHORIZATION HELPERS
=====================================================
*/

const requireCustomer = (req) => {
  if (req.user?.role !== "user") {
    throw new AppError(
      "Only customer accounts can create or update reviews.",
      403,
    );
  }
};

const requireAdmin = (req) => {
  if (!["admin", "superadmin"].includes(req.user?.role)) {
    throw new AppError("You are not authorized to moderate reviews.", 403);
  }
};

const validateObjectId = (id, fieldName = "ID") => {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${fieldName}.`, 400);
  }
};

/*
=====================================================
UPDATE PRODUCT RATINGS
Only approved reviews count
=====================================================
*/

const updateProductRatings = async (productId) => {
  const stats = await Review.aggregate([
    {
      $match: {
        product: new mongoose.Types.ObjectId(productId),
        status: "approved",
      },
    },
    {
      $group: {
        _id: "$product",
        averageRating: {
          $avg: "$rating",
        },
        totalReviews: {
          $sum: 1,
        },
      },
    },
  ]);

  const ratings = stats.length
    ? {
        ratingsAverage: Number(stats[0].averageRating.toFixed(1)),
        ratingsQuantity: stats[0].totalReviews,
      }
    : {
        ratingsAverage: 0,
        ratingsQuantity: 0,
      };

  await Product.findByIdAndUpdate(productId, ratings);
};

/*
=====================================================
CREATE REVIEW
Customer accounts only
=====================================================
*/

exports.createReview = catchAsync(async (req, res) => {
  requireCustomer(req);

  const { productId } = req.params;
  const { rating, comment } = req.body;

  validateObjectId(productId, "product ID");

  if (rating === undefined || rating === null || rating === "") {
    throw new AppError("Please provide a rating.", 400);
  }

  if (!comment || typeof comment !== "string" || !comment.trim()) {
    throw new AppError("Please provide a review comment.", 400);
  }

  const numericRating = Number(rating);

  if (
    !Number.isFinite(numericRating) ||
    numericRating < 1 ||
    numericRating > 5
  ) {
    throw new AppError("Rating must be between 1 and 5.", 400);
  }

  const product = await Product.findById(productId);

  if (!product) {
    throw new AppError("Product not found.", 404);
  }

  const existingReview = await Review.findOne({
    product: productId,
    user: req.user._id,
  });

  if (existingReview) {
    throw new AppError("You have already reviewed this product.", 409);
  }

  const review = await Review.create({
    product: productId,
    user: req.user._id,
    rating: numericRating,
    comment: comment.trim(),
  });

  await updateProductRatings(productId);

  res.status(201).json({
    status: "success",
    data: review,
  });
});

/*
=====================================================
GET PRODUCT REVIEWS
PUBLIC
Only approved reviews are visible
=====================================================
*/

exports.getProductReviews = catchAsync(async (req, res) => {
  const { productId } = req.params;

  validateObjectId(productId, "product ID");

  const reviews = await Review.find({
    product: productId,
    status: "approved",
  })
    .populate("user", "firstName lastName image")
    .sort("-createdAt");

  res.status(200).json({
    status: "success",
    results: reviews.length,
    data: reviews,
  });
});

/*
=====================================================
GET ALL REVIEWS
Admin and Super Admin only
=====================================================
*/

exports.getAllReviews = catchAsync(async (req, res) => {
  requireAdmin(req);

  const features = new ApiFeatures(
    Review.find()
      .populate("user", "firstName lastName email")
      .populate("product", "name images"),
    req.query,
  )
    .filter()
    .sort()
    .limitFields()
    .paginate();

  const reviews = await features.query;

  res.status(200).json({
    status: "success",
    results: reviews.length,
    data: reviews,
  });
});

/*
=====================================================
UPDATE REVIEW
Customer can update their own review only
=====================================================
*/

exports.updateReview = catchAsync(async (req, res) => {
  requireCustomer(req);

  const { id } = req.params;
  const { rating, comment } = req.body;

  validateObjectId(id, "review ID");

  const updateData = {};

  if (rating !== undefined) {
    const numericRating = Number(rating);

    if (
      !Number.isFinite(numericRating) ||
      numericRating < 1 ||
      numericRating > 5
    ) {
      throw new AppError("Rating must be between 1 and 5.", 400);
    }

    updateData.rating = numericRating;
  }

  if (comment !== undefined) {
    if (typeof comment !== "string" || !comment.trim()) {
      throw new AppError("Review comment cannot be empty.", 400);
    }

    updateData.comment = comment.trim();
  }

  if (Object.keys(updateData).length === 0) {
    throw new AppError("Please provide a rating or comment to update.", 400);
  }

  const review = await Review.findOne({
    _id: id,
    user: req.user._id,
  });

  if (!review) {
    throw new AppError("Review not found.", 404);
  }

  // Edited reviews must be moderated again
  Object.assign(review, updateData);
  review.status = "pending";

  await review.save();

  await updateProductRatings(review.product);

  res.status(200).json({
    status: "success",
    data: review,
  });
});

/*
=====================================================
APPROVE REVIEW
Admin and Super Admin only
=====================================================
*/

exports.approveReview = catchAsync(async (req, res) => {
  requireAdmin(req);

  validateObjectId(req.params.id, "review ID");

  const review = await Review.findById(req.params.id);

  if (!review) {
    throw new AppError("Review not found.", 404);
  }

  review.status = "approved";

  await review.save();

  await updateProductRatings(review.product);

  res.status(200).json({
    status: "success",
    data: review,
  });
});

/*
=====================================================
REJECT REVIEW
Admin and Super Admin only
=====================================================
*/

exports.rejectReview = catchAsync(async (req, res) => {
  requireAdmin(req);

  validateObjectId(req.params.id, "review ID");

  const review = await Review.findById(req.params.id);

  if (!review) {
    throw new AppError("Review not found.", 404);
  }

  review.status = "rejected";

  await review.save();

  await updateProductRatings(review.product);

  res.status(200).json({
    status: "success",
    data: review,
  });
});

/*
=====================================================
DELETE REVIEW
Admin and Super Admin only
=====================================================
*/

exports.deleteReview = catchAsync(async (req, res) => {
  requireAdmin(req);

  validateObjectId(req.params.id, "review ID");

  const review = await Review.findById(req.params.id);

  if (!review) {
    throw new AppError("Review not found.", 404);
  }

  await Review.findByIdAndDelete(req.params.id);

  await updateProductRatings(review.product);

  res.status(200).json({
    status: "success",
    data: null,
    message: "Review deleted successfully.",
  });
});
