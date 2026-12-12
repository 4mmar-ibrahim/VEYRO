ALTER TABLE "ConsumerBooking"
  ADD COLUMN "vehicleLabelSnapshot" TEXT,
  ADD COLUMN "plateNumberSnapshot" TEXT;

UPDATE "ConsumerBooking" AS booking
SET "vehicleLabelSnapshot" = concat_ws(' ', vehicle."make", vehicle."model", vehicle."year"),
    "plateNumberSnapshot" = vehicle."plateNumber"
FROM "Vehicle" AS vehicle
WHERE booking."vehicleId" = vehicle."id";

ALTER TABLE "ConsumerBooking"
  DROP CONSTRAINT "ConsumerBooking_vehicleId_fkey",
  ALTER COLUMN "vehicleId" DROP NOT NULL,
  ADD CONSTRAINT "ConsumerBooking_vehicleId_fkey"
    FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "ServiceCategory" ("id", "slug", "nameEn", "nameAr", "descriptionEn", "descriptionAr", "updatedAt")
VALUES
  ('cat_diagnostics', 'obd-diagnostics', 'Engine & OBD-II Diagnostics', 'تشخيص الأعطال وOBD-II', 'Engine and fault code diagnosis.', 'فحص المحرك وتشخيص أكواد الأعطال.', CURRENT_TIMESTAMP),
  ('cat_periodic', 'periodic-maintenance', 'Periodic Maintenance', 'الصيانة الدورية', 'Oil, filters and scheduled inspections.', 'تغيير الزيوت والفلاتر والفحص الدوري.', CURRENT_TIMESTAMP),
  ('cat_electrical', 'electrical-battery', 'Electrical & Battery', 'الكهرباء والبطارية', 'Electrical, alternator and battery checks.', 'فحص الكهرباء والدينامو والبطارية.', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
