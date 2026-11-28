const express = require("express");

const staffController = require("../controllers/staffController");
const authController = require("../controllers/authController");

const router = express.Router();

// Every staff-management endpoint requires Super Admin access.
router.use(authController.protect, authController.restrictTo("superadmin"));

router
  .route("/")
  .post(staffController.createStaff)
  .get(staffController.getAllStaff);

router
  .route("/:id")
  .get(staffController.getStaff)
  .patch(staffController.updateStaff)
  .delete(staffController.deleteStaff);

router.patch("/:id/toggle-status", staffController.toggleStaffStatus);

module.exports = router;
