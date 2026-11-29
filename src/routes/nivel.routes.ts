// src/routes/nivel.routes.ts
import { Router, Request, Response } from "express";
import { authenticate } from "../middlewares/auth.middleware";
import { obtenerProgresoNivel } from "../services/nivel.service";
import { HttpError } from "../utils/errors";

const router = Router();

// GET /api/technicians/:id/nivel
router.get("/:id/nivel", authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const tecnicoId = req.params.id as string;
    const progreso = await obtenerProgresoNivel(tecnicoId);
    res.status(200).json(progreso);
  } catch (error) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error("Error en GET /api/technicians/:id/nivel:", error);
    res.status(500).json({ error: "Error interno del servidor." });
  }
});

export default router;

