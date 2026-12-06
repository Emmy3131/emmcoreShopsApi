const mongoose = require("mongoose");

const walletTransactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    type: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
    },

    source: {
      type: String,
      enum: ["referral", "wallet_funding", "withdrawal", "refund", "bonus"],
      required: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },

    balanceBefore: {
      type: Number,
      default: 0,
      min: 0,
    },

    balanceAfter: {
      type: Number,
      default: 0,
      min: 0,
    },

    reference: {
      type: String,
      trim: true,
      default: null,
    },

    status: {
      type: String,
      enum: ["completed", "pending", "failed"],
      default: "completed",
    },
  },
  {
    timestamps: true,
  },
);

/*
=====================================================
PREVENT DUPLICATE REFERRAL TRANSACTIONS
=====================================================

A referral must never credit the same referrer twice.

This partial index applies only to referral transactions
with a reference value.
=====================================================
*/

walletTransactionSchema.index(
  {
    user: 1,
    source: 1,
    reference: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      source: "referral",
      reference: { $type: "string" },
    },
  },
);

/*
=====================================================
WALLET HISTORY LOOKUP
=====================================================
*/

walletTransactionSchema.index({
  user: 1,
  createdAt: -1,
});

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
