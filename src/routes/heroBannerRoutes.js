const express = require("express");
const router = express.Router();

const HeroBannerController = require("../controllers/heroBannerController");
const authController = require("../controllers/authController");

/*
=====================================================
PUBLIC HERO BANNER ROUTES
=====================================================
*/

// Homepage slider
router.get("/", HeroBannerController.getHeroBanner);

/*
=====================================================
ADMIN HERO BANNER ROUTES
Only Admin and Super Admin
=====================================================
*/

// Get all banners for admin management
router.get(
  "/admin",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.getHeroBanners,
);

// Create banner
router.post(
  "/",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.createHeroBanner,
);

// Get single banner for editing
router.get(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.getSingleHeroBanner,
);

// Update banner
router.patch(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.updateHeroBanner,
);

// Delete banner
router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.deleteHeroBanner,
);

module.exports = router;
