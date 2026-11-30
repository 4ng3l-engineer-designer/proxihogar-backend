// src/services/firma.service.ts
import { RequestStatus } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { HttpError } from "../utils/errors";
import { MAX_FIRMA_SIZE_BYTES } from "../middlewares/upload.middleware";
import {
  createSignedStorageUrl,
  deleteFromStorage,
  uploadToStorage,
} from "../utils/storage";
import { emitFirmaReceived } from "../realtime/socket";

const FIRMAS_BUCKET = "firmas";

function detectFirmaImageFormat(buffer: Buffer): { mime: string } | null {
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

export class FirmaService {
  async registrarFirma(
    requestId: string,
    clientUserId: string,
    file: Express.Multer.File | undefined
  ): Promise<{ message: string; firmaUrl: string; expiraEn: Date }> {
    const request = await prisma.request.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        clientId: true,
        status: true,
        firmadoAt: true,
      },
    });

    if (!request || request.clientId !== clientUserId) {
      throw new HttpError(404, "Solicitud no encontrada.");
    }

    if (request.status !== RequestStatus.PENDING_PAYMENT) {
      throw new HttpError(
        409,
        "La solicitud debe estar en estado PENDING_PAYMENT para firmar conformidad."
      );
    }

    if (request.firmadoAt !== null) {
      throw new HttpError(409, "Esta solicitud ya cuenta con una firma de conformidad.");
    }

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new HttpError(400, "El archivo de firma en el campo 'firma' es obligatorio.");
    }

    if (file.size > MAX_FIRMA_SIZE_BYTES || file.buffer.length > MAX_FIRMA_SIZE_BYTES) {
      throw new HttpError(400, "La imagen de firma no puede superar los 2 MB.");
    }

    const detected = detectFirmaImageFormat(file.buffer);
    if (!detected) {
      throw new HttpError(
        400,
        "Formato de firma no permitido. Solo se aceptan imágenes PNG o JPEG."
      );
    }

    const storagePath = `firmas/${requestId}.png`;

    try {
      await uploadToStorage(storagePath, file.buffer, detected.mime, FIRMAS_BUCKET);
    } catch {
      throw new HttpError(
        502,
        "No se pudo subir la imagen de firma en este momento. Intenta de nuevo."
      );
    }

    let firmaUrl: string;
    let expiraEn: Date;
    try {
      const signed = await createSignedStorageUrl(storagePath, 3600, FIRMAS_BUCKET);
      firmaUrl = signed.url;
      expiraEn = signed.expiraEn;

      // Guardar solo el path en BD; la signed URL se genera al leer
      await prisma.request.update({
        where: { id: requestId },
        data: {
          firmaUrl: storagePath,
          firmadoAt: new Date(),
        },
      });
    } catch (error) {
      await deleteFromStorage([storagePath], FIRMAS_BUCKET);
      throw error;
    }

    emitFirmaReceived(requestId, { requestId, firmaUrl });

    return {
      message: "Firma registrada exitosamente",
      firmaUrl,
      expiraEn,
    };
  }
}

