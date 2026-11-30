// src/services/nivel.service.ts
import { prisma } from "../utils/prisma";
import { HttpError } from "../utils/errors";

export type NivelTecnico = "BRONCE" | "PLATA" | "ORO" | "DIAMANTE";

export interface SiguienteNivelInfo {
  nivel: NivelTecnico;
  trabajosFaltantes: number;
  calificacionRequerida: number;
}

export interface NivelProgresoResponse {
  nivel: NivelTecnico;
  cantidadTrabajos: number;
  calificacionPromedio: number;
  siguienteNivel: SiguienteNivelInfo | null;
}

const NIVEL_ORDER: Record<NivelTecnico, number> = {
  BRONCE: 0,
  PLATA: 1,
  ORO: 2,
  DIAMANTE: 3,
};

function normalizeNivel(raw: string | null | undefined): NivelTecnico {
  if (raw === "DIAMANTE" || raw === "ORO" || raw === "PLATA" || raw === "BRONCE") {
    return raw;
  }
  return "BRONCE";
}

function evaluarNivelPorMetricas(
  cantidadTrabajos: number,
  calificacionPromedio: number
): NivelTecnico {
  if (cantidadTrabajos >= 50 && calificacionPromedio >= 4.5) {
    return "DIAMANTE";
  }
  if (cantidadTrabajos >= 25 && calificacionPromedio >= 4.0) {
    return "ORO";
  }
  if (cantidadTrabajos >= 10 && calificacionPromedio >= 3.5) {
    return "PLATA";
  }
  return "BRONCE";
}

/**
 * Calcula y actualiza el nivel del técnico si alcanza un nivel superior.
 * REGLA CLAVE: El nivel NUNCA baja.
 */
export async function calcularNivel(tecnicoId: string): Promise<NivelTecnico> {
  const tech = await prisma.technician.findUnique({
    where: { id: tecnicoId },
    select: {
      id: true,
      nivel: true,
      cantidadTrabajos: true,
      cantidadResenas: true,
      calificacion: true,
    },
  });

  if (!tech) {
    throw new HttpError(404, "Técnico no encontrado.");
  }

  const nivelActual = normalizeNivel(tech.nivel);

  // Un técnico sin reseñas no puede subir de nivel aunque tenga calificación por defecto (5.0)
  if (tech.cantidadResenas === 0) {
    return nivelActual;
  }

  const nivelCalculado = evaluarNivelPorMetricas(tech.cantidadTrabajos, tech.calificacion);

  if (NIVEL_ORDER[nivelCalculado] > NIVEL_ORDER[nivelActual]) {
    await prisma.technician.update({
      where: { id: tecnicoId },
      data: { nivel: nivelCalculado },
    });
    return nivelCalculado;
  }

  return nivelActual;
}

/**
 * Obtiene el estado de nivel actual y el progreso hacia el siguiente nivel.
 */
export async function obtenerProgresoNivel(tecnicoId: string): Promise<NivelProgresoResponse> {
  const tech = await prisma.technician.findUnique({
    where: { id: tecnicoId },
    select: {
      id: true,
      nivel: true,
      cantidadTrabajos: true,
      calificacion: true,
    },
  });

  if (!tech) {
    throw new HttpError(404, "Técnico no encontrado.");
  }

  const nivelActual = normalizeNivel(tech.nivel);
  let siguienteNivel: SiguienteNivelInfo | null = null;

  if (nivelActual === "BRONCE") {
    siguienteNivel = {
      nivel: "PLATA",
      trabajosFaltantes: Math.max(0, 10 - tech.cantidadTrabajos),
      calificacionRequerida: 3.5,
    };
  } else if (nivelActual === "PLATA") {
    siguienteNivel = {
      nivel: "ORO",
      trabajosFaltantes: Math.max(0, 25 - tech.cantidadTrabajos),
      calificacionRequerida: 4.0,
    };
  } else if (nivelActual === "ORO") {
    siguienteNivel = {
      nivel: "DIAMANTE",
      trabajosFaltantes: Math.max(0, 50 - tech.cantidadTrabajos),
      calificacionRequerida: 4.5,
    };
  }

  return {
    nivel: nivelActual,
    cantidadTrabajos: tech.cantidadTrabajos,
    calificacionPromedio: tech.calificacion,
    siguienteNivel,
  };
}

