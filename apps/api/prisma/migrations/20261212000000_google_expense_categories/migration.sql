ALTER TABLE "User" ADD COLUMN "googleSubject" TEXT;
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");
ALTER TYPE "ExpenseCategory" ADD VALUE 'jerrycan';
ALTER TYPE "ExpenseCategory" ADD VALUE 'car_wash';
CREATE TABLE "CustomExpenseCategory" (
  "id" TEXT PRIMARY KEY,
  "ownerUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL
);
CREATE UNIQUE INDEX "CustomExpenseCategory_ownerUserId_normalizedName_key" ON "CustomExpenseCategory"("ownerUserId", "normalizedName");
ALTER TABLE "CustomExpenseCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VehicleExpense" ADD COLUMN "customCategoryId" TEXT;
ALTER TABLE "VehicleExpense" ADD CONSTRAINT "VehicleExpense_customCategoryId_fkey"
  FOREIGN KEY ("customCategoryId") REFERENCES "CustomExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
