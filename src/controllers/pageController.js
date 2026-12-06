const PageModel = require("../models/PageModel");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");

/*
=====================================================
ADMIN AUTHORIZATION HELPER
=====================================================
*/

const requireAdmin = (req) => {
  const role = req.user?.role;

  if (!["admin", "superadmin"].includes(role)) {
    throw new AppError("You are not authorized to manage CMS pages.", 403);
  }
};

/*
=====================================================
ALLOWED PAGE UPDATE FIELDS
=====================================================
*/

const ALLOWED_UPDATE_FIELDS = [
  "slug",
  "title",
  "content",
  "metaDescription",
  "status",
  "section",
];

/*
=====================================================
CREATE PAGE
Admin and Super Admin only
=====================================================
*/

exports.createPage = catchAsync(async (req, res) => {
  requireAdmin(req);

  const { slug, title, content, metaDescription, status, section } = req.body;

  if (!slug || !title || !content) {
    throw new AppError("Slug, title and content are required.", 400);
  }

  // Check duplicate slug
  const existingPage = await PageModel.findOne({ slug });

  if (existingPage) {
    throw new AppError("A page with this slug already exists.", 400);
  }

  // Create using explicitly allowed fields
  const page = await PageModel.create({
    slug,
    title,
    content,
    metaDescription,
    status: status || "draft",
    section: section || "company",
  });

  res.status(201).json({
    status: "success",
    data: page,
  });
});

/*
=====================================================
GET ALL CMS PAGES
Admin and Super Admin only
=====================================================
*/

exports.getPages = catchAsync(async (req, res) => {
  requireAdmin(req);

  const pages = await PageModel.find().sort("-createdAt");

  res.status(200).json({
    status: "success",
    results: pages.length,
    data: pages,
  });
});

/*
=====================================================
GET ALL PUBLISHED PAGES
PUBLIC
=====================================================
*/

exports.getPublishedPages = catchAsync(async (req, res) => {
  const pages = await PageModel.find({
    status: "published",
  }).sort("-createdAt");

  res.status(200).json({
    status: "success",
    results: pages.length,
    data: pages,
  });
});

/*
=====================================================
GET PUBLISHED PAGE BY SLUG
PUBLIC
Draft and unpublished pages are never returned
=====================================================
*/

exports.getPageBySlug = catchAsync(async (req, res) => {
  const page = await PageModel.findOne({
    slug: req.params.slug,
    status: "published",
  });

  if (!page) {
    throw new AppError("Page not found.", 404);
  }

  res.status(200).json({
    status: "success",
    data: page,
  });
});

/*
=====================================================
GET PAGE BY ID
Admin and Super Admin only
=====================================================
*/

exports.getPageById = catchAsync(async (req, res) => {
  requireAdmin(req);

  const page = await PageModel.findById(req.params.id);

  if (!page) {
    throw new AppError("Page not found.", 404);
  }

  res.status(200).json({
    status: "success",
    data: page,
  });
});

/*
=====================================================
GET PUBLISHED PAGES BY SECTION
PUBLIC
=====================================================
*/

exports.getPagesBySection = catchAsync(async (req, res) => {
  const { section } = req.params;

  const pages = await PageModel.find({
    section,
    status: "published",
  }).sort("-createdAt");

  res.status(200).json({
    status: "success",
    results: pages.length,
    data: pages,
  });
});

/*
=====================================================
UPDATE PAGE
Admin and Super Admin only
=====================================================
*/

exports.updatePage = catchAsync(async (req, res) => {
  requireAdmin(req);

  // Only allow approved fields
  const updateData = {};

  ALLOWED_UPDATE_FIELDS.forEach((field) => {
    if (req.body[field] !== undefined) {
      updateData[field] = req.body[field];
    }
  });

  if (Object.keys(updateData).length === 0) {
    throw new AppError(
      "Please provide at least one valid field to update.",
      400,
    );
  }

  // Check duplicate slug if slug is being changed
  if (updateData.slug) {
    const existingPage = await PageModel.findOne({
      slug: updateData.slug,
      _id: { $ne: req.params.id },
    });

    if (existingPage) {
      throw new AppError("A page with this slug already exists.", 400);
    }
  }

  const page = await PageModel.findById(req.params.id);

  if (!page) {
    throw new AppError("Page not found.", 404);
  }

  // Apply only allowed updates
  Object.assign(page, updateData);

  await page.save();

  res.status(200).json({
    status: "success",
    data: page,
  });
});

/*
=====================================================
DELETE PAGE
Admin and Super Admin only
=====================================================
*/

exports.deletePage = catchAsync(async (req, res) => {
  requireAdmin(req);

  const deletedPage = await PageModel.findByIdAndDelete(req.params.id);

  if (!deletedPage) {
    throw new AppError("Page not found.", 404);
  }

  res.status(200).json({
    status: "success",
    message: "Page deleted successfully",
  });
});

/*
=====================================================
PREVIEW PAGE
Admin and Super Admin only
Allows previewing draft and unpublished pages
=====================================================
*/

exports.previewPage = catchAsync(async (req, res) => {
  requireAdmin(req);

  const page = await PageModel.findOne({
    slug: req.params.slug,
  });

  if (!page) {
    throw new AppError("Page not found.", 404);
  }

  res.status(200).json({
    status: "success",
    data: page,
  });
});
