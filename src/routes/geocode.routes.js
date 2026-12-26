const express = require("express");
const router = express.Router();

const geocodeController = require("../controllers/geocode.controller");

router.get("/reverse", geocodeController.reverseGeocode);

module.exports = router;
