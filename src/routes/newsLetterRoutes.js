const express = require("express");
const router = express.Router();

const newsletterController = require("../controllers/newsLetterController");
const authController = require("../controllers/authController");

/*
=====================================================
PUBLIC NEWSLETTER SUBSCRIPTION
=====================================================
*/

// Visitors and customers can subscribe
router.post("/subscribe", newsletterController.subscribeNewsletter);

/*
=====================================================
ADMIN NEWSLETTER MANAGEMENT
Admin and Super Admin only
=====================================================
*/

const protectAdmin = [
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
];

// Get all newsletter subscribers
router.get(
  "/subscribers",
  ...protectAdmin,
  newsletterController.getAllSubscribers,
);

// Get subscriber count
router.get(
  "/subscribers/count",
  ...protectAdmin,
  newsletterController.getSubscriberCount,
);

// Delete subscriber
router.delete(
  "/subscribers/:id",
  ...protectAdmin,
  newsletterController.deleteSubscriber,
);

module.exports = router;
