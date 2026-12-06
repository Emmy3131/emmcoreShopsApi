const express = require("express");
const router = express.Router();

const ReviewController = require("../controllers/reviewController");
const authController = require("../controllers/authController");

/*
=====================================================
PUBLIC REVIEW ROUTES
=====================================================
*/

// View product reviews
router.get("/:productId", ReviewController.getProductReviews);

/*
=====================================================
CUSTOMER REVIEW ROUTES
Only customer accounts
=====================================================
*/

// Create a review
router.post(
  "/:productId",
  authController.protect,
  authController.restrictTo("user"),
  ReviewController.createReview,
);

// Update a review
router.patch(
  "/:id",
  authController.protect,
  authController.restrictTo("user"),
  ReviewController.updateReview,
);

/*
=====================================================
ADMIN REVIEW MODERATION
Admin and Super Admin only
=====================================================
*/

// Get all reviews
router.get(
  "/",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  ReviewController.getAllReviews,
);

// Approve review
router.patch(
  "/:id/approve",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  ReviewController.approveReview,
);

// Reject review
router.patch(
  "/:id/reject",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  ReviewController.rejectReview,
);

// Delete review
router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  ReviewController.deleteReview,
);

module.exports = router;
