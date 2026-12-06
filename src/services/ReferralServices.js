
const mongoose = require("mongoose");

const Referral = require("../models/RefferalModel");
const User = require("../models/UserModel");
const Order = require("../models/OrderModel");
const WalletTransaction = require("../models/WalletTransactionModel");

const {
  referralBonus,
  minimumOrderAmount,
} = require("../utils/referral");

/*
=====================================================
HELPERS
=====================================================
*/

const isValidId = (id) => mongoose.isValidObjectId(id);

const isDuplicateKeyError = (error) => error?.code === 11000;

const sameId = (first, second) =>
  Boolean(first && second && first.toString() === second.toString());

const ELIGIBLE_REFERRAL_STATUSES = ["pending", "qualified"];

/*
=====================================================
CREATE REFERRAL AFTER USER SIGNUP
=====================================================
*/

exports.createReferral = async ({ referralCode, newUserId }) => {
  if (!referralCode || !newUserId || !isValidId(newUserId)) {
    return null;
  }

  const normalizedCode = String(referralCode).trim().toUpperCase();

  if (!normalizedCode) return null;

  const newUser = await User.findById(newUserId).select("_id role");

  // Only customer accounts can be referred.
  if (!newUser || newUser.role !== "user") {
    return null;
  }

  const referrer = await User.findOne({
    referralCode: normalizedCode,
    role: "user",
    status: "active",
  }).select("_id");

  if (!referrer) return null;

  // Prevent self-referrals.
  if (sameId(referrer._id, newUser._id)) {
    return null;
  }

  // A customer can only have one referrer.
  const existingReferral = await Referral.findOne({
    referredUser: newUser._id,
  });

  if (existingReferral) {
    return sameId(existingReferral.referrer, referrer._id)
      ? existingReferral
      : null;
  }

  const configuredBonus = Number(referralBonus);

  if (!Number.isFinite(configuredBonus) || configuredBonus <= 0) {
    throw new Error("Referral bonus configuration is invalid.");
  }

  try {
    const [referral] = await Referral.create([
      {
        referrer: referrer._id,
        referredUser: newUser._id,
        referralCode: normalizedCode,
        status: "pending",
        rewardAmount: configuredBonus,
      },
    ]);

    console.log(
      `Referral created: ${referrer._id} referred ${newUser._id}`,
    );

    return referral;
  } catch (error) {
    // Handle simultaneous referral creation attempts.
    if (isDuplicateKeyError(error)) {
      const existing = await Referral.findOne({
        referredUser: newUser._id,
      });

      if (existing) {
        return sameId(existing.referrer, referrer._id)
          ? existing
          : null;
      }
    }

    throw error;
  }
};

/*
=====================================================
PROCESS REFERRAL AFTER SUCCESSFUL PAYMENT
=====================================================

SECURITY:
- Retrieve the order directly from the database.
- Never trust an amount supplied by the frontend.
- Verify order ownership.
- Verify successful payment.
- Reject cancelled orders.
- Reject refunded orders.
- Reject pending refunds.
- Reject partially refunded orders.
- Credit the wallet and create its transaction atomically.
- Support pending and qualified referral statuses.
- Prevent duplicate referral wallet credits.
=====================================================
*/

exports.processOrderReferral = async ({ userId, orderId }) => {
  if (!isValidId(userId) || !isValidId(orderId)) {
    throw new Error("Invalid referral user or order ID.");
  }

  const minimumAmount = Number(minimumOrderAmount);

  if (!Number.isFinite(minimumAmount) || minimumAmount <= 0) {
    throw new Error("Minimum referral order amount is invalid.");
  }

  const session = await mongoose.startSession();

  try {
    let processedReferral = null;

    await session.withTransaction(async () => {
      // withTransaction can retry its callback.
      processedReferral = null;

      /*
      ================================================
      1. VERIFY THE ACTUAL ORDER
      ================================================
      */

      const order = await Order.findById(orderId)
        .select(
          "_id user totalPrice paymentStatus orderStatus isPaid paidAt refundStatus refundAmount",
        )
        .session(session);

      if (!order) {
        throw new Error("Referral qualifying order was not found.");
      }

      if (!sameId(order.user, userId)) {
        throw new Error("Order does not belong to this customer.");
      }

      /*
      ================================================
      2. CHECK CANCELLATION AND REFUND STATUS
      ================================================
      */

      if (
        order.paymentStatus === "refunded" ||
        order.orderStatus === "cancelled" ||
        ["pending", "completed"].includes(order.refundStatus) ||
        Number(order.refundAmount || 0) > 0
      ) {
        // These orders cannot qualify for referral rewards.
        return;
      }

      /*
      ================================================
      3. VERIFY SUCCESSFUL PAYMENT
      ================================================
      */

      if (
        order.paymentStatus !== "paid" ||
        order.isPaid !== true
      ) {
        throw new Error(
          "Referral reward requires a successfully paid order.",
        );
      }

      if (!order.paidAt) {
        throw new Error(
          "Paid order is missing its payment confirmation date.",
        );
      }

      const orderAmount = Number(order.totalPrice);

      if (
        !Number.isFinite(orderAmount) ||
        orderAmount < minimumAmount
      ) {
        return;
      }

      /*
      ================================================
      4. FIND THE CUSTOMER'S REFERRAL
      ================================================
      */

      const referral = await Referral.findOne({
        referredUser: userId,
      }).session(session);

      if (!referral) {
        return;
      }

      const transactionReference = `REF-${referral._id}`;
      const reward = Number(referral.rewardAmount);

      if (!Number.isFinite(reward) || reward <= 0) {
        throw new Error("Referral reward amount is invalid.");
      }

      /*
      ================================================
      5. CHECK FOR AN EXISTING WALLET TRANSACTION
      ================================================

      This prevents duplicate wallet credits when the
      referral service is retried.
      ================================================
      */

      const existingTransaction = await WalletTransaction.findOne({
        user: referral.referrer,
        source: "referral",
        reference: transactionReference,
      }).session(session);

      if (existingTransaction) {
        const balanceBefore = Number(
          existingTransaction.balanceBefore,
        );

        const balanceAfter = Number(
          existingTransaction.balanceAfter,
        );

        const validTransaction =
          existingTransaction.type === "credit" &&
          existingTransaction.status === "completed" &&
          Number(existingTransaction.amount) === reward &&
          Number.isFinite(balanceBefore) &&
          Number.isFinite(balanceAfter) &&
          balanceAfter === balanceBefore + reward;

        if (!validTransaction) {
          throw new Error(
            "Existing referral transaction is inconsistent. Manual review required.",
          );
        }

        /*
        ==============================================
        LEGACY RECOVERY
        ==============================================

        A transaction already exists, but the referral
        may not have been marked rewarded.

        Synchronize the referral without crediting again.
        ==============================================
        */

        if (
          ELIGIBLE_REFERRAL_STATUSES.includes(referral.status)
        ) {
          const synchronizedReferral =
            await Referral.findOneAndUpdate(
              {
                _id: referral._id,
                status: {
                  $in: ELIGIBLE_REFERRAL_STATUSES,
                },
              },
              {
                $set: {
                  status: "rewarded",
                  qualifyingOrder: order._id,
                  rewardedAt: new Date(),
                },
              },
              {
                new: true,
                session,
                runValidators: true,
              },
            );

          if (!synchronizedReferral) {
            throw new Error(
              "Unable to synchronize the existing referral transaction.",
            );
          }

          processedReferral = synchronizedReferral;
          return;
        }

        if (referral.status === "rewarded") {
          processedReferral = referral;
          return;
        }

        throw new Error(
          "A referral transaction exists for a referral that is not eligible.",
        );
      }

      /*
      ================================================
      6. CHECK REFERRAL STATUS
      ================================================
      */

      if (referral.status === "rewarded") {
        throw new Error(
          "Referral is marked rewarded but its wallet transaction is missing. Manual review required.",
        );
      }

      if (
        !ELIGIBLE_REFERRAL_STATUSES.includes(referral.status)
      ) {
        return;
      }

      /*
      ================================================
      7. VERIFY THE REFERRER
      ================================================
      */

      const referrer = await User.findOne({
        _id: referral.referrer,
        role: "user",
        status: "active",
      })
        .select("_id walletBalance")
        .session(session);

      if (!referrer) {
        throw new Error("Eligible referral account was not found.");
      }

      const balanceBefore = Number(
        referrer.walletBalance ?? 0,
      );

      if (
        !Number.isFinite(balanceBefore) ||
        balanceBefore < 0
      ) {
        throw new Error("Referrer wallet balance is invalid.");
      }

      const balanceAfter = balanceBefore + reward;

      if (!Number.isFinite(balanceAfter)) {
        throw new Error(
          "Referral wallet balance calculation failed.",
        );
      }

      /*
      ================================================
      8. CLAIM THE REFERRAL
      ================================================
      */

      const claimedReferral = await Referral.findOneAndUpdate(
        {
          _id: referral._id,
          status: {
            $in: ELIGIBLE_REFERRAL_STATUSES,
          },
        },
        {
          $set: {
            status: "rewarded",
            qualifyingOrder: order._id,
            rewardedAt: new Date(),
          },
        },
        {
          new: true,
          session,
          runValidators: true,
        },
      );

      if (!claimedReferral) {
        // Abort rather than assume another process credited the wallet.
        throw new Error(
          "Unable to claim referral. Please retry the operation.",
        );
      }

      /*
      ================================================
      9. CREDIT THE REFERRER'S WALLET
      ================================================

      The balance condition prevents overwriting a balance
      that changed after it was read.
      ================================================
      */

      const updatedReferrer = await User.findOneAndUpdate(
        {
          _id: referrer._id,
          walletBalance: balanceBefore,
        },
        {
          $inc: {
            walletBalance: reward,
          },
        },
        {
          new: true,
          session,
          runValidators: true,
        },
      );

      if (!updatedReferrer) {
        throw new Error(
          "Wallet balance changed unexpectedly. Referral transaction aborted.",
        );
      }

      const actualBalanceAfter = Number(
        updatedReferrer.walletBalance,
      );

      if (
        !Number.isFinite(actualBalanceAfter) ||
        actualBalanceAfter !== balanceAfter
      ) {
        throw new Error(
          "Referral wallet balance verification failed.",
        );
      }

      /*
      ================================================
      10. CREATE WALLET TRANSACTION
      ================================================
      */

      await WalletTransaction.create(
        [
          {
            user: referrer._id,
            type: "credit",
            source: "referral",
            title: "Referral Bonus",
            amount: reward,
            balanceBefore,
            balanceAfter: actualBalanceAfter,
            reference: transactionReference,
            status: "completed",
          },
        ],
        { session },
      );

      /*
      ================================================
      11. SAVE RESULT
      ================================================
      */

      processedReferral = claimedReferral;

      console.log("==========================================");
      console.log("REFERRAL BONUS SUCCESSFULLY PROCESSED");
      console.log("Referral:", referral._id.toString());
      console.log("Referrer:", referrer._id.toString());
      console.log("Order:", order._id.toString());
      console.log("Bonus:", `₦${reward.toLocaleString()}`);
      console.log(
        "Balance Before:",
        `₦${balanceBefore.toLocaleString()}`,
      );
      console.log(
        "Balance After:",
        `₦${actualBalanceAfter.toLocaleString()}`,
      );
      console.log("==========================================");
    });

    return processedReferral;
  } catch (error) {
    console.error("Referral processing error:", error);
    throw error;
  } finally {
    await session.endSession();
  }
};

/*
=====================================================
GET USER REFERRAL STATS
=====================================================
*/

exports.getReferralStats = async (userId) => {
  if (!isValidId(userId)) {
    throw new Error("Invalid user ID.");
  }

  const referrals = await Referral.find({
    referrer: userId,
  }).sort({ createdAt: -1 });

  const total = referrals.length;

  const successful = referrals.filter(
    (item) => item.status === "rewarded",
  ).length;

  const pending = referrals.filter((item) =>
    ELIGIBLE_REFERRAL_STATUSES.includes(item.status),
  ).length;

  const qualified = referrals.filter(
    (item) => item.status === "qualified",
  ).length;

  const bonus = referrals
    .filter((item) => item.status === "rewarded")
    .reduce(
      (sum, item) => sum + Number(item.rewardAmount || 0),
      0,
    );

  return {
    total,
    successful,
    pending,
    qualified,
    bonus,
    referrals,
  };
};
