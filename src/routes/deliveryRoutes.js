const express = require("express");

const router = express.Router();

const deliveryController = require("../controllers/deliveryController");
const authController = require("../controllers/authController");

/*
=====================================================
PUBLIC ROUTE
=====================================================
*/

// Anyone can view active delivery fees.
router.get("/", deliveryController.getActiveDeliveryZones);

/*
=====================================================
ADMIN ROUTES
=====================================================
*/

// Only admin and superadmin can manage delivery pricing.
router.use(authController.protect);
router.use(authController.restrictTo("admin", "superadmin"));

// Initialize all 37 Nigerian delivery zones
router.post("/initialize", deliveryController.initializeDeliveryZones);

// Get all zones, including inactive ones.
router.get("/manage", deliveryController.getAllDeliveryZones);

// Create a delivery zone.
router.post("/", deliveryController.createDeliveryZone);

// Update delivery fee, state, estimated days or status.
router.patch("/:id", deliveryController.updateDeliveryZone);

// Activate or deactivate a delivery zone.
router.patch("/:id/status", deliveryController.updateDeliveryZoneStatus);

module.exports = router;
