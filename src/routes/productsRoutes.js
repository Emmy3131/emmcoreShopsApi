const express = require("express");
const router = express.Router();

const productController = require("../controllers/productsConttroller");
const authController = require("../controllers/authController");
const upload = require("../middlewares/uploadMiddlewares");

// ================================================
// PUBLIC PRODUCT ROUTES
// ================================================

router.get("/", productController.getProducts);
router.get("/search", productController.searchProducts);
router.get("/new-arrivals", productController.getNewArrivals);
router.get("/trending", productController.getTrendingProducts);
router.get("/flash-sale", productController.getFlashSaleProducts);
router.get("/category/:id", productController.getProductsByCategory);
router.get("/related/:id", productController.getRelatedProducts);

// ================================================
// ADMIN PRODUCT STATISTICS
// Admin and Super Admin: full access
// Sub Admin: requires products:read
// ================================================

router.get(
  "/admin/stats",
  authController.protect,
  authController.restrictToPermission("products:read"),
  productController.productStats,
);

// ================================================
// CREATE PRODUCT
// Requires products:create
// ================================================

router.post(
  "/",
  authController.protect,
  authController.restrictToPermission("products:create"),
  upload.single("image"),
  productController.createProduct,
);

// ================================================
// UPDATE PRODUCT
// Requires products:update
// ================================================

router.patch(
  "/:id",
  authController.protect,
  authController.restrictToPermission("products:update"),
  upload.single("image"),
  productController.updateProduct,
);

// ================================================
// PRODUCT ACTIONS
// All require products:update
// ================================================

router.patch(
  "/:id/toggle-active",
  authController.protect,
  authController.restrictToPermission("products:update"),
  productController.toggleActive,
);

router.patch(
  "/:id/toggle-featured",
  authController.protect,
  authController.restrictToPermission("products:update"),
  productController.toggleFeatured,
);

router.patch(
  "/:id/toggle-trending",
  authController.protect,
  authController.restrictToPermission("products:update"),
  productController.toggleTrending,
);

router.patch(
  "/:id/toggle-flash-sale",
  authController.protect,
  authController.restrictToPermission("products:update"),
  productController.toggleFlashSale,
);

// ================================================
// DELETE PRODUCT
// Requires products:delete
// ================================================

router.delete(
  "/:id",
  authController.protect,
  authController.restrictToPermission("products:delete"),
  productController.deleteProduct,
);

// ================================================
// GET SINGLE PRODUCT
// Public storefront access
// ================================================

router.get("/:id", productController.getProduct);

module.exports = router;
