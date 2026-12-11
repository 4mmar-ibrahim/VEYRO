CREATE TYPE "ExpenseCategory" AS ENUM ('fuel', 'oil', 'maintenance', 'parts', 'parking', 'insurance', 'other');

CREATE TABLE "VehicleExpense" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "vehicleLabel" TEXT NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "amountPiastres" INTEGER NOT NULL,
    "spentOn" DATE NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleExpense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VehicleExpense_amount_positive" CHECK ("amountPiastres" > 0),
    CONSTRAINT "VehicleExpense_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VehicleExpense_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "VehicleExpense_ownerUserId_spentOn_idx" ON "VehicleExpense"("ownerUserId", "spentOn");
CREATE INDEX "VehicleExpense_vehicleId_idx" ON "VehicleExpense"("vehicleId");
