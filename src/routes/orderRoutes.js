const express = require("express");
const router = express.Router();

const orderController = require("../controllers/orderController");
const authController = require("../controllers/authController");

// ================================================
// PAYSTACK WEBHOOK
// Must remain public because Paystack calls it.
// Signature verification is handled in the controller.
// ================================================

router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  orderController.handlePayStackWebhook,
);

// ================================================
// PAYMENT VERIFICATION
// The controller must verify that the order belongs
// to the authenticated customer or an authorized admin.
// ================================================

router.get(
  "/verify-payment",
  authController.protect,
  orderController.verifyPayment,
);

// ================================================
// CUSTOMER CHECKOUT
// ================================================

router.post(
  "/checkout",
  authController.protect,
  orderController.getCheckoutSession,
);

// ================================================
// CUSTOMER ORDER HISTORY
// ================================================

router.get("/my-orders", authController.protect, orderController.getMyOrders);

// ================================================
// ADMIN: GET ALL ORDERS
// ================================================

router.get(
  "/",
  authController.protect,
  authController.restrictToPermission("orders:read"),
  orderController.getAllOrders,
);

// ================================================
// GET ONE ORDER
// Controller must enforce ownership.
// ================================================

router.get("/:id", authController.protect, orderController.getOrder);

// ================================================
// UPDATE ORDER STATUS
// ================================================

router.patch(
  "/:id",
  authController.protect,
  authController.restrictToPermission("orders:update"),
  orderController.updateOrderStatus,
);

// ================================================
// DELETE ORDER
// Restricted to full administrators.
// ================================================

router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  orderController.deleteOrder,
);

module.exports = router;
