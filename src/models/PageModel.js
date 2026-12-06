const mongoose = require("mongoose");

const pageSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Page title is required"],
      trim: true,
      maxlength: [150, "Page title cannot exceed 150 characters"],
    },

    slug: {
      type: String,
      required: [true, "Page slug is required"],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [180, "Page slug cannot exceed 180 characters"],
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Please provide a valid URL slug"],
    },

    content: {
      type: String,
      required: [true, "Page content is required"],
    },

    metaDescription: {
      type: String,
      default: "",
      trim: true,
      maxlength: [320, "Meta description cannot exceed 320 characters"],
    },

    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
    },

    section: {
      type: String,
      enum: ["company", "help", "legal", "affiliate"],
      default: "company",
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Page", pageSchema);
