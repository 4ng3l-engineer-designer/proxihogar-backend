-- AlterTable
ALTER TABLE "payment_methods" ADD COLUMN "qrUrl" TEXT,
ADD COLUMN "qrSubidoAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "technicians" ADD COLUMN "consentimientoPagoAt" TIMESTAMP(3);

