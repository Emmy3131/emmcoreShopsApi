
const mongoose = require("mongoose");

/*
=====================================================
ORDER ITEM SCHEMA
=====================================================
*/

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: true,
  },

  name: String,

  image: String,

  quantity: {
    type: Number,
    required: true,
    min: 1,
  },

  price: {
    type: Number,
    required: true,
    min: 0,
  },
});

/*
=====================================================
ORDER SCHEMA
=====================================================
*/

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    orderItems: [orderItemSchema],

    shippingAddress: {
      fullName: {
        type: String,
        required: true,
      },

      phone: {
        type: String,
        required: true,
      },

      country: {
        type: String,
        default: "Nigeria",
      },

      state: {
        type: String,
        required: true,
      },

      city: {
        type: String,
        required: true,
      },

      address: {
        type: String,
        required: true,
      },

      postalCode: String,
    },

    /*
    ================================================
    PAYMENT METHOD
    ================================================
    */

    paymentMethod: {
      type: String,
      enum: ["paystack", "cash_on_delivery", "bank_transfer"],
      required: true,
    },

    /*
    ================================================
    PAYMENT RESULT
    ================================================
    */

    paymentResult: {
      id: String,

      reference: {
        type: String,
        index: true,
      },

      status: String,

      email_address: String,

      channel: String,

      amount: Number,
    },

    /*
    ================================================
    ORDER AMOUNTS
    ================================================
    */

    itemsPrice: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    taxPrice: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    shippingPrice: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    totalPrice: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    /*
    ================================================
    PAYMENT STATUS
    ================================================
    */

    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },

    isPaid: {
      type: Boolean,
      default: false,
    },

    paidAt: Date,

    /*
    ================================================
    REFUND TRACKING
    ================================================
    */

    refundStatus: {
      type: String,
      enum: ["not_requested", "pending", "completed", "failed"],
      default: "not_requested",
    },

    refundAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    refundReference: {
      type: String,
      default: null,
      trim: true,
    },

    refundedAt: Date,

    refundReason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    /*
    ================================================
    ORDER STATUS
    ================================================
    */

    orderStatus: {
      type: String,
      enum: [
        "pending",
        "processing",
        "shipped",
        "delivered",
        "cancelled",
      ],
      default: "pending",
    },

    isDelivered: {
      type: Boolean,
      default: false,
    },

    deliveredAt: Date,
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Order", orderSchema);
