
const mongoose = require("mongoose");

const NIGERIAN_STATES = [
  "Abia",
  "Adamawa",
  "Akwa Ibom",
  "Anambra",
  "Bauchi",
  "Bayelsa",
  "Benue",
  "Borno",
  "Cross River",
  "Delta",
  "Ebonyi",
  "Edo",
  "Ekiti",
  "Enugu",
  "Gombe",
  "Imo",
  "Jigawa",
  "Kaduna",
  "Kano",
  "Katsina",
  "Kebbi",
  "Kogi",
  "Kwara",
  "Lagos",
  "Nasarawa",
  "Niger",
  "Ogun",
  "Ondo",
  "Osun",
  "Oyo",
  "Plateau",
  "Rivers",
  "Sokoto",
  "Taraba",
  "Yobe",
  "Zamfara",
  "Federal Capital Territory",
];

const deliveryZoneSchema = new mongoose.Schema(
  {
    state: {
      type: String,
      required: [true, "Delivery state is required"],
      enum: {
        values: NIGERIAN_STATES,
        message: "Please provide a valid Nigerian state",
      },
      unique: true,
      trim: true,
    },

    fee: {
      type: Number,
      required: [true, "Delivery fee is required"],
      min: [0, "Delivery fee cannot be negative"],
    },

    estimatedDays: {
      type: Number,
      default: 3,
      min: [1, "Estimated delivery must be at least one day"],
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

deliveryZoneSchema.index({ isActive: 1 });

module.exports = mongoose.model("DeliveryZone", deliveryZoneSchema);
