// src/services/paymentMethod.service.ts
import { TechnicianPaymentMethod } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { HttpError } from "../utils/errors";

const CREATABLE_TYPES = new Set(["YAPE", "PLIN", "TRANSFERENCIA"]);

export interface PaymentMethodInput {
  tipo?: unknown;
  numeroCelular?: unknown;
  titularNombre?: unknown;
  banco?: unknown;
  numeroCuenta?: unknown;
  cci?: unknown;
}

function cleanOptionalString(value: unknown, fieldName: string): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    throw new HttpError(400, `El campo '${fieldName}' debe ser texto.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export class PaymentMethodService {
  private async getTechnicianIdByUserId(userId: string): Promise<string> {
    const tech = await prisma.technician.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!tech) {
      throw new HttpError(404, "Perfil de técnico no encontrado.");
    }
    return tech.id;
  }

  private async ensureEfectivoExists(tecnicoId: string): Promise<void> {
    await prisma.technicianPaymentMethod.upsert({
      where: {
        tecnicoId_tipo: {
          tecnicoId,
          tipo: "EFECTIVO",
        },
      },
      update: {},
      create: {
        tecnicoId,
        tipo: "EFECTIVO",
        activo: true,
      },
    });
  }

  private validateFieldsByType(
    tipo: string,
    fields: {
      numeroCelular: string | null;
      titularNombre: string | null;
      banco: string | null;
      numeroCuenta: string | null;
      cci: string | null;
    }
  ): void {
    if (tipo === "YAPE" || tipo === "PLIN") {
      if (!fields.numeroCelular) {
        throw new HttpError(400, `El campo 'numeroCelular' es obligatorio para ${tipo}.`);
      }
      if (!fields.titularNombre) {
        throw new HttpError(400, `El campo 'titularNombre' es obligatorio para ${tipo}.`);
      }
    } else if (tipo === "TRANSFERENCIA") {
      if (!fields.banco) {
        throw new HttpError(400, "El campo 'banco' es obligatorio para TRANSFERENCIA.");
      }
      if (!fields.titularNombre) {
        throw new HttpError(400, "El campo 'titularNombre' es obligatorio para TRANSFERENCIA.");
      }
      if (!fields.numeroCuenta && !fields.cci) {
        throw new HttpError(
          400,
          "Debes proporcionar 'numeroCuenta' o 'cci' para TRANSFERENCIA."
        );
      }
    }
  }

  async getMyPaymentMethods(userId: string): Promise<{ metodos: TechnicianPaymentMethod[] }> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);
    await this.ensureEfectivoExists(tecnicoId);

    const metodos = await prisma.technicianPaymentMethod.findMany({
      where: { tecnicoId, activo: true },
      orderBy: { createdAt: "asc" },
    });

    return { metodos };
  }

  async createPaymentMethod(
    userId: string,
    body: PaymentMethodInput
  ): Promise<TechnicianPaymentMethod> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);

    if (typeof body.tipo !== "string" || body.tipo.trim() === "") {
      throw new HttpError(400, "El campo 'tipo' es obligatorio.");
    }

    const tipo = body.tipo.trim().toUpperCase();
    if (!CREATABLE_TYPES.has(tipo)) {
      throw new HttpError(
        400,
        "El campo 'tipo' debe ser YAPE, PLIN o TRANSFERENCIA (EFECTIVO ya existe por defecto)."
      );
    }

    const fields = {
      numeroCelular: cleanOptionalString(body.numeroCelular, "numeroCelular"),
      titularNombre: cleanOptionalString(body.titularNombre, "titularNombre"),
      banco: cleanOptionalString(body.banco, "banco"),
      numeroCuenta: cleanOptionalString(body.numeroCuenta, "numeroCuenta"),
      cci: cleanOptionalString(body.cci, "cci"),
    };

    this.validateFieldsByType(tipo, fields);

    const existing = await prisma.technicianPaymentMethod.findUnique({
      where: {
        tecnicoId_tipo: {
          tecnicoId,
          tipo,
        },
      },
    });

    if (existing && existing.activo) {
      throw new HttpError(409, `Ya tienes registrado un método de cobro de tipo ${tipo}.`);
    }

    if (existing && !existing.activo) {
      return prisma.technicianPaymentMethod.update({
        where: { id: existing.id },
        data: {
          ...fields,
          activo: true,
        },
      });
    }

    return prisma.technicianPaymentMethod.create({
      data: {
        tecnicoId,
        tipo,
        ...fields,
        activo: true,
      },
    });
  }

  async updatePaymentMethod(
    userId: string,
    metodoId: string,
    body: PaymentMethodInput
  ): Promise<TechnicianPaymentMethod> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);

    const existing = await prisma.technicianPaymentMethod.findFirst({
      where: { id: metodoId, tecnicoId, activo: true },
    });

    if (!existing) {
      throw new HttpError(404, "Método de cobro no encontrado.");
    }

    if (existing.tipo === "EFECTIVO") {
      throw new HttpError(400, "No se puede editar el método de cobro EFECTIVO.");
    }

    if (body.tipo !== undefined) {
      if (typeof body.tipo !== "string" || body.tipo.trim().toUpperCase() !== existing.tipo) {
        throw new HttpError(400, "No se puede cambiar el tipo de un método de cobro.");
      }
    }

    const updatedFields = {
      numeroCelular:
        body.numeroCelular !== undefined
          ? cleanOptionalString(body.numeroCelular, "numeroCelular")
          : existing.numeroCelular,
      titularNombre:
        body.titularNombre !== undefined
          ? cleanOptionalString(body.titularNombre, "titularNombre")
          : existing.titularNombre,
      banco:
        body.banco !== undefined ? cleanOptionalString(body.banco, "banco") : existing.banco,
      numeroCuenta:
        body.numeroCuenta !== undefined
          ? cleanOptionalString(body.numeroCuenta, "numeroCuenta")
          : existing.numeroCuenta,
      cci: body.cci !== undefined ? cleanOptionalString(body.cci, "cci") : existing.cci,
    };

    this.validateFieldsByType(existing.tipo, updatedFields);

    return prisma.technicianPaymentMethod.update({
      where: { id: existing.id },
      data: updatedFields,
    });
  }

  async deletePaymentMethod(userId: string, metodoId: string): Promise<{ message: string }> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);

    const existing = await prisma.technicianPaymentMethod.findFirst({
      where: { id: metodoId, tecnicoId, activo: true },
    });

    if (!existing) {
      throw new HttpError(404, "Método de cobro no encontrado.");
    }

    if (existing.tipo === "EFECTIVO") {
      throw new HttpError(400, "No se puede eliminar el método de cobro EFECTIVO.");
    }

    await prisma.technicianPaymentMethod.update({
      where: { id: existing.id },
      data: { activo: false },
    });

    return { message: "Método de cobro eliminado" };
  }
}

