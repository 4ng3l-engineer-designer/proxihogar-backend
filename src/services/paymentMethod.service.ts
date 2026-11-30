// src/services/paymentMethod.service.ts
import { TechnicianPaymentMethod } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { HttpError } from "../utils/errors";
import { MAX_QR_SIZE_BYTES } from "../middlewares/upload.middleware";
import {
  createSignedStorageUrl,
  deleteFromStorage,
  uploadToStorage,
} from "../utils/storage";

const CREATABLE_TYPES = new Set(["YAPE", "PLIN", "TRANSFERENCIA"]);
const QR_BUCKET = "qr-pagos";

function detectQrImageFormat(buffer: Buffer): { mime: string } | null {
  if (!buffer || buffer.length < 4) {
    return null;
  }
  // PNG: 89 50 4E 47
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg" };
  }
  return null;
}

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
      if (!/^9\d{8}$/.test(fields.numeroCelular)) {
        throw new HttpError(400, "El número de celular debe tener 9 dígitos y empezar con 9");
      }
      if (!fields.titularNombre) {
        throw new HttpError(400, `El campo 'titularNombre' es obligatorio para ${tipo}.`);
      }
      if (fields.titularNombre.length < 2 || fields.titularNombre.length > 80) {
        throw new HttpError(400, "El nombre del titular debe tener entre 2 y 80 caracteres");
      }
    } else if (tipo === "TRANSFERENCIA") {
      if (!fields.banco) {
        throw new HttpError(400, "El campo 'banco' es obligatorio para TRANSFERENCIA.");
      }
      if (fields.banco.length < 2 || fields.banco.length > 50) {
        throw new HttpError(400, "El nombre del banco debe tener entre 2 y 50 caracteres");
      }
      if (!fields.titularNombre) {
        throw new HttpError(400, "El campo 'titularNombre' es obligatorio para TRANSFERENCIA.");
      }
      if (fields.titularNombre.length < 2 || fields.titularNombre.length > 80) {
        throw new HttpError(400, "El nombre del titular debe tener entre 2 y 80 caracteres");
      }
      if (!fields.numeroCuenta && !fields.cci) {
        throw new HttpError(400, "Debe proporcionar número de cuenta o CCI");
      }
      if (fields.numeroCuenta && !/^\d{10,20}$/.test(fields.numeroCuenta)) {
        throw new HttpError(
          400,
          "El número de cuenta debe contener solo dígitos (entre 10 y 20 dígitos)"
        );
      }
      if (fields.cci && !/^\d{20}$/.test(fields.cci)) {
        throw new HttpError(400, "El CCI debe tener exactamente 20 dígitos");
      }
    }
  }

  async getMyPaymentMethods(userId: string): Promise<{
    consentimientoPagoAt: Date | null;
    metodos: Array<TechnicianPaymentMethod & { expiraEn: Date | null }>;
  }> {
    const tech = await prisma.technician.findUnique({
      where: { userId },
      select: { id: true, consentimientoPagoAt: true },
    });
    if (!tech) {
      throw new HttpError(404, "Perfil de técnico no encontrado.");
    }

    await this.ensureEfectivoExists(tech.id);

    const rows = await prisma.technicianPaymentMethod.findMany({
      where: { tecnicoId: tech.id, activo: true },
      orderBy: { createdAt: "asc" },
    });

    const metodos = await Promise.all(
      rows.map(async (m) => {
        if (m.qrUrl && !m.qrUrl.startsWith("http")) {
          const signed = await createSignedStorageUrl(m.qrUrl, 3600, QR_BUCKET);
          return {
            ...m,
            qrUrl: signed.url,
            expiraEn: signed.expiraEn,
          };
        }
        return {
          ...m,
          expiraEn: null,
        };
      })
    );

    return {
      consentimientoPagoAt: tech.consentimientoPagoAt ?? null,
      metodos,
    };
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

    if (existing.qrUrl && !existing.qrUrl.startsWith("http")) {
      await deleteFromStorage([existing.qrUrl], QR_BUCKET);
    }

    await prisma.technicianPaymentMethod.update({
      where: { id: existing.id },
      data: {
        activo: false,
        qrUrl: null,
        qrSubidoAt: null,
      },
    });

    return { message: "Método de cobro eliminado" };
  }

  async deleteQr(userId: string, metodoId: string): Promise<{ message: string }> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);

    const existing = await prisma.technicianPaymentMethod.findFirst({
      where: { id: metodoId, tecnicoId, activo: true },
    });

    if (!existing) {
      throw new HttpError(404, "Método de cobro no encontrado.");
    }

    if (existing.qrUrl && !existing.qrUrl.startsWith("http")) {
      await deleteFromStorage([existing.qrUrl], QR_BUCKET);
    }

    await prisma.technicianPaymentMethod.update({
      where: { id: existing.id },
      data: {
        qrUrl: null,
        qrSubidoAt: null,
      },
    });

    return { message: "QR eliminado" };
  }

  async uploadQr(
    userId: string,
    metodoId: string,
    file: Express.Multer.File | undefined
  ): Promise<{ message: string; qrUrl: string; expiraEn: Date }> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);

    const existing = await prisma.technicianPaymentMethod.findFirst({
      where: { id: metodoId, tecnicoId, activo: true },
    });

    if (!existing) {
      throw new HttpError(404, "Método de cobro no encontrado.");
    }

    if (existing.tipo !== "YAPE" && existing.tipo !== "PLIN") {
      throw new HttpError(400, "Solo los métodos YAPE o PLIN permiten subir un código QR.");
    }

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new HttpError(400, "El archivo del código QR en el campo 'qr' es obligatorio.");
    }

    if (file.size > MAX_QR_SIZE_BYTES || file.buffer.length > MAX_QR_SIZE_BYTES) {
      throw new HttpError(400, "La imagen del QR no puede superar los 2 MB.");
    }

    const detected = detectQrImageFormat(file.buffer);
    if (!detected) {
      throw new HttpError(
        400,
        "Formato de imagen QR no permitido. Solo se aceptan imágenes PNG o JPEG."
      );
    }

    const storagePath = `qr-pagos/${existing.id}.png`;

    if (existing.qrSubidoAt) {
      await deleteFromStorage([storagePath], QR_BUCKET);
    }

    try {
      await uploadToStorage(storagePath, file.buffer, detected.mime, QR_BUCKET);
    } catch {
      throw new HttpError(
        502,
        "No se pudo subir la imagen del QR en este momento. Intenta de nuevo."
      );
    }

    let qrUrl: string;
    let expiraEn: Date;
    try {
      const signed = await createSignedStorageUrl(storagePath, 3600, QR_BUCKET);
      qrUrl = signed.url;
      expiraEn = signed.expiraEn;

      // Guardar solo el path en BD; la signed URL se genera al leer
      await prisma.technicianPaymentMethod.update({
        where: { id: existing.id },
        data: {
          qrUrl: storagePath,
          qrSubidoAt: new Date(),
        },
      });
    } catch (error) {
      await deleteFromStorage([storagePath], QR_BUCKET);
      throw error;
    }

    return {
      message: "QR subido exitosamente",
      qrUrl,
      expiraEn,
    };
  }

  async registerPaymentConsent(
    userId: string
  ): Promise<{ message: string; consentimientoAt: Date }> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);
    const consentimientoAt = new Date();

    await prisma.technician.update({
      where: { id: tecnicoId },
      data: { consentimientoPagoAt: consentimientoAt },
    });

    return {
      message: "Consentimiento registrado",
      consentimientoAt,
    };
  }

  async revokePaymentConsent(userId: string): Promise<{ message: string }> {
    const tecnicoId = await this.getTechnicianIdByUserId(userId);

    await prisma.technician.update({
      where: { id: tecnicoId },
      data: { consentimientoPagoAt: null },
    });

    return { message: "Consentimiento revocado" };
  }
}

