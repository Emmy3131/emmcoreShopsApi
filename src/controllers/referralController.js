const Referral = require("../models/RefferalModel");
const User = require("../models/UserModel");

const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");

/*
=====================================================
ROLE VALIDATION HELPERS
=====================================================
*/

const requireCustomer = (req) => {
  if (!req.user || req.user.role !== "user") {
    throw new AppError(
      "You are not authorized to access customer referral information.",
      403,
    );
  }
};

const requireAdmin = (req) => {
  if (!req.user || !["admin", "superadmin"].includes(req.user.role)) {
    throw new AppError(
      "You are not authorized to access referral management.",
      403,
    );
  }
};

/*
=====================================================
GET MY REFERRAL DASHBOARD
=====================================================
*/

exports.getMyReferralDashboard = catchAsync(async (req, res, next) => {
  requireCustomer(req);

  const userId = req.user._id;

  const user = await User.findById(userId).select(
    "firstName lastName referralCode",
  );

  if (!user) {
    return next(new AppError("User not found.", 404));
  }

  const referrals = await Referral.find({
    referrer: userId,
  })
    .populate("referredUser", "firstName lastName")
    .sort({ createdAt: -1 });

  const totalReferrals = referrals.length;

  const successfulReferrals = referrals.filter(
    (ref) => ref.status === "rewarded",
  ).length;

  const pendingReferrals = referrals.filter(
    (ref) => ref.status === "pending",
  ).length;

  const totalBonus = referrals
    .filter((ref) => ref.status === "rewarded")
    .reduce((sum, ref) => sum + Number(ref.rewardAmount || 0), 0);

  const frontendUrl = process.env.FRONTEND_URL;

  res.status(200).json({
    status: "success",

    data: {
      referralCode: user.referralCode || null,

      referralLink:
        user.referralCode && frontendUrl
          ? `${frontendUrl.replace(/\/$/, "")}/signup?ref=${encodeURIComponent(user.referralCode)}`
          : null,

      totalReferrals,

      successfulReferrals,

      pendingReferrals,

      totalBonus,

      referrals,
    },
  });
});

/*
=====================================================
GET MY REFERRAL HISTORY
=====================================================
*/

exports.getReferralHistory = catchAsync(async (req, res, next) => {
  requireCustomer(req);

  const referrals = await Referral.find({
    referrer: req.user._id,
  })
    .populate("referredUser", "firstName lastName")
    .sort({ createdAt: -1 });

  res.status(200).json({
    status: "success",

    results: referrals.length,

    data: referrals,
  });
});

/*
=====================================================
ADMIN GET ALL REFERRALS
=====================================================
*/

exports.getAllReferrals = catchAsync(async (req, res, next) => {
  requireAdmin(req);

  const referrals = await Referral.find()
    .populate("referrer", "firstName lastName email")
    .populate("referredUser", "firstName lastName email")
    .sort({ createdAt: -1 });

  res.status(200).json({
    status: "success",

    results: referrals.length,

    data: referrals,
  });
});
