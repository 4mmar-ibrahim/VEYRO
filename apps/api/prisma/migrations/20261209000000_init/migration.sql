-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('driver', 'provider', 'admin', 'owner');

-- CreateEnum
CREATE TYPE "StatusTone" AS ENUM ('healthy', 'warning', 'critical', 'info', 'neutral');

-- CreateEnum
CREATE TYPE "ScanSourceType" AS ENUM ('simulator', 'manual', 'upload_json', 'upload_csv', 'ble_live', 'ble_simulated');

-- CreateEnum
CREATE TYPE "DiagnosticSeverity" AS ENUM ('info', 'warning', 'critical');

-- CreateEnum
CREATE TYPE "DiagnosticKnowledgeReviewStatus" AS ENUM ('draft', 'reviewed', 'needs_update');

-- CreateEnum
CREATE TYPE "DistanceUnit" AS ENUM ('km', 'mi');

-- CreateEnum
CREATE TYPE "ObdProtocolPreference" AS ENUM ('auto_ble', 'elm327_wifi', 'manual');

-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('draft', 'submitted', 'under_review', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "WorkshopMapRegion" AS ENUM ('cairo_east', 'cairo_south', 'giza', 'alexandria');

-- CreateEnum
CREATE TYPE "ServiceLifecycleStatus" AS ENUM ('draft', 'pending_review', 'changes_requested', 'published', 'suspended', 'unpublished');

-- CreateEnum
CREATE TYPE "ServiceModerationStatus" AS ENUM ('draft', 'pending_review', 'changes_requested', 'approved', 'suspended', 'unpublished');

-- CreateEnum
CREATE TYPE "ReminderTriggerType" AS ENUM ('mileage', 'date');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('active', 'completed');

-- CreateEnum
CREATE TYPE "ConsumerBookingStatus" AS ENUM ('confirmed', 'on_the_way', 'in_progress', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "BookingLocationType" AS ENUM ('my_location', 'workshop');

-- CreateEnum
CREATE TYPE "BookingPaymentMethod" AS ENUM ('cash', 'card');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'driver',
    "displayNameEn" TEXT NOT NULL,
    "displayNameAr" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT,
    "avatarInitials" TEXT NOT NULL,
    "governorateEn" TEXT NOT NULL,
    "governorateAr" TEXT NOT NULL,
    "summaryHintEn" TEXT,
    "summaryHintAr" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "suspendedAt" TIMESTAMP(3),
    "suspendedReasonEn" TEXT,
    "suspendedReasonAr" TEXT,
    "activeVehicleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverPreference" (
    "userId" TEXT NOT NULL,
    "preferredLocale" TEXT NOT NULL DEFAULT 'en',
    "distanceUnit" "DistanceUnit" NOT NULL DEFAULT 'km',
    "scanRemindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "maintenanceAlertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "preferredObdProtocol" "ObdProtocolPreference" NOT NULL DEFAULT 'auto_ble',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "nickname" TEXT,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "makeModel" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "trim" TEXT,
    "plateNumber" TEXT,
    "vinMasked" TEXT,
    "vinEncrypted" TEXT,
    "mileageKm" INTEGER NOT NULL,
    "fuelTypeEn" TEXT NOT NULL,
    "fuelTypeAr" TEXT NOT NULL,
    "obdPaired" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticScan" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "scannedAtEn" TEXT NOT NULL,
    "scannedAtAr" TEXT NOT NULL,
    "status" "StatusTone" NOT NULL,
    "statusLabelEn" TEXT NOT NULL,
    "statusLabelAr" TEXT NOT NULL,
    "dtcCount" INTEGER NOT NULL DEFAULT 0,
    "sourceType" "ScanSourceType" NOT NULL,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "adapterName" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "scenarioId" TEXT,
    "rpm" INTEGER,
    "batteryVoltage" TEXT NOT NULL,
    "coolantTempC" INTEGER NOT NULL,
    "recommendationEn" TEXT NOT NULL,
    "recommendationAr" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiagnosticScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticScanCode" (
    "id" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "systemEn" TEXT NOT NULL,
    "systemAr" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "severity" "DiagnosticSeverity" NOT NULL,
    "sampleExplanationEn" TEXT,
    "sampleExplanationAr" TEXT,

    CONSTRAINT "DiagnosticScanCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceRecord" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "serviceDateIso" TEXT NOT NULL,
    "mileageKm" INTEGER NOT NULL,
    "costEgp" INTEGER,
    "workshopName" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceReminder" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "triggerType" "ReminderTriggerType" NOT NULL,
    "targetMileageKm" INTEGER,
    "dueDateIso" TEXT,
    "status" "ReminderStatus" NOT NULL DEFAULT 'active',
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderProfile" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "workshopNameEn" TEXT NOT NULL,
    "workshopNameAr" TEXT NOT NULL,
    "governorateEn" TEXT NOT NULL,
    "governorateAr" TEXT NOT NULL,
    "addressSummaryEn" TEXT NOT NULL,
    "addressSummaryAr" TEXT NOT NULL,
    "baysCount" INTEGER NOT NULL DEFAULT 1,
    "contactExt" TEXT NOT NULL,
    "contactPhone" TEXT,
    "whatsappNumber" TEXT,
    "mapRegion" "WorkshopMapRegion",
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "primaryCategoryId" TEXT,
    "bioEn" TEXT,
    "bioAr" TEXT,
    "onboardingStatus" "OnboardingStatus" NOT NULL DEFAULT 'draft',
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "suspendedAt" TIMESTAMP(3),
    "suspendedByUserId" TEXT,
    "suspendedReasonEn" TEXT,
    "suspendedReasonAr" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderApplication" (
    "id" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "commercialRegRef" TEXT NOT NULL,
    "diagnosticCapabilitiesEn" TEXT NOT NULL,
    "diagnosticCapabilitiesAr" TEXT NOT NULL,
    "primaryCategoryId" TEXT,
    "applicantName" TEXT,
    "status" "OnboardingStatus" NOT NULL DEFAULT 'draft',
    "reviewerNoteEn" TEXT,
    "reviewerNoteAr" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderService" (
    "id" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "priceEgp" INTEGER NOT NULL,
    "estimatedMinutes" INTEGER NOT NULL,
    "status" "ServiceLifecycleStatus" NOT NULL DEFAULT 'draft',
    "currentRevisionId" TEXT NOT NULL,
    "approvedRevisionId" TEXT,
    "governorateEn" TEXT,
    "governorateAr" TEXT,
    "addressSummaryEn" TEXT,
    "addressSummaryAr" TEXT,
    "contactPhone" TEXT,
    "whatsappNumber" TEXT,
    "imageUrl" TEXT,
    "pricingNoteEn" TEXT,
    "pricingNoteAr" TEXT,
    "moderationNoteEn" TEXT,
    "moderationNoteAr" TEXT,
    "lastSubmittedAt" TIMESTAMP(3),
    "lastReviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceRevision" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "titleSnapshotEn" TEXT NOT NULL,
    "titleSnapshotAr" TEXT NOT NULL,
    "priceEgpSnapshot" INTEGER NOT NULL,
    "descriptionSnapshotEn" TEXT,
    "descriptionSnapshotAr" TEXT,
    "categoryIdSnapshot" TEXT,
    "estimatedMinutesSnapshot" INTEGER,
    "governorateSnapshotEn" TEXT,
    "governorateSnapshotAr" TEXT,
    "addressSnapshotEn" TEXT,
    "addressSnapshotAr" TEXT,
    "contactPhoneSnapshot" TEXT,
    "whatsappNumberSnapshot" TEXT,
    "imageUrlSnapshot" TEXT,
    "pricingNoteSnapshotEn" TEXT,
    "pricingNoteSnapshotAr" TEXT,
    "moderationStatus" "ServiceModerationStatus",
    "reviewerNoteEn" TEXT,
    "reviewerNoteAr" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "clientRequestId" TEXT,
    "changeNoteEn" TEXT NOT NULL,
    "changeNoteAr" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT NOT NULL,

    CONSTRAINT "ServiceRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceModeration" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "status" "ServiceModerationStatus" NOT NULL,
    "snapshotVersion" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedByUserId" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "reviewerNoteEn" TEXT,
    "reviewerNoteAr" TEXT,
    "clientRequestId" TEXT,

    CONSTRAINT "ServiceModeration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsumerBooking" (
    "id" TEXT NOT NULL,
    "bookingNumber" TEXT NOT NULL,
    "driverUserId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "serviceId" TEXT,
    "providerProfileId" TEXT,
    "serviceTitleEn" TEXT NOT NULL,
    "serviceTitleAr" TEXT NOT NULL,
    "mechanicNameEn" TEXT NOT NULL,
    "mechanicNameAr" TEXT NOT NULL,
    "scheduledDateIso" TEXT NOT NULL,
    "scheduledTimeSlot" TEXT NOT NULL,
    "locationType" "BookingLocationType" NOT NULL DEFAULT 'my_location',
    "addressText" TEXT NOT NULL,
    "locationNotes" TEXT,
    "paymentMethod" "BookingPaymentMethod" NOT NULL DEFAULT 'cash',
    "cardLast4" TEXT,
    "basePriceEgp" INTEGER NOT NULL,
    "serviceFeeEgp" INTEGER NOT NULL DEFAULT 50,
    "totalEgp" INTEGER NOT NULL,
    "status" "ConsumerBookingStatus" NOT NULL DEFAULT 'confirmed',
    "etaMinutes" INTEGER,
    "cancelReason" TEXT,
    "ratingStars" INTEGER,
    "ratingComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsumerBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticKnowledgeEntry" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "systemEn" TEXT NOT NULL,
    "systemAr" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "defaultSeverity" "DiagnosticSeverity" NOT NULL,
    "sampleExplanationEn" TEXT NOT NULL,
    "sampleExplanationAr" TEXT NOT NULL,
    "reviewStatus" "DiagnosticKnowledgeReviewStatus" NOT NULL DEFAULT 'reviewed',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "reviewerNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "DiagnosticKnowledgeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL,
    "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
    "requireCommercialRegForPublish" BOOLEAN NOT NULL DEFAULT true,
    "allowAiDiagnosticHandoff" BOOLEAN NOT NULL DEFAULT true,
    "maxVehiclesPerDriver" INTEGER NOT NULL DEFAULT 5,
    "directoryPageSize" INTEGER NOT NULL DEFAULT 8,
    "directoryShowContactButtons" BOOLEAN NOT NULL DEFAULT true,
    "updatedByUserId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorRole" "UserRole" NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "summaryEn" TEXT NOT NULL,
    "summaryAr" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_tokenHash_key" ON "UserSession"("tokenHash");

-- CreateIndex
CREATE INDEX "UserSession_userId_idx" ON "UserSession"("userId");

-- CreateIndex
CREATE INDEX "Vehicle_ownerUserId_idx" ON "Vehicle"("ownerUserId");

-- CreateIndex
CREATE INDEX "DiagnosticScan_vehicleId_createdAt_idx" ON "DiagnosticScan"("vehicleId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiagnosticScan_ownerUserId_clientRequestId_key" ON "DiagnosticScan"("ownerUserId", "clientRequestId");

-- CreateIndex
CREATE INDEX "DiagnosticScanCode_scanId_idx" ON "DiagnosticScanCode"("scanId");

-- CreateIndex
CREATE INDEX "DiagnosticScanCode_code_idx" ON "DiagnosticScanCode"("code");

-- CreateIndex
CREATE INDEX "MaintenanceRecord_vehicleId_idx" ON "MaintenanceRecord"("vehicleId");

-- CreateIndex
CREATE INDEX "MaintenanceRecord_ownerUserId_idx" ON "MaintenanceRecord"("ownerUserId");

-- CreateIndex
CREATE INDEX "MaintenanceReminder_vehicleId_idx" ON "MaintenanceReminder"("vehicleId");

-- CreateIndex
CREATE INDEX "MaintenanceReminder_ownerUserId_status_idx" ON "MaintenanceReminder"("ownerUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCategory_slug_key" ON "ServiceCategory"("slug");

-- CreateIndex
CREATE INDEX "ProviderProfile_ownerUserId_idx" ON "ProviderProfile"("ownerUserId");

-- CreateIndex
CREATE INDEX "ProviderProfile_onboardingStatus_suspended_idx" ON "ProviderProfile"("onboardingStatus", "suspended");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderApplication_commercialRegRef_key" ON "ProviderApplication"("commercialRegRef");

-- CreateIndex
CREATE INDEX "ProviderApplication_providerProfileId_idx" ON "ProviderApplication"("providerProfileId");

-- CreateIndex
CREATE INDEX "ProviderApplication_status_idx" ON "ProviderApplication"("status");

-- CreateIndex
CREATE INDEX "ProviderService_providerProfileId_status_idx" ON "ProviderService"("providerProfileId", "status");

-- CreateIndex
CREATE INDEX "ProviderService_ownerUserId_idx" ON "ProviderService"("ownerUserId");

-- CreateIndex
CREATE INDEX "ProviderService_categoryId_idx" ON "ProviderService"("categoryId");

-- CreateIndex
CREATE INDEX "ServiceRevision_providerProfileId_idx" ON "ServiceRevision"("providerProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRevision_serviceId_version_key" ON "ServiceRevision"("serviceId", "version");

-- CreateIndex
CREATE INDEX "ServiceModeration_status_idx" ON "ServiceModeration"("status");

-- CreateIndex
CREATE INDEX "ServiceModeration_serviceId_idx" ON "ServiceModeration"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "ConsumerBooking_bookingNumber_key" ON "ConsumerBooking"("bookingNumber");

-- CreateIndex
CREATE INDEX "ConsumerBooking_driverUserId_idx" ON "ConsumerBooking"("driverUserId");

-- CreateIndex
CREATE INDEX "ConsumerBooking_providerProfileId_status_idx" ON "ConsumerBooking"("providerProfileId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DiagnosticKnowledgeEntry_code_key" ON "DiagnosticKnowledgeEntry"("code");

-- CreateIndex
CREATE INDEX "AuditEvent_targetType_targetId_idx" ON "AuditEvent"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverPreference" ADD CONSTRAINT "DriverPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticScan" ADD CONSTRAINT "DiagnosticScan_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticScan" ADD CONSTRAINT "DiagnosticScan_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticScanCode" ADD CONSTRAINT "DiagnosticScanCode_scanId_fkey" FOREIGN KEY ("scanId") REFERENCES "DiagnosticScan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRecord" ADD CONSTRAINT "MaintenanceRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRecord" ADD CONSTRAINT "MaintenanceRecord_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceReminder" ADD CONSTRAINT "MaintenanceReminder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceReminder" ADD CONSTRAINT "MaintenanceReminder_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderProfile" ADD CONSTRAINT "ProviderProfile_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderProfile" ADD CONSTRAINT "ProviderProfile_primaryCategoryId_fkey" FOREIGN KEY ("primaryCategoryId") REFERENCES "ServiceCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderApplication" ADD CONSTRAINT "ProviderApplication_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderApplication" ADD CONSTRAINT "ProviderApplication_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderService" ADD CONSTRAINT "ProviderService_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderService" ADD CONSTRAINT "ProviderService_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderService" ADD CONSTRAINT "ProviderService_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRevision" ADD CONSTRAINT "ServiceRevision_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "ProviderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRevision" ADD CONSTRAINT "ServiceRevision_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceModeration" ADD CONSTRAINT "ServiceModeration_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "ProviderService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceModeration" ADD CONSTRAINT "ServiceModeration_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "ServiceRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceModeration" ADD CONSTRAINT "ServiceModeration_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumerBooking" ADD CONSTRAINT "ConsumerBooking_driverUserId_fkey" FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumerBooking" ADD CONSTRAINT "ConsumerBooking_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumerBooking" ADD CONSTRAINT "ConsumerBooking_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "ProviderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumerBooking" ADD CONSTRAINT "ConsumerBooking_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

