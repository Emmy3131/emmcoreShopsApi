const express = require("express");
const router = express.Router();

const orderController = require("../controllers/orderController");
const authController = require("../controllers/authController");

/*
=====================================================
PAYSTACK WEBHOOK
=====================================================

Must remain public because Paystack calls it.
Signature verification happens in the controller.
=====================================================
*/

router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  orderController.handlePayStackWebhook,
);

/*
=====================================================
PAYMENT VERIFICATION
=====================================================
*/

router.get(
  "/verify-payment",
  authController.protect,
  orderController.verifyPayment,
);

/*
=====================================================
CUSTOMER CHECKOUT
=====================================================
*/

router.post(
  "/checkout",
  authController.protect,
  authController.restrictTo("user"),
  orderController.getCheckoutSession,
);

/*
=====================================================
CUSTOMER ORDER HISTORY
=====================================================
*/

router.get(
  "/my-orders",
  authController.protect,
  authController.restrictTo("user"),
  orderController.getMyOrders,
);

/*
=====================================================
ADMIN: GET ALL ORDERS
=====================================================
*/

router.get(
  "/",
  authController.protect,
  authController.restrictToPermission("orders:read"),
  orderController.getAllOrders,
);

/*
=====================================================
GET SINGLE ORDER
=====================================================

The controller checks ownership or administrative
read permission.
=====================================================
*/

router.get("/:id", authController.protect, orderController.getOrder);

/*
=====================================================
UPDATE ORDER STATUS
=====================================================
*/

router.patch(
  "/:id",
  authController.protect,
  authController.restrictToPermission("orders:update"),
  orderController.updateOrderStatus,
);

/*
=====================================================
DELETE ORDER
=====================================================

Only full administrators can delete eligible orders.
The controller also protects paid financial records.
=====================================================
*/

router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  orderController.deleteOrder,
);

module.exports = router;
