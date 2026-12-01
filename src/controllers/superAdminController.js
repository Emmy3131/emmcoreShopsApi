
const User = require("../models/UserModel");
const Product = require("../models/ProductsModel");
const Order = require("../models/OrderModel");
const catchAsync = require("../utils/catchAsync");

/*
|--------------------------------------------------------------------------
| SUPER ADMIN PLATFORM OVERVIEW
|--------------------------------------------------------------------------
| Returns platform-wide statistics and recent activity.
| Access is restricted by superAdminRoutes.js.
|--------------------------------------------------------------------------
*/

exports.getOverview = catchAsync(async (req, res) => {
  const [
    totalAccounts,
    totalCustomers,
    totalVendors,
    totalAdmins,
    totalSuperAdmins,
    totalAssistantAdmins,
    activeCustomers,
    inactiveCustomers,
    activeAdmins,
    activeAssistantAdmins,

    totalProducts,
    activeProducts,
    inactiveProducts,
    lowStockProducts,
    outOfStockProducts,

    totalOrders,
    pendingOrders,
    processingOrders,
    shippedOrders,
    deliveredOrders,
    cancelledOrders,
    paidOrders,
    failedPayments,

    revenueResult,
    recentUsers,
    recentOrders,
    lowStockList,
  ] = await Promise.all([
    // USER AND STAFF COUNTS
    User.countDocuments(),

    User.countDocuments({ role: "user" }),
    User.countDocuments({ role: "vendor" }),
    User.countDocuments({ role: "admin" }),
    User.countDocuments({ role: "superadmin" }),
    User.countDocuments({ role: "subadmin" }),

    User.countDocuments({ role: "user", status: "active" }),
    User.countDocuments({ role: "user", status: "inactive" }),

    User.countDocuments({ role: "admin", status: "active" }),
    User.countDocuments({ role: "subadmin", status: "active" }),

    // PRODUCT COUNTS
    Product.countDocuments(),

    Product.countDocuments({
      $or: [{ isActive: true }, { active: true }],
    }),

    Product.countDocuments({
      isActive: false,
      active: false,
    }),

    Product.countDocuments({
      stock: { $gt: 0, $lte: 10 },
    }),

    Product.countDocuments({
      stock: 0,
    }),

    // ORDER COUNTS
    Order.countDocuments(),

    Order.countDocuments({ orderStatus: "pending" }),
    Order.countDocuments({ orderStatus: "processing" }),
    Order.countDocuments({ orderStatus: "shipped" }),
    Order.countDocuments({ orderStatus: "delivered" }),
    Order.countDocuments({ orderStatus: "cancelled" }),

    Order.countDocuments({ paymentStatus: "paid" }),
    Order.countDocuments({ paymentStatus: "failed" }),

    // REVENUE FROM PAID ORDERS ONLY
    Order.aggregate([
      {
        $match: {
          paymentStatus: "paid",
        },
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$totalPrice" },
        },
      },
    ]),

    // RECENT REGISTERED ACCOUNTS
    User.find()
      .select(
        "firstName lastName email role status createdAt staffProfile"
      )
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),

    // RECENT ORDERS
    Order.find()
      .populate("user", "firstName lastName email")
      .select(
        "user orderItems totalPrice paymentStatus orderStatus createdAt"
      )
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),

    // PRODUCTS WITH LOW STOCK
    Product.find({
      stock: { $gt: 0, $lte: 10 },
    })
      .select("name image stock price isActive")
      .sort({ stock: 1 })
      .limit(5)
      .lean(),
  ]);

  const totalRevenue =
    revenueResult.length > 0
      ? revenueResult[0].totalRevenue
      : 0;

  res.status(200).json({
    status: "success",

    data: {
      users: {
        totalAccounts,
        totalCustomers,
        activeCustomers,
        inactiveCustomers,
        totalVendors,
      },

      staff: {
        totalAdmins,
        activeAdmins,
        totalSuperAdmins,
        totalAssistantAdmins,
        activeAssistantAdmins,
        assistantAdminLimit: 3,
        assistantAdminSlotsRemaining: Math.max(
          0,
          3 - totalAssistantAdmins
        ),
      },

      products: {
        totalProducts,
        activeProducts,
        inactiveProducts,
        lowStockProducts,
        outOfStockProducts,
      },

      orders: {
        totalOrders,
        pendingOrders,
        processingOrders,
        shippedOrders,
        deliveredOrders,
        cancelledOrders,
        paidOrders,
        failedPayments,
      },

      revenue: {
        totalRevenue,
      },

      recentUsers,
      recentOrders,
      lowStockList,
    },
  });
});
