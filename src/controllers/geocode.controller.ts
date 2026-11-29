// src/controllers/geocode.controller.ts
import { Request, Response } from "express";
import { GeocodeService } from "../services/geocode.service";
import { HttpError } from "../utils/errors";

export class GeocodeController {
  constructor(private readonly geocodeService = new GeocodeService()) {}

  reverse = async (req: Request, res: Response): Promise<void> => {
    try {
      const { lat, lng } = req.query;

      if (
        lat === undefined ||
        lng === undefined ||
        typeof lat !== "string" ||
        typeof lng !== "string" ||
        lat.trim() === "" ||
        lng.trim() === ""
      ) {
        res.status(400).json({
          error: "Los parámetros 'lat' y 'lng' son requeridos.",
        });
        return;
      }

      const parsedLat = Number(lat);
      const parsedLng = Number(lng);

      if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
        res.status(400).json({
          error: "Los parámetros 'lat' y 'lng' deben ser números válidos.",
        });
        return;
      }

      if (parsedLat < -90 || parsedLat > 90 || parsedLng < -180 || parsedLng > 180) {
        res.status(400).json({
          error: "Coordenadas fuera de rango válido (-90 a 90 para lat, -180 a 180 para lng).",
        });
        return;
      }

      const result = await this.geocodeService.reverseGeocode(parsedLat, parsedLng);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error("Error en GET /api/geocode/reverse:", error);
      res.status(500).json({
        error: "Ocurrió un error interno al procesar la solicitud.",
      });
    }
  };
}

