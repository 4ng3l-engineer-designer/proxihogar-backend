// src/controllers/firma.controller.ts
import { Request, Response } from "express";
import { FirmaService } from "../services/firma.service";
import { HttpError } from "../utils/errors";

export class FirmaController {
  constructor(private readonly firmaService = new FirmaService()) {}

  firmar = async (req: Request, res: Response): Promise<void> => {
    try {
      const requestId = req.params.id as string;
      const result = await this.firmaService.registrarFirma(requestId, req.user!.id, req.file);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en POST /api/requests/:id/firmar:", error);
      res.status(500).json({ error: "Error interno del servidor." });
    }
  };
}

