const express = require("express");
const router = express.Router();

const referralController = require("../controllers/referralController");
const authController = require("../controllers/authController");

/*
====================================
CUSTOMER REFERRAL ROUTES
====================================
*/

// Only customer accounts can access their referral dashboard.
router.get(
  "/me",
  authController.protect,
  authController.restrictTo("user"),
  referralController.getMyReferralDashboard,
);

// Only customer accounts can view their referral history.
router.get(
  "/history",
  authController.protect,
  authController.restrictTo("user"),
  referralController.getReferralHistory,
);

/*
====================================
ADMIN REFERRAL MANAGEMENT
====================================
*/

// Admin and Super Admin only.
router.get(
  "/",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  referralController.getAllReferrals,
);

module.exports = router;
