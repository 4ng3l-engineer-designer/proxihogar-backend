// src/services/payment.service.ts
import { PaymentMethod, RequestStatus, Role, WorkOrderStatus } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { HttpError } from "../utils/errors";
import { calcularNivel } from "./nivel.service";
import { getChatAccess } from "../utils/chatAccess";
import { createSignedStorageUrl } from "../utils/storage";
import {
  emitPaymentConfirmed,
  emitPaymentRejected,
  emitPaymentReported,
  emitRequestStatus,
} from "../realtime/socket";

export interface PublicPaymentMethodItem {
  tipo: string;
  numeroCelular: string | null;
  titularNombre: string | null;
  banco: string | null;
  numeroCuenta: string | null;
  cci: string | null;
  qrUrl?: string | null;
  expiraEn?: Date | null;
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
        status: true,
        technician: {
          select: {
            consentimientoPagoAt: true,
          },
        },
      },
    });

    if (!request || request.clientId !== clientUserId) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    if (!request.technicianId) {
      throw new HttpError(404, "La solicitud no tiene técnico asignado.");
    }

    if (
      request.status !== RequestStatus.PENDING_PAYMENT &&
      request.status !== RequestStatus.PAYMENT_REPORTED
    ) {
      throw new HttpError(
        409,
        "Los métodos de pago solo están disponibles durante el proceso de pago"
      );
    }

    if (!request.technician?.consentimientoPagoAt) {
      throw new HttpError(
        403,
        "El técnico aún no ha autorizado compartir sus datos de cobro"
      );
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
        qrUrl: true,
      },
    });

    const metodos: PublicPaymentMethodItem[] = await Promise.all(
      rows.map(async (row) => {
        let qrUrl: string | null = null;
        let expiraEn: Date | null = null;

        if ((row.tipo === "YAPE" || row.tipo === "PLIN") && row.qrUrl) {
          if (!row.qrUrl.startsWith("http")) {
            const signed = await createSignedStorageUrl(row.qrUrl, 3600, "qr-pagos");
            qrUrl = signed.url;
            expiraEn = signed.expiraEn;
          } else {
            qrUrl = row.qrUrl;
          }
        }

        return {
          tipo: row.tipo,
          numeroCelular: row.numeroCelular,
          titularNombre: row.titularNombre,
          banco: row.banco,
          numeroCuenta: row.numeroCuenta,
          cci: row.cci,
          qrUrl,
          expiraEn,
        };
      })
    );

    return { metodos };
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
      if (trimmed.length > 30) {
        throw new HttpError(400, "El número de operación no puede superar los 30 caracteres.");
      }
      numeroOperacion = trimmed.length > 0 ? trimmed : null;
    }

    if (OPERATION_NUMBER_REQUIRED_TYPES.has(metodoPago) && !numeroOperacion) {
      throw new HttpError(
        400,
        `El campo 'numeroOperacion' es obligatorio para pagos con ${metodoPago}.`
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedReq = await tx.request.update({
        where: { id: requestId },
        data: {
          metodoPago,
          numeroOperacion,
          pagoReportadoAt: new Date(),
          status: RequestStatus.PAYMENT_REPORTED,
        },
        select: {
          id: true,
          status: true,
          updatedAt: true,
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

      return updatedReq;
    });

    emitPaymentReported(requestId, {
      requestId,
      metodoPago,
      numeroOperacion,
    });
    emitRequestStatus(requestId, {
      requestId: updated.id,
      status: updated.status,
      updatedAt: updated.updatedAt,
      chat: getChatAccess(updated.status),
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
        metodoPago: true,
        numeroOperacion: true,
        workOrder: {
          select: { id: true },
        },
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

    const paidAt = new Date();
    const validPaymentMethod =
      request.metodoPago &&
      Object.values(PaymentMethod).includes(request.metodoPago as PaymentMethod)
        ? (request.metodoPago as PaymentMethod)
        : null;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedReq = await tx.request.update({
        where: { id: requestId },
        data: {
          status: RequestStatus.COMPLETED,
        },
        select: {
          id: true,
          status: true,
          updatedAt: true,
        },
      });

      if (request.workOrder) {
        await tx.workOrder.update({
          where: { id: request.workOrder.id },
          data: {
            status: WorkOrderStatus.PAID,
            paymentMethod: validPaymentMethod,
            paymentReference: request.numeroOperacion ?? null,
            paidAt,
          },
        });
      }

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

      return updatedReq;
    });

    await calcularNivel(tech.id);

    emitPaymentConfirmed(requestId, { requestId });
    emitRequestStatus(requestId, {
      requestId: updated.id,
      status: updated.status,
      updatedAt: updated.updatedAt,
      chat: getChatAccess(updated.status),
    });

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
    if (motivo.length > 200) {
      throw new HttpError(400, "El motivo de rechazo no puede superar los 200 caracteres.");
    }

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

    const updated = await prisma.$transaction(async (tx) => {
      const updatedReq = await tx.request.update({
        where: { id: requestId },
        data: {
          pagoRechazadoMotivo: motivo,
          numeroOperacion: null,
          pagoReportadoAt: null,
          status: RequestStatus.PENDING_PAYMENT,
        },
        select: {
          id: true,
          status: true,
          updatedAt: true,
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

      return updatedReq;
    });

    emitPaymentRejected(requestId, { requestId, motivo });
    emitRequestStatus(requestId, {
      requestId: updated.id,
      status: updated.status,
      updatedAt: updated.updatedAt,
      chat: getChatAccess(updated.status),
    });

    return { message: "Pago rechazado" };
  }
}

