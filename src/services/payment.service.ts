// src/services/payment.service.ts
import { RequestStatus, Role } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { HttpError } from "../utils/errors";
import { calcularNivel } from "./nivel.service";
import {
  emitPaymentConfirmed,
  emitPaymentRejected,
  emitPaymentReported,
} from "../realtime/socket";

export interface PublicPaymentMethodItem {
  tipo: string;
  numeroCelular: string | null;
  titularNombre: string | null;
  banco: string | null;
  numeroCuenta: string | null;
  cci: string | null;
}

const OPERATION_NUMBER_REQUIRED_TYPES = new Set(["YAPE", "PLIN", "TRANSFERENCIA"]);

export class PaymentService {
  async getRequestPaymentMethods(
    requestId: string,
    clientUserId: string
  ): Promise<{ metodos: PublicPaymentMethodItem[] }> {
    const request = await prisma.request.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        clientId: true,
        technicianId: true,
      },
    });

    if (!request || request.clientId !== clientUserId) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    if (!request.technicianId) {
      throw new HttpError(404, "La solicitud no tiene técnico asignado.");
    }

    // Garantizar que EFECTIVO exista para el técnico
    await prisma.technicianPaymentMethod.upsert({
      where: {
        tecnicoId_tipo: {
          tecnicoId: request.technicianId,
          tipo: "EFECTIVO",
        },
      },
      update: {},
      create: {
        tecnicoId: request.technicianId,
        tipo: "EFECTIVO",
        activo: true,
      },
    });

    const rows = await prisma.technicianPaymentMethod.findMany({
      where: {
        tecnicoId: request.technicianId,
        activo: true,
      },
      orderBy: { createdAt: "asc" },
      select: {
        tipo: true,
        numeroCelular: true,
        titularNombre: true,
        banco: true,
        numeroCuenta: true,
        cci: true,
      },
    });

    return { metodos: rows };
  }

  async reportPayment(
    requestId: string,
    clientUserId: string,
    body: { metodoPago?: unknown; numeroOperacion?: unknown }
  ): Promise<{ message: string }> {
    const request = await prisma.request.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        clientId: true,
        technicianId: true,
        status: true,
        firmadoAt: true,
      },
    });

    if (!request || request.clientId !== clientUserId) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    if (!request.firmadoAt) {
      throw new HttpError(400, "Debe firmar conformidad antes de reportar el pago");
    }

    if (request.status !== RequestStatus.PENDING_PAYMENT) {
      throw new HttpError(
        409,
        "La solicitud debe estar en estado PENDING_PAYMENT para reportar un pago."
      );
    }

    if (typeof body.metodoPago !== "string" || body.metodoPago.trim() === "") {
      throw new HttpError(400, "El campo 'metodoPago' es obligatorio.");
    }

    const metodoPago = body.metodoPago.trim().toUpperCase();

    const activeMethod = await prisma.technicianPaymentMethod.findFirst({
      where: {
        tecnicoId: request.technicianId,
        tipo: metodoPago,
        activo: true,
      },
      select: { id: true },
    });

    if (!activeMethod) {
      throw new HttpError(
        400,
        "El método de pago seleccionado no está disponible para este técnico."
      );
    }

    let numeroOperacion: string | null = null;
    if (body.numeroOperacion !== undefined && body.numeroOperacion !== null) {
      if (typeof body.numeroOperacion !== "string") {
        throw new HttpError(400, "El campo 'numeroOperacion' debe ser texto.");
      }
      const trimmed = body.numeroOperacion.trim();
      numeroOperacion = trimmed.length > 0 ? trimmed : null;
    }

    if (OPERATION_NUMBER_REQUIRED_TYPES.has(metodoPago) && !numeroOperacion) {
      throw new HttpError(
        400,
        `El campo 'numeroOperacion' es obligatorio para pagos con ${metodoPago}.`
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.request.update({
        where: { id: requestId },
        data: {
          metodoPago,
          numeroOperacion,
          pagoReportadoAt: new Date(),
          status: RequestStatus.PAYMENT_REPORTED,
        },
      });

      await tx.requestStatusLog.create({
        data: {
          requestId,
          status: RequestStatus.PAYMENT_REPORTED,
          changedBy: clientUserId,
          changedByRole: Role.CLIENT,
        },
      });
    });

    emitPaymentReported(requestId, {
      requestId,
      metodoPago,
      numeroOperacion,
    });

    return { message: "Pago reportado exitosamente" };
  }

  async confirmPayment(
    requestId: string,
    workerUserId: string
  ): Promise<{ message: string }> {
    const tech = await prisma.technician.findUnique({
      where: { userId: workerUserId },
      select: { id: true },
    });

    if (!tech) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    const request = await prisma.request.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        technicianId: true,
        status: true,
      },
    });

    if (!request || request.technicianId !== tech.id) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    if (request.status !== RequestStatus.PAYMENT_REPORTED) {
      throw new HttpError(
        409,
        "La solicitud debe estar en estado PAYMENT_REPORTED para confirmar el pago."
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.request.update({
        where: { id: requestId },
        data: {
          status: RequestStatus.COMPLETED,
        },
      });

      await tx.requestStatusLog.create({
        data: {
          requestId,
          status: RequestStatus.COMPLETED,
          changedBy: workerUserId,
          changedByRole: Role.WORKER,
        },
      });

      await tx.technician.update({
        where: { id: tech.id },
        data: { cantidadTrabajos: { increment: 1 } },
      });
    });

    await calcularNivel(tech.id);

    emitPaymentConfirmed(requestId, { requestId });

    return { message: "Pago confirmado" };
  }

  async rejectPayment(
    requestId: string,
    workerUserId: string,
    body: { motivo?: unknown }
  ): Promise<{ message: string }> {
    if (typeof body.motivo !== "string" || body.motivo.trim() === "") {
      throw new HttpError(400, "El campo 'motivo' es obligatorio.");
    }

    const motivo = body.motivo.trim();

    const tech = await prisma.technician.findUnique({
      where: { userId: workerUserId },
      select: { id: true },
    });

    if (!tech) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    const request = await prisma.request.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        technicianId: true,
        status: true,
      },
    });

    if (!request || request.technicianId !== tech.id) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    if (request.status !== RequestStatus.PAYMENT_REPORTED) {
      throw new HttpError(
        409,
        "La solicitud debe estar en estado PAYMENT_REPORTED para rechazar el pago."
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.request.update({
        where: { id: requestId },
        data: {
          pagoRechazadoMotivo: motivo,
          numeroOperacion: null,
          pagoReportadoAt: null,
          status: RequestStatus.PENDING_PAYMENT,
        },
      });

      await tx.requestStatusLog.create({
        data: {
          requestId,
          status: RequestStatus.PAYMENT_REJECTED,
          changedBy: workerUserId,
          changedByRole: Role.WORKER,
          motivo,
        },
      });
    });

    emitPaymentRejected(requestId, { requestId, motivo });

    return { message: "Pago rechazado" };
  }
}

