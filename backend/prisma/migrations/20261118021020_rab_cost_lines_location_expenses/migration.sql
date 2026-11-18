-- CreateEnum
CREATE TYPE "CostCategory" AS ENUM ('SEWA_SARPRAS', 'TENAGA_TEKNIS', 'TRANSPORTASI', 'AKOMODASI', 'KONSUMSI', 'KOMUNIKASI', 'PERLENGKAPAN', 'OVERHEAD', 'LAINNYA');

-- CreateTable
CREATE TABLE "PersonnelRate" (
    "id" TEXT NOT NULL,
    "role" "PersonnelRole" NOT NULL,
    "dailyRate" DECIMAL(14,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonnelRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectCostLine" (
    "id" TEXT NOT NULL,
    "projectLocationId" TEXT NOT NULL,
    "category" "CostCategory" NOT NULL,
    "personnelRole" "PersonnelRole",
    "description" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unit" TEXT NOT NULL,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "priceUnit" "PriceUnit" NOT NULL DEFAULT 'PER_EVENT',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectCostLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationExpense" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "category" "CostCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "expenseDate" DATE NOT NULL,
    "vendorId" TEXT,
    "receiptUrl" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocationExpense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PersonnelRate_role_key" ON "PersonnelRate"("role");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectCostLine_projectLocationId_personnelRole_key" ON "ProjectCostLine"("projectLocationId", "personnelRole");

-- CreateIndex
CREATE INDEX "LocationExpense_locationId_expenseDate_idx" ON "LocationExpense"("locationId", "expenseDate");

-- CreateIndex
CREATE INDEX "LocationExpense_category_idx" ON "LocationExpense"("category");

-- AddForeignKey
ALTER TABLE "ProjectCostLine" ADD CONSTRAINT "ProjectCostLine_projectLocationId_fkey" FOREIGN KEY ("projectLocationId") REFERENCES "ProjectLocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationExpense" ADD CONSTRAINT "LocationExpense_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationExpense" ADD CONSTRAINT "LocationExpense_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationExpense" ADD CONSTRAINT "LocationExpense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
