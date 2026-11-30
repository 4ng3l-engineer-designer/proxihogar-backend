// src/controllers/payment.controller.ts
import { Request, Response } from "express";
import { PaymentService } from "../services/payment.service";
import { HttpError } from "../utils/errors";

export class PaymentController {
  constructor(private readonly paymentService = new PaymentService()) {}

  getPaymentMethods = async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = req.params.id as string;
      const result = await this.paymentService.getRequestPaymentMethods(requestId, req.user!.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en GET /api/requests/:id/metodos-pago:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  reportPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = req.params.id as string;
      const result = await this.paymentService.reportPayment(
        requestId,
        req.user!.id,
        req.body ?? {}
      );
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/requests/:id/reportar-pago:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  confirmPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = req.params.id as string;
      const result = await this.paymentService.confirmPayment(requestId, req.user!.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/requests/:id/confirmar-pago:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  rejectPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = req.params.id as string;
      const result = await this.paymentService.rejectPayment(
        requestId,
        req.user!.id,
        req.body ?? {}
      );
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/requests/:id/rechazar-pago:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };
}

