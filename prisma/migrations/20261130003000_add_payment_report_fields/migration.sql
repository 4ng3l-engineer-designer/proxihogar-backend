-- AlterEnum
ALTER TYPE "RequestStatus" ADD VALUE 'PENDING_PAYMENT';
ALTER TYPE "RequestStatus" ADD VALUE 'PAYMENT_REPORTED';
ALTER TYPE "RequestStatus" ADD VALUE 'PAYMENT_REJECTED';

-- AlterTable
ALTER TABLE "requests" ADD COLUMN "metodoPago" TEXT,
ADD COLUMN "numeroOperacion" TEXT,
ADD COLUMN "pagoReportadoAt" TIMESTAMP(3),
ADD COLUMN "pagoRechazadoMotivo" TEXT;

