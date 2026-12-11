-- CreateEnum
CREATE TYPE "ScanVerificationStatus" AS ENUM ('simulated', 'user_reported', 'device_unverified');

-- AlterTable
ALTER TABLE "Vehicle"
ADD COLUMN "vinKeyVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "DiagnosticScan"
ADD COLUMN "scannedAtIso" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "verificationStatus" "ScanVerificationStatus" NOT NULL DEFAULT 'simulated',
ADD COLUMN "readingsJson" JSONB;

-- CreateIndex
CREATE INDEX "DiagnosticScan_ownerUserId_createdAt_idx" ON "DiagnosticScan"("ownerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "MaintenanceRecord_vehicleId_serviceDateIso_idx" ON "MaintenanceRecord"("vehicleId", "serviceDateIso");
