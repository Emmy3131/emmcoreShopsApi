const express = require("express");
const router = express.Router();

const userController = require("../controllers/userController");
const authController = require("../controllers/authController");

/*
=====================================================
PUBLIC AUTHENTICATION ROUTES
=====================================================
*/

router.post("/signup", authController.signup);

router.post("/login", authController.login);

router.post("/logout", authController.logout);

router.post("/forgotPassword", authController.forgotPassword);

router.patch("/resetPassword/:token", authController.resetPassword);

/*
=====================================================
AUTHENTICATED ACCOUNT ROUTES
=====================================================

These routes are available to all authenticated roles.

Each user can manage their own account only.
*/

router.get("/me", authController.protect, authController.getMe);

router.patch("/updateMe", authController.protect, userController.updateMe);

router.patch(
  "/updatePassword",
  authController.protect,
  userController.updatePassword,
);

/*
=====================================================
CUSTOMER-ONLY ADDRESS ROUTES
=====================================================

Admins, subadmins and vendors must never access
customer delivery-address management.

Only role "user" is allowed.
*/

router.get(
  "/addresses",
  authController.protect,
  authController.restrictTo("user"),
  userController.getMyAddresses,
);

router.post(
  "/addresses",
  authController.protect,
  authController.restrictTo("user"),
  userController.addAddress,
);

router.get(
  "/addresses/default",
  authController.protect,
  authController.restrictTo("user"),
  userController.getDefaultAddress,
);

router.patch(
  "/addresses/:id/default",
  authController.protect,
  authController.restrictTo("user"),
  userController.setDefaultAddress,
);

router.patch(
  "/addresses/:id",
  authController.protect,
  authController.restrictTo("user"),
  userController.updateAddress,
);

router.delete(
  "/addresses/:id",
  authController.protect,
  authController.restrictTo("user"),
  userController.deleteAddress,
);

/*
=====================================================
ADMIN CUSTOMER MANAGEMENT
=====================================================
*/

// View customers and vendors.
// Admin and superadmin have full access.
// Subadmin requires customers:read.

router.get(
  "/",
  authController.protect,
  authController.restrictToPermission("customers:read"),
  userController.getUsers,
);

// Create customer accounts.
// Only full administrators.

router.post(
  "/",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  userController.createUser,
);

// Activate/deactivate customer accounts.

router.patch(
  "/:id/toggle-status",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  userController.toggleUserStatus,
);

// View an individual customer.

router.get(
  "/:id",
  authController.protect,
  authController.restrictToPermission("customers:read"),
  userController.getUser,
);

// Update customer information.

router.patch(
  "/:id",
  authController.protect,
  authController.restrictToPermission("customers:update"),
  userController.updateUser,
);

// Delete customer accounts.
// Only full administrators.

router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  userController.deleteUser,
);

/*
=====================================================
CUSTOMER ORDER LOOKUP
=====================================================

The controller must check:
1. Full admin permissions.
2. Subadmin orders:read permission.
3. Customer accessing their own orders only.

Do not add a generic restrictTo("user") here,
because authorized administrators also need this endpoint.
*/

router.get(
  "/:id/orders",
  authController.protect,
  userController.getAllOrderByAUser,
);

module.exports = router;
