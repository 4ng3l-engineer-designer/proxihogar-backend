// src/routes/niveles.routes.ts
import { Router, Request, Response } from "express";

const router = Router();

const NIVELES_REQUISITOS = [
  { nivel: "BRONCE", trabajosMinimos: 0, calificacionMinima: null, resenasMinimas: 0 },
  { nivel: "PLATA", trabajosMinimos: 10, calificacionMinima: 3.5, resenasMinimas: 1 },
  { nivel: "ORO", trabajosMinimos: 25, calificacionMinima: 4.0, resenasMinimas: 1 },
  { nivel: "DIAMANTE", trabajosMinimos: 50, calificacionMinima: 4.5, resenasMinimas: 1 },
];

// GET /api/niveles (pública)
router.get("/", (_req: Request, res: Response): void => {
  res.status(200).json({ niveles: NIVELES_REQUISITOS });
});

export default router;

