-- CreateTable
CREATE TABLE "payment_methods" (
    "id" TEXT NOT NULL,
    "tecnicoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "numeroCelular" TEXT,
    "titularNombre" TEXT,
    "banco" TEXT,
    "numeroCuenta" TEXT,
    "cci" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_tecnicoId_tipo_key" ON "payment_methods"("tecnicoId", "tipo");

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_tecnicoId_fkey" FOREIGN KEY ("tecnicoId") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed: insertar un registro EFECTIVO para cada técnico existente
INSERT INTO "payment_methods" ("id", "tecnicoId", "tipo", "activo", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'EFECTIVO', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "technicians"
ON CONFLICT ("tecnicoId", "tipo") DO NOTHING;

