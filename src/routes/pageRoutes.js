
const express = require("express");
const router = express.Router();

const PageController = require("../controllers/pageController");
const authController = require("../controllers/authController");

/*
=====================================================
ADMIN ACCESS
=====================================================
*/

const protectAdmin = [
  authController.protect,
  authController.restrictTo("admin", "superadmin"),
];

/*
=====================================================
PUBLIC CMS ROUTES
=====================================================
*/

// Get published pages
router.get("/published", PageController.getPublishedPages);

// Get a published page by slug
router.get("/slug/:slug", PageController.getPageBySlug);

/*
=====================================================
ADMIN CMS ROUTES
Only Admin and Super Admin
=====================================================
*/

// Get all pages for admin management
router.get("/", ...protectAdmin, PageController.getPages);

// Create page
router.post("/", ...protectAdmin, PageController.createPage);

// Preview unpublished or draft page
router.get(
  "/preview/:slug",
  ...protectAdmin,
  PageController.previewPage
);

// Get page by ID for admin editing
router.get("/:id", ...protectAdmin, PageController.getPageById);

// Update page
router.patch("/:id", ...protectAdmin, PageController.updatePage);

// Delete page
router.delete("/:id", ...protectAdmin, PageController.deletePage);

module.exports = router;
