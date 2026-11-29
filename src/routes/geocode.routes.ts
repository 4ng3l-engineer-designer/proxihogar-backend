// src/routes/geocode.routes.ts
import { Router } from "express";
import { GeocodeController } from "../controllers/geocode.controller";
import { authenticate } from "../middlewares/auth.middleware";

const router = Router();
const geocodeController = new GeocodeController();

// GET /api/geocode/reverse?lat=-12.1722&lng=-77.0122
router.get("/reverse", authenticate, geocodeController.reverse);

export default router;

