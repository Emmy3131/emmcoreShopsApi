
const express = require("express");
const router = express.Router();

const HeroBannerController = require("../controllers/heroBannerController");
const authController = require("../controllers/authController");

// PUBLIC
router.get("/", HeroBannerController.getHeroBanner);

// ADMIN AND SUPER ADMIN
router.get(
  "/admin",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.getHeroBanners
);

router.post(
  "/",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.createHeroBanner
);

router.get(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.getSingleHeroBanner
);

router.patch(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.updateHeroBanner
);

router.delete(
  "/:id",
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
  HeroBannerController.deleteHeroBanner
);

module.exports = router;
