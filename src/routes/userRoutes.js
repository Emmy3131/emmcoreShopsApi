const express = require("express");
const router = express.Router();

const userController = require("../controllers/userController");
const authController = require("../controllers/authController");

// ================================================
// PUBLIC AUTHENTICATION ROUTES
// ================================================

router.post("/signup", authController.signup);
router.post("/login", authController.login);
router.post("/logout", authController.logout);
router.post("/forgotPassword", authController.forgotPassword);
router.patch("/resetPassword/:token", authController.resetPassword);

// ================================================
// AUTHENTICATED CUSTOMER ROUTES
// ================================================

router.get("/me", authController.protect, authController.getMe);

router.patch("/updateMe", authController.protect, userController.updateMe);

router.patch(
  "/updatePassword",
  authController.protect,
  userController.updatePassword,
);

// ================================================
// CUSTOMER ADDRESS ROUTES
// ================================================

router
  .route("/addresses")
  .get(authController.protect, userController.getMyAddresses)
  .post(authController.protect, userController.addAddress);

router.get(
  "/addresses/default",
  authController.protect,
  userController.getDefaultAddress,
);

router.patch(
  "/addresses/:id/default",
  authController.protect,
  userController.setDefaultAddress,
);

router.patch(
  "/addresses/:id",
  authController.protect,
  userController.updateAddress,
);

router.delete(
  "/addresses/:id",
  authController.protect,
  userController.deleteAddress,
);

// ================================================
// ADMINISTRATIVE USER ROUTES
// ================================================

// List customers
router.get(
  "/",
  authController.protect,
  authController.restrictToPermission("customers:read"),
  userController.getUsers,
);

// Create a customer through the administrative interface
router.post(
  "/",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  userController.createUser,
);

// Activate or deactivate a customer
router.patch(
  "/:id/toggle-status",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  userController.toggleUserStatus,
);

// Get one customer
router.get(
  "/:id",
  authController.protect,
  authController.restrictToPermission("customers:read"),
  userController.getUser,
);

// Update a customer
router.patch(
  "/:id",
  authController.protect,
  authController.restrictToPermission("customers:update"),
  userController.updateUser,
);

// Delete a customer
router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  userController.deleteUser,
);

// ================================================
// CUSTOMER ORDER LOOKUP
// Controller must verify ownership or admin permission.
// ================================================

router.get(
  "/:id/orders",
  authController.protect,
  userController.getAllOrderByAUser,
);

module.exports = router;
