// src/controllers/paymentMethod.controller.ts
import { Request, Response } from "express";
import { PaymentMethodService } from "../services/paymentMethod.service";
import { HttpError } from "../utils/errors";

export class PaymentMethodController {
  constructor(private readonly paymentMethodService = new PaymentMethodService()) {}

  getAll = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.paymentMethodService.getMyPaymentMethods(req.user!.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en GET /api/technicians/me/metodos-cobro:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    try {
      const created = await this.paymentMethodService.createPaymentMethod(
        req.user!.id,
        req.body ?? {}
      );
      res.status(201).json(created);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/technicians/me/metodos-cobro:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    try {
      const metodoId = req.params.metodoId as string;
      const updated = await this.paymentMethodService.updatePaymentMethod(
        req.user!.id,
        metodoId,
        req.body ?? {}
      );
      res.status(200).json(updated);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en PUT /api/technicians/me/metodos-cobro/:metodoId:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    try {
      const metodoId = req.params.metodoId as string;
      const result = await this.paymentMethodService.deletePaymentMethod(req.user!.id, metodoId);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en DELETE /api/technicians/me/metodos-cobro/:metodoId:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  uploadQr = async (req: Request, res: Response): Promise<void> => {
    try {
      const metodoId = req.params.metodoId as string;
      const result = await this.paymentMethodService.uploadQr(req.user!.id, metodoId, req.file);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/technicians/me/metodos-cobro/:metodoId/qr:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  registerConsent = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.paymentMethodService.registerPaymentConsent(req.user!.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/technicians/me/consentimiento-pago:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  revokeConsent = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.paymentMethodService.revokePaymentConsent(req.user!.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en DELETE /api/technicians/me/consentimiento-pago:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };

  deleteQr = async (req: Request, res: Response): Promise<void> => {
    try {
      const metodoId = req.params.metodoId as string;
      const result = await this.paymentMethodService.deleteQr(req.user!.id, metodoId);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en DELETE /api/technicians/me/metodos-cobro/:metodoId/qr:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };
}

