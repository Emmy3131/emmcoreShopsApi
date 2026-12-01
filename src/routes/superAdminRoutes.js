
const express = require("express");

const superAdminController = require("../controllers/superAdminController");
const authController = require("../controllers/authController");

const router = express.Router();

// Every Super Admin endpoint requires an authenticated Super Admin.
router.use(
  authController.protect,
  authController.restrictTo("superadmin")
);

router.get("/overview", superAdminController.getOverview);

module.exports = router;
