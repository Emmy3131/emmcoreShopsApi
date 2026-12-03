
const express = require("express");

const adminController = require("../controllers/adminController");
const authController = require("../controllers/authController");

const router = express.Router();

// Only the Super Admin can manage regular Admin accounts.
router.use(
  authController.protect,
  authController.restrictTo("superadmin"),
);

// Create and list Admin accounts.
router
  .route("/")
  .post(adminController.createAdmin)
  .get(adminController.getAllAdmins);

// Get, update and delete an individual Admin.
router
  .route("/:id")
  .get(adminController.getAdmin)
  .patch(adminController.updateAdmin)
  .delete(adminController.deleteAdmin);

// Activate or deactivate an Admin.
router.patch(
  "/:id/toggle-status",
  adminController.toggleAdminStatus,
);

module.exports = router;
