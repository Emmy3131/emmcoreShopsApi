
const express = require("express");
const router = express.Router();

const CategoryController = require("../controllers/categoryController");
const authController = require("../controllers/authController");

/*
=====================================================
PUBLIC CATEGORY ROUTES
=====================================================
*/

// Public category listing
router.get("/", CategoryController.getAllCategories);

// Public single category
router.get("/:id", CategoryController.getCategoryById);

/*
=====================================================
ADMIN CATEGORY ROUTES
=====================================================
*/

// CREATE CATEGORY
// Requires products:create
router.post(
  "/",
  authController.protect,
  authController.restrictToPermission("products:create"),
  CategoryController.createCategory
);

// UPDATE CATEGORY
// Requires products:update
router.patch(
  "/:id",
  authController.protect,
  authController.restrictToPermission("products:update"),
  CategoryController.updateCategory
);

// DELETE CATEGORY
// Requires products:delete
router.delete(
  "/:id",
  authController.protect,
  authController.restrictToPermission("products:delete"),
  CategoryController.deleteCategory
);

module.exports = router;
