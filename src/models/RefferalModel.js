const mongoose = require("mongoose");

const referralSchema = new mongoose.Schema(
  {
    referrer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    referredUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    referralCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      immutable: true,
    },

    status: {
      type: String,
      enum: ["pending", "qualified", "rewarded", "cancelled"],
      default: "pending",
    },

    rewardAmount: {
      type: Number,
      required: true,
      default: 5000,
      min: 0,
    },

    qualifyingOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },

    rewardedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Each customer can only be referred once.
referralSchema.index({ referredUser: 1 }, { unique: true });

// Retrieve referrals belonging to a referrer.
referralSchema.index({ referrer: 1, createdAt: -1 });

// Find referrals associated with a qualifying order.
referralSchema.index({ qualifyingOrder: 1 });

module.exports = mongoose.model("Referral", referralSchema);
