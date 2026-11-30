// src/routes/payment.routes.ts
import { Router } from "express";
import { Role } from "@prisma/client";
import { PaymentController } from "../controllers/payment.controller";
import { FirmaController } from "../controllers/firma.controller";
import { authenticate, requireRole } from "../middlewares/auth.middleware";
import { uploadFirma } from "../middlewares/upload.middleware";

const router = Router();
const paymentController = new PaymentController();
const firmaController = new FirmaController();

router.use(authenticate);

// Cliente dueño
router.get("/:id/metodos-pago", requireRole(Role.CLIENT), paymentController.getPaymentMethods);
router.post("/:id/firmar", requireRole(Role.CLIENT), uploadFirma, firmaController.firmar);
router.post("/:id/reportar-pago", requireRole(Role.CLIENT), paymentController.reportPayment);

// Técnico asignado
router.post("/:id/confirmar-pago", requireRole(Role.WORKER), paymentController.confirmPayment);
router.post("/:id/rechazar-pago", requireRole(Role.WORKER), paymentController.rejectPayment);

export default router;

