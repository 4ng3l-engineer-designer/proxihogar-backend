// src/routes/paymentMethod.routes.ts
import { Router } from "express";
import { Role } from "@prisma/client";
import { PaymentMethodController } from "../controllers/paymentMethod.controller";
import { authenticate, requireRole } from "../middlewares/auth.middleware";
import { uploadQr } from "../middlewares/upload.middleware";

const router = Router();
const paymentMethodController = new PaymentMethodController();

// Todas las rutas requieren autenticación y rol WORKER
router.use(authenticate, requireRole(Role.WORKER));

// GET /api/technicians/me/metodos-cobro
router.get("/", paymentMethodController.getAll);

// POST /api/technicians/me/metodos-cobro
router.post("/", paymentMethodController.create);

// POST /api/technicians/me/metodos-cobro/:metodoId/qr
router.post("/:metodoId/qr", uploadQr, paymentMethodController.uploadQr);

// DELETE /api/technicians/me/metodos-cobro/:metodoId/qr
router.delete("/:metodoId/qr", paymentMethodController.deleteQr);

// PUT /api/technicians/me/metodos-cobro/:metodoId
router.put("/:metodoId", paymentMethodController.update);

// DELETE /api/technicians/me/metodos-cobro/:metodoId
router.delete("/:metodoId", paymentMethodController.remove);

export default router;

