const mongoose = require("mongoose");
const crypto = require("crypto");

const Cart = require("../models/CartModel");
const Product = require("../models/ProductsModel");
const Order = require("../models/OrderModel");

const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");
const prepareOrderData = require("../utils/prepareOrderData");
const Email = require("../utils/email");
const referralServices = require("../services/ReferralServices");

const DeliveryZone = require("../models/DeliveryZoneModel");

const PAYSTACK_BASE_URL = "https://api.paystack.co";
const PAYSTACK_CURRENCY = "NGN";

const ORDER_STATUSES = [
  "pending",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

/*
=====================================================
COMMON HELPERS
=====================================================
*/

const isValidObjectId = (id) => mongoose.isValidObjectId(id);

const getPaystackSecret = () =>
  process.env.PAYSTACK_SECRET_KEY || process.env.PAYSTACK_SECRET_KEY_TEST;

const isCustomerOwner = (order, user) => {
  const orderUserId = order?.user?._id || order?.user;

  return (
    user?.role === "user" &&
    orderUserId &&
    String(orderUserId) === String(user._id)
  );
};

const hasOrderReadPermission = (user) => {
  if (["superadmin", "admin"].includes(user?.role)) {
    return true;
  }

  return (
    user?.role === "subadmin" &&
    (user.permissions || []).includes("orders:read")
  );
};

const hasOrderUpdatePermission = (user) => {
  if (["superadmin", "admin"].includes(user?.role)) {
    return true;
  }

  return (
    user?.role === "subadmin" &&
    (user.permissions || []).includes("orders:update")
  );
};

const getExpectedAmount = (order) => Math.round(Number(order.totalPrice) * 100);

const verifyPaystackPaymentData = (order, paymentData) => {
  if (!paymentData || paymentData.status !== "success") {
    throw new Error("Paystack has not confirmed a successful payment.");
  }

  if (paymentData.reference !== order.paymentResult?.reference) {
    throw new Error("Payment reference does not match this order.");
  }

  const expectedAmount = getExpectedAmount(order);

  if (
    !Number.isFinite(expectedAmount) ||
    Number(paymentData.amount) !== expectedAmount
  ) {
    throw new Error("Payment amount does not match the order total.");
  }

  if (paymentData.currency !== PAYSTACK_CURRENCY) {
    throw new Error("Payment currency is invalid.");
  }
};

/*
=====================================================
COMPLETE SUCCESSFUL PAYMENT
=====================================================

Used by:
1. Paystack webhook
2. Manual payment verification

Protects:
- Order payment status
- Product stock
- Duplicate payment processing
- Referral reward retries
=====================================================
*/

const completeSuccessfulPayment = async (reference, paymentData) => {
  if (!reference || !paymentData) {
    throw new Error("Payment reference and verification data are required.");
  }

  const session = await mongoose.startSession();

  let result = null;

  try {
    await session.withTransaction(async () => {
      // Important: withTransaction may retry its callback.
      result = null;

      const order = await Order.findOne({
        "paymentResult.reference": reference,
      }).session(session);

      if (!order) {
        throw new Error(`Order not found for reference: ${reference}`);
      }

      verifyPaystackPaymentData(order, paymentData);

      /*
      ================================================
      1. CHECK PAYMENT STATUS
      ================================================
      */

      if (order.paymentStatus === "refunded") {
        throw new Error("A refunded order cannot be paid again.");
      }

      /*
      ================================================
      2. IDEMPOTENCY CHECK
      ================================================
      */

      if (order.paymentStatus === "paid") {
        result = {
          order,
          alreadyProcessed: true,
        };

        return;
      }

      /*
      ================================================
      3. CHECK ORDER STATUS
      ================================================
      */

      if (order.orderStatus === "cancelled") {
        throw new Error(
          "This order has been cancelled and cannot be processed as a normal payment.",
        );
      }

      if (["pending", "completed"].includes(order.refundStatus)) {
        throw new Error(
          "This order has an active refund record and cannot be processed.",
        );
      }

      if (!["pending", "failed"].includes(order.paymentStatus)) {
        throw new Error(
          `Cannot complete an order with payment status: ${order.paymentStatus}`,
        );
      }

      if (order.paymentMethod !== "paystack") {
        throw new Error("This order is not a Paystack payment.");
      }

      if (!Array.isArray(order.orderItems) || !order.orderItems.length) {
        throw new Error("This order has no valid products.");
      }

      /*
      ================================================
      4. CLAIM PAYMENT INSIDE TRANSACTION
      ================================================
      */

      const now = new Date();

      const updatedOrder = await Order.findOneAndUpdate(
        {
          _id: order._id,
          paymentStatus: {
            $in: ["pending", "failed"],
          },
          orderStatus: {
            $ne: "cancelled",
          },
        },
        {
          $set: {
            paymentStatus: "paid",
            orderStatus: "processing",
            isPaid: true,
            paidAt: now,

            "paymentResult.status": paymentData.status,
            "paymentResult.amount": paymentData.amount,

            "paymentResult.id": paymentData.id
              ? String(paymentData.id)
              : undefined,

            "paymentResult.email_address":
              paymentData.customer?.email || undefined,

            "paymentResult.channel": paymentData.channel || undefined,
          },
        },
        {
          new: true,
          session,
          runValidators: true,
        },
      );

      if (!updatedOrder) {
        const latestOrder = await Order.findById(order._id).session(session);

        if (latestOrder?.paymentStatus === "paid") {
          result = {
            order: latestOrder,
            alreadyProcessed: true,
          };

          return;
        }

        throw new Error("Unable to claim this payment for processing.");
      }

      /*
      ================================================
      5. REDUCE PRODUCT STOCK ATOMICALLY
      ================================================
      */

      for (const item of order.orderItems) {
        const quantity = Number(item.quantity);

        if (!item.product || !Number.isInteger(quantity) || quantity <= 0) {
          throw new Error("Invalid product or quantity in this order.");
        }

        const product = await Product.findOneAndUpdate(
          {
            _id: item.product,
            stock: {
              $gte: quantity,
            },
          },
          {
            $inc: {
              stock: -quantity,
            },
          },
          {
            new: true,
            session,
          },
        );

        if (!product) {
          throw new Error(
            `Insufficient stock or product unavailable: ${item.name}`,
          );
        }
      }

      /*
      ================================================
      6. SAVE PAYMENT RESULT
      ================================================
      */

      result = {
        order: updatedOrder,
        alreadyProcessed: false,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Payment processing did not complete.");
  }

  /*
  ================================================
  7. PROCESS REFERRAL BONUS
  ================================================

  Run this on every successful payment attempt.

  ReferralServices must independently verify:
  - Order ownership
  - Paid status
  - Cancellation status
  - Refund status
  - Minimum order amount

  Its wallet transaction must remain idempotent.
  ================================================
  */

  try {
    const referral = await referralServices.processOrderReferral({
      userId: result.order.user,
      orderId: result.order._id,
    });

    if (referral) {
      console.log("REFERRAL BONUS PROCESSED:", referral._id.toString());
    }
  } catch (error) {
    console.error("REFERRAL BONUS PROCESSING FAILED:", error);

    // A webhook or manual verification can retry this operation.
    throw error;
  }

  /*
  ================================================
  8. CLEAR CART ONLY ON FIRST PAYMENT COMPLETION
  ================================================
  */

  if (!result.alreadyProcessed) {
    try {
      await Cart.deleteMany({
        user: result.order.user,
      });

      console.log("CART CLEARED FOR USER:", result.order.user.toString());
    } catch (error) {
      console.error("CART CLEARING FAILED:", error);
    }

    console.log("PAYMENT COMPLETED:", reference);
  }

  return result;
};

/*
=====================================================
GET ALL ORDERS
=====================================================
*/

exports.getAllOrders = catchAsync(async (req, res, next) => {
  if (!hasOrderReadPermission(req.user)) {
    return next(
      new AppError("You are not authorized to view all orders.", 403),
    );
  }

  const orders = await Order.find()
    .populate("user", "firstName lastName email")
    .populate("orderItems.product")
    .sort("-createdAt");

  res.status(200).json({
    status: "success",
    results: orders.length,
    data: orders,
  });
});

/*
=====================================================
GET SINGLE ORDER
=====================================================
*/

exports.getOrder = catchAsync(async (req, res, next) => {
  if (!isValidObjectId(req.params.id)) {
    return next(new AppError("Invalid order ID.", 400));
  }

  const order = await Order.findById(req.params.id)
    .populate("user", "firstName lastName email")
    .populate("orderItems.product");

  if (!order) {
    return next(new AppError("Order not found.", 404));
  }

  const isOwner = isCustomerOwner(order, req.user);
  const isAdmin = hasOrderReadPermission(req.user);

  if (!isOwner && !isAdmin) {
    return next(
      new AppError("You are not authorized to access this order.", 403),
    );
  }

  res.status(200).json({
    status: "success",
    data: order,
  });
});

/*
=====================================================
CREATE PAYSTACK CHECKOUT SESSION
=====================================================
*/

/*
=====================================================
CREATE PAYSTACK CHECKOUT SESSION
=====================================================
*/

exports.getCheckoutSession = catchAsync(async (req, res, next) => {
  if (req.user?.role !== "user") {
    return next(new AppError("Only customer accounts can place orders.", 403));
  }

  const userId = req.user._id;
  const submittedAddress = req.body.shippingAddress;

  if (!submittedAddress) {
    return next(new AppError("Please provide a shipping address.", 400));
  }

  // Only accept Nigerian delivery addresses.
  const shippingAddress = {
    fullName: String(submittedAddress.fullName || "").trim(),
    phone: String(submittedAddress.phone || "").trim(),
    country: String(submittedAddress.country || "Nigeria").trim(),
    state: String(submittedAddress.state || "").trim(),
    city: String(submittedAddress.city || "").trim(),
    address: String(submittedAddress.address || "").trim(),
    postalCode: String(submittedAddress.postalCode || "").trim(),
  };

  if (
    !shippingAddress.fullName ||
    !shippingAddress.phone ||
    !shippingAddress.state ||
    !shippingAddress.city ||
    !shippingAddress.address
  ) {
    return next(
      new AppError("Please provide a complete shipping address.", 400),
    );
  }

  if (shippingAddress.country.toLowerCase() !== "nigeria") {
    return next(
      new AppError("Delivery is currently available within Nigeria only.", 400),
    );
  }

  /*
  ================================================
  1. FIND DELIVERY FEE FOR CUSTOMER'S STATE
  ================================================
  */

  // Normalize the submitted state to the exact state name in the model.
  const validStates = DeliveryZone.schema.path("state").enumValues;

  const normalizedState = validStates.find(
    (state) =>
      state.toLowerCase() ===
      String(shippingAddress.state || "")
        .trim()
        .toLowerCase(),
  );

  if (!normalizedState) {
    return next(new AppError("Please select a valid Nigerian state.", 400));
  }

  // Save the canonical state name in the shipping address.
  shippingAddress.state = normalizedState;

  // Find an active delivery zone for the selected state.
  const deliveryZone = await DeliveryZone.findOne({
    state: normalizedState,
    isActive: true,
  });

  if (!deliveryZone) {
    return next(
      new AppError(
        `Delivery is not currently available in ${normalizedState}. Please contact support.`,
        400,
      ),
    );
  }

  if (!deliveryZone) {
    return next(
      new AppError(
        "Delivery is currently unavailable in the selected state.",
        400,
      ),
    );
  }

  const shippingPrice = Number(deliveryZone.fee);

  if (!Number.isFinite(shippingPrice) || shippingPrice < 0) {
    return next(new AppError("Invalid delivery fee configuration.", 500));
  }

  /*
  ================================================
  2. CHECK PAYMENT CONFIGURATION
  ================================================
  */

  const secret = getPaystackSecret();

  if (!secret) {
    return next(new AppError("Payment service is not configured.", 500));
  }

  if (!process.env.FRONTEND_URL) {
    return next(new AppError("Frontend callback URL is not configured.", 500));
  }

  /*
  ================================================
  3. GET CUSTOMER CART
  ================================================
  */

  const cart = await Cart.findOne({
    user: userId,
  });

  if (!cart || !cart.items || cart.items.length === 0) {
    return next(new AppError("Cart is empty.", 400));
  }

  /*
  ================================================
  4. CALCULATE PRODUCT SUBTOTAL
  ================================================
  */

  const { orderItems, totalPrice } = await prepareOrderData(cart);

  const itemsPrice = Number(totalPrice);

  if (
    !Array.isArray(orderItems) ||
    orderItems.length === 0 ||
    !Number.isFinite(itemsPrice) ||
    itemsPrice <= 0
  ) {
    return next(new AppError("Invalid order items or order total.", 400));
  }

  /*
  ================================================
  5. CALCULATE FINAL ORDER TOTAL
  ================================================
  */

  const taxPrice = 0;

  const finalTotal = itemsPrice + taxPrice + shippingPrice;

  const amount = Math.round(finalTotal * 100);

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return next(new AppError("Invalid payment amount.", 400));
  }

  /*
  ================================================
  6. INITIALIZE PAYSTACK
  ================================================
  */

  const payload = {
    email: req.user.email,
    amount,
    currency: PAYSTACK_CURRENCY,

    callback_url: `${process.env.FRONTEND_URL}/payment-success`,

    metadata: {
      userId: userId.toString(),
      orderItems,
      shippingAddress,
      itemsPrice,
      shippingPrice,
      taxPrice,
      totalPrice: finalTotal,
      deliveryState: deliveryZone.state,
      estimatedDeliveryDays: deliveryZone.estimatedDays,
    },
  };

  const response = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secret}`,
    },

    body: JSON.stringify(payload),
  });

  const data = await response.json();

  if (
    !response.ok ||
    !data.status ||
    !data.data?.reference ||
    !data.data?.authorization_url
  ) {
    return next(
      new AppError(data.message || "Payment initialization failed.", 500),
    );
  }

  /*
  ================================================
  7. CREATE ORDER
  ================================================
  */

  let order;

  try {
    order = await Order.create({
      user: userId,
      orderItems,
      shippingAddress,

      paymentMethod: "paystack",
      paymentStatus: "pending",
      orderStatus: "pending",

      itemsPrice,
      taxPrice,
      shippingPrice,
      totalPrice: finalTotal,

      paymentResult: {
        reference: data.data.reference,
        amount,
      },
    });
  } catch (error) {
    // Prevent an orphaned Paystack transaction from remaining payable.
    console.error(
      "ORDER CREATION FAILED AFTER PAYSTACK INITIALIZATION:",
      error,
    );

    return next(
      new AppError(
        "Unable to create your order. Please contact support before attempting another payment.",
        500,
      ),
    );
  }

  /*
  ================================================
  8. RETURN CHECKOUT DETAILS
  ================================================
  */

  res.status(200).json({
    status: "success",

    data: {
      authorizationUrl: data.data.authorization_url,
      accessCode: data.data.access_code,
      reference: data.data.reference,
      orderId: order._id,

      itemsPrice,
      shippingPrice,
      taxPrice,
      totalPrice: finalTotal,

      delivery: {
        state: deliveryZone.state,
        estimatedDays: deliveryZone.estimatedDays,
      },
    },
  });
});

/*
=====================================================
PAYSTACK WEBHOOK
=====================================================
*/

exports.handlePayStackWebhook = async (req, res) => {
  try {
    const signature = req.headers["x-paystack-signature"];
    const rawBody = req.body;
    const secret = getPaystackSecret();

    if (!secret) {
      console.error("Paystack secret key is missing.");
      return res.sendStatus(500);
    }

    if (!Buffer.isBuffer(rawBody)) {
      console.error("Paystack webhook body is not a Buffer.");
      return res.sendStatus(400);
    }

    if (typeof signature !== "string" || !/^[a-f0-9]{128}$/i.test(signature)) {
      return res.sendStatus(401);
    }

    const expectedSignature = crypto
      .createHmac("sha512", secret)
      .update(rawBody)
      .digest();

    const receivedSignature = Buffer.from(signature, "hex");

    if (
      receivedSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(expectedSignature, receivedSignature)
    ) {
      console.error("Invalid Paystack webhook signature.");
      return res.sendStatus(401);
    }

    let event;

    try {
      event = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return res.sendStatus(400);
    }

    /*
    ================================================
    SUCCESSFUL PAYMENT
    ================================================
    */

    if (event.event === "charge.success") {
      const paymentData = event.data;

      if (!paymentData?.reference) {
        return res.sendStatus(400);
      }

      await completeSuccessfulPayment(paymentData.reference, paymentData);

      return res.sendStatus(200);
    }

    /*
    ================================================
    FAILED PAYMENT
    ================================================
    */

    if (event.event === "charge.failed") {
      const reference = event.data?.reference;

      if (reference) {
        await Order.updateOne(
          {
            "paymentResult.reference": reference,
            paymentStatus: "pending",
          },
          {
            $set: {
              paymentStatus: "failed",
            },
          },
        );
      }

      return res.sendStatus(200);
    }

    return res.sendStatus(200);
  } catch (error) {
    console.error("PAYSTACK WEBHOOK PROCESSING FAILED:", error);

    // Non-2xx response allows Paystack to retry.
    return res.sendStatus(500);
  }
};

/*
=====================================================
VERIFY PAYMENT
=====================================================
*/

exports.verifyPayment = catchAsync(async (req, res, next) => {
  const reference = String(req.query.reference || "").trim();

  if (!reference) {
    return next(new AppError("Payment reference missing.", 400));
  }

  if (reference.length > 200) {
    return next(new AppError("Invalid payment reference.", 400));
  }

  const order = await Order.findOne({
    "paymentResult.reference": reference,
  });

  if (!order) {
    return next(new AppError("Order not found.", 404));
  }

  const isOwner = isCustomerOwner(order, req.user);
  const isAdmin = hasOrderReadPermission(req.user);

  if (!isOwner && !isAdmin) {
    return next(new AppError("You cannot verify another user's payment.", 403));
  }

  const secret = getPaystackSecret();

  if (!secret) {
    return next(new AppError("Payment service is not configured.", 500));
  }

  /*
  ================================================
  IMPORTANT:
  Do not return early just because paymentStatus
  is already paid.

  We must allow completeSuccessfulPayment to retry
  referral processing if an earlier attempt failed.
  ================================================
  */

  const response = await fetch(
    `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: {
        Authorization: `Bearer ${secret}`,
      },
    },
  );

  const data = await response.json();

  if (!response.ok || !data.status || !data.data) {
    return next(
      new AppError(data.message || "Payment verification failed.", 400),
    );
  }

  let paymentCompleted = false;
  let alreadyProcessed = false;

  if (data.data.status === "success") {
    const result = await completeSuccessfulPayment(reference, data.data);

    paymentCompleted = true;
    alreadyProcessed = result.alreadyProcessed;
  }

  res.status(200).json({
    status: "success",

    data: {
      reference,
      status: data.data.status,
      amount: data.data.amount,
      currency: data.data.currency,
      paymentCompleted,
      alreadyProcessed,
    },
  });
});

/*
=====================================================
UPDATE ORDER STATUS
=====================================================
*/

exports.updateOrderStatus = catchAsync(async (req, res, next) => {
  if (!hasOrderUpdatePermission(req.user)) {
    return next(new AppError("You are not authorized to update orders.", 403));
  }

  if (!isValidObjectId(req.params.id)) {
    return next(new AppError("Invalid order ID.", 400));
  }

  const newStatus = req.body.orderStatus;

  if (!ORDER_STATUSES.includes(newStatus)) {
    return next(
      new AppError("Invalid order status. Please select a valid status.", 400),
    );
  }

  const order = await Order.findById(req.params.id).populate(
    "user",
    "firstName lastName email",
  );

  if (!order) {
    return next(new AppError("Order not found.", 404));
  }

  /*
  ================================================
  PREVENT UNSAFE CANCELLATION
  ================================================
  */

  if (
    newStatus === "cancelled" &&
    ["paid", "refunded"].includes(order.paymentStatus)
  ) {
    return next(
      new AppError(
        "This order has a payment record. Complete the refund process before cancelling it.",
        400,
      ),
    );
  }

  /*
  ================================================
  PREVENT REOPENING CANCELLED ORDERS
  ================================================
  */

  if (order.orderStatus === "cancelled" && newStatus !== "cancelled") {
    return next(
      new AppError(
        "A cancelled order cannot be reopened through this endpoint.",
        400,
      ),
    );
  }

  order.orderStatus = newStatus;

  if (newStatus === "delivered") {
    order.isDelivered = true;
    order.deliveredAt = new Date();
  } else {
    order.isDelivered = false;
    order.deliveredAt = undefined;
  }

  await order.save();

  /*
  ================================================
  EMAIL DETAILS
  ================================================
  */

  const customerName = order.user?.firstName || "Customer";

  let subject = "Order Status Updated";

  let message = `
Hello ${customerName},

Your order status has been updated.

Order ID: ${order._id}

Current Status: ${newStatus}

Thank you for shopping with us.
`;

  if (newStatus === "processing") {
    subject = "Your Order is Being Processed";

    message = `
Hello ${customerName},

Great news! Your order is being prepared.

Order ID: ${order._id}

Current Status: Processing

We'll notify you once your order has been shipped.

Thank you for shopping with us.
`;
  }

  if (newStatus === "shipped") {
    subject = "Your Order Has Been Shipped";

    message = `
Hello ${customerName},

Your order has been shipped and is on its way.

Order ID: ${order._id}

Current Status: Shipped

Please keep an eye on your phone and email for delivery updates.

Thank you for shopping with us.
`;
  }

  if (newStatus === "delivered") {
    subject = "Order Delivered";

    message = `
Hello ${customerName},

Your order has been delivered successfully.

Order ID: ${order._id}

We hope you enjoy your purchase.

Thank you for choosing our store.
`;
  }

  if (newStatus === "cancelled") {
    subject = "Order Cancelled";

    message = `
Hello ${customerName},

Your order has been cancelled.

Order ID: ${order._id}

If you did not request this cancellation, please contact our support team.

Thank you.
`;
  }

  if (order.user?.email) {
    try {
      const email = new Email(order.user);
      await email.send(subject, message);
    } catch (error) {
      console.error("ORDER STATUS EMAIL FAILED:", error);
    }
  }

  res.status(200).json({
    status: "success",
    data: order,
  });
});

/*
=====================================================
DELETE ORDER
=====================================================
*/

exports.deleteOrder = catchAsync(async (req, res, next) => {
  if (!["admin", "superadmin"].includes(req.user?.role)) {
    return next(new AppError("Only administrators can delete orders.", 403));
  }

  if (!isValidObjectId(req.params.id)) {
    return next(new AppError("Invalid order ID.", 400));
  }

  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new AppError("Order not found.", 404));
  }

  /*
  ================================================
  PRESERVE FINANCIAL RECORDS
  ================================================
  */

  if (
    ["paid", "refunded"].includes(order.paymentStatus) ||
    order.isPaid === true
  ) {
    return next(
      new AppError(
        "Paid or refunded orders cannot be permanently deleted.",
        400,
      ),
    );
  }

  await Order.findByIdAndDelete(order._id);

  res.status(200).json({
    status: "success",
    message: "Order deleted successfully.",
  });
});

/*
=====================================================
GET MY ORDERS
=====================================================
*/

exports.getMyOrders = catchAsync(async (req, res, next) => {
  if (req.user?.role !== "user") {
    return next(
      new AppError(
        "Only customer accounts can access customer order history.",
        403,
      ),
    );
  }

  const orders = await Order.find({
    user: req.user._id,
  })
    .populate("orderItems.product")
    .sort("-createdAt");

  res.status(200).json({
    status: "success",
    results: orders.length,
    data: orders,
  });
});
