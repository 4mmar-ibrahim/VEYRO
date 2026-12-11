import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  adminService,
  authService,
  demoStoreService,
  providerService,
  publicServicesService,
} from "@/lib/data/services";
import { readDemoStore } from "@/lib/data/store";
import {
  expectDataError,
  getRawLocalStorageMap,
  installDomPersistenceMock,
  resetMockStorage,
} from "./setup-dom-mock";

installDomPersistenceMock();

describe("Stage 8 cross-role service lifecycle and persistence", () => {
  beforeEach(() => {
    resetMockStorage();
  });

  it("completes the 8-step Provider -> Admin -> Driver service journey with ownership & refresh checks", async () => {
    await demoStoreService.resetDataset();

    // 1. A Provider submits an application
    const onboarded = await authService.startProviderOnboarding({
      contactName: "Eng. Tamer Adel",
      workshopNameEn: "Heliopolis Diagnostics Hub",
      workshopNameAr: "مركز هليوبوليس للتشخيص",
      primaryCategoryId: "cat_diagnostics",
      governorateEn: "Cairo · Heliopolis",
      governorateAr: "القاهرة · مصر الجديدة",
      mapRegion: "cairo_east",
      addressSummary: "18 El-Mirghany St, Heliopolis, Cairo",
      addressSummaryAr: "١٨ شارع الميرغني، مصر الجديدة، القاهرة",
      baysCount: 5,
      contactExt: "EXT-5100",
      contactPhone: "+201000005100",
      whatsappNumber: "201000005100",
      commercialRegRef: "CR-CAI-8810",
      diagnosticCapabilities: "OBD-II live bus, injector balance, and cooling diagnostics",
      submitImmediately: true,
    });

    assert.equal(onboarded.user.role, "provider");
    const newProviderId = onboarded.user.id;
    const providerWsBeforeApprove = await providerService.getWorkspace();
    assert.equal(providerWsBeforeApprove.application.status, "submitted");

    // 2. An Admin reviews and approves it (and refreshes/re-reads persisted state)
    await authService.signInAsDemoUser("usr_adm_nadia");
    const appDetail = await adminService.getApplicationDetail(
      providerWsBeforeApprove.application.id,
    );
    assert.equal(appDetail.application.commercialRegRef, "CR-CAI-8810");

    const approvedApp = await adminService.reviewApplication(
      appDetail.application.id,
      "approved",
      "Commercial registration and bays verified.",
      { expectedUpdatedAt: appDetail.application.updatedAt },
    );
    assert.equal(approvedApp.status, "approved");

    // Simulate reload & Provider sees approved status
    await authService.signInAsDemoUser(newProviderId);
    const providerWsApproved = await providerService.getWorkspace();
    assert.equal(providerWsApproved.application.status, "approved");
    assert.equal(providerWsApproved.profile.onboardingStatus, "approved");

    // 3. Provider creates a draft (private), previews snapshot, and submits it
    const createdDraft = await providerService.saveServiceDraft({
      categoryId: "cat_diagnostics",
      titleEn: "Heliopolis Multi-System ECU Health Check",
      titleAr: "فحص شامل لوحدات تحكم هليوبوليس",
      descriptionEn: "Full OBD-II live sensor readout and misfire baseline check.",
      descriptionAr: "فحص قراءات الحساسات الحية وتشخيص تقطيع الإشعال.",
      priceEgp: 550,
      estimatedMinutes: 50,
      imageUrl: "/images/services/diagnostics-bay.svg",
    });
    assert.equal(createdDraft.service.status, "draft");
    assert.equal(createdDraft.revision.version, 1);

    // Draft remains private from Drivers
    await expectDataError(
      () => publicServicesService.getPublishedServiceById(createdDraft.service.id),
      "NOT_FOUND",
      "draft service stays private",
    );

    const submittedV1 = await providerService.submitServiceForReview({
      serviceId: createdDraft.service.id,
      categoryId: "cat_diagnostics",
      titleEn: "Heliopolis Multi-System ECU Health Check",
      titleAr: "فحص شامل لوحدات تحكم هليوبوليس",
      descriptionEn: "Full OBD-II live sensor readout and misfire baseline check.",
      descriptionAr: "فحص قراءات الحساسات الحية وتشخيص تقطيع الإشعال.",
      priceEgp: 550,
      estimatedMinutes: 50,
      imageUrl: "/images/services/diagnostics-bay.svg",
      changeNoteEn: "Initial submission for directory review",
      changeNoteAr: "إرسال أولي لمراجعة الدليل",
      clientRequestId: "req_s8_submit_v1",
    });
    assert.equal(submittedV1.service.status, "pending_review");
    assert.equal(submittedV1.moderation.status, "pending_review");

    // Ownership isolation: another Provider cannot read/edit/withdraw this service
    await authService.signInAsDemoUser("usr_prv_delta");
    await expectDataError(
      () => providerService.getServiceDetailForOwner(createdDraft.service.id),
      "FORBIDDEN",
      "second provider reading new provider service",
    );
    await expectDataError(
      () => providerService.unpublishService(createdDraft.service.id),
      "FORBIDDEN",
      "second provider unpublishing new provider service",
    );

    // 4. Admin requests changes; Provider sees the reason and resubmits (preserving immutable v1)
    await authService.signInAsDemoUser("usr_adm_nadia");
    await expectDataError(
      () =>
        adminService.reviewServiceModeration(
          submittedV1.moderation.id,
          "changes_requested",
          "   ",
        ),
      "VALIDATION",
      "changes_requested requires feedback note",
    );

    const feedbackText = "Clarify whether oscilloscope waveforms are included.";
    const returnedV1 = await adminService.reviewServiceModeration(
      submittedV1.moderation.id,
      "changes_requested",
      feedbackText,
    );
    assert.equal(returnedV1.service.status, "changes_requested");
    assert.equal(returnedV1.revision.moderationStatus, "changes_requested");

    await authService.signInAsDemoUser(newProviderId);
    const ownerReviewView = await providerService.getServiceDetailForOwner(
      createdDraft.service.id,
    );
    assert.equal(ownerReviewView.currentRevision?.reviewerNote?.en, feedbackText);

    const resubmittedV2 = await providerService.resubmitServiceRevision(
      createdDraft.service.id,
      {
        priceEgp: 600,
        descriptionEn:
          "Full OBD-II live telemetry, freeze-frame readout, and ignition oscilloscope check.",
        descriptionAr:
          "فحص قراءات الحساسات الحية والإشعال بالراسم التذبذبي.",
        changeNoteEn: "Added explicit oscilloscope coverage at 600 EGP",
        changeNoteAr: "توضيح تغطية فحص الراسم بسعر ٦٠٠ ج.م",
        clientRequestId: "req_s8_resubmit_v2",
      },
    );
    assert.equal(resubmittedV2.revision.version, 2);
    assert.notEqual(
      resubmittedV2.revision.id,
      submittedV1.revision.id,
      "resubmitting returned revision must create a new immutable revision",
    );
    assert.equal(resubmittedV2.moderation.status, "pending_review");

    // 5. Admin approves and publishes; Driver finds it in directory & opens details
    await authService.signInAsDemoUser("usr_adm_nadia");
    const publishedV2 = await adminService.reviewServiceModeration(
      resubmittedV2.moderation.id,
      "approved",
      "Approved updated scope at 600 EGP.",
    );
    assert.equal(publishedV2.service.status, "published");
    assert.equal(publishedV2.service.approvedRevisionId, resubmittedV2.revision.id);

    await authService.signInAsDemoUser("usr_drv_karim");
    const driverDirectoryV2 = await publicServicesService.listPublishedServices({
      query: "Heliopolis Multi-System",
    });
    assert.equal(driverDirectoryV2.services.length, 1);
    assert.equal(driverDirectoryV2.services[0]?.priceEgpSnapshot, 600);

    const driverDetailV2 = await publicServicesService.getPublishedServiceById(
      createdDraft.service.id,
    );
    assert.equal(driverDetailV2.priceEgpSnapshot, 600);

    // 6. Provider revises published service; Driver still sees approved v2 while v3 is pending
    await authService.signInAsDemoUser(newProviderId);
    const revisedV3 = await providerService.submitServiceForReview({
      serviceId: createdDraft.service.id,
      categoryId: "cat_diagnostics",
      titleEn: "Heliopolis Pro ECU & Fuel Trim Package",
      titleAr: "باقة هليوبوليس المتقدمة لفحص المحرك والوقود",
      descriptionEn: "Includes full fuel-trim road calibration plus oscilloscope sweep.",
      descriptionAr: "تشمل معايرة خليط الوقود وفحص الراسم الكامل.",
      priceEgp: 790,
      estimatedMinutes: 65,
      imageUrl: "/images/services/diagnostics-bay.svg",
      changeNoteEn: "Upgraded to 790 EGP Pro calibration tier",
      changeNoteAr: "الترقية لباقة المعايرة المتقدمة بسعر ٧٩٠ ج.م",
      clientRequestId: "req_s8_revise_v3",
    });
    assert.equal(revisedV3.revision.version, 3);
    assert.equal(revisedV3.service.status, "published");
    assert.equal(revisedV3.service.approvedRevisionId, resubmittedV2.revision.id);

    await authService.signInAsDemoUser("usr_drv_salma");
    const driverDetailWhileV3Pending =
      await publicServicesService.getPublishedServiceById(createdDraft.service.id);
    assert.equal(driverDetailWhileV3Pending.priceEgpSnapshot, 600);
    assert.equal(
      driverDetailWhileV3Pending.titleSnapshot.en,
      "Heliopolis Multi-System ECU Health Check",
    );

    // 7. Admin approves v3; Driver immediately sees updated v3 version
    await authService.signInAsDemoUser("usr_adm_nadia");
    const modDetailBeforeV3 = await adminService.getServiceModerationDetail(
      createdDraft.service.id,
    );
    assert.equal(modDetailBeforeV3.approvedRevision?.priceEgpSnapshot, 600);
    assert.equal(modDetailBeforeV3.currentRevision?.priceEgpSnapshot, 790);

    const approvedV3 = await adminService.reviewServiceModeration(
      revisedV3.moderation.id,
      "approved",
      "Pro calibration tier approved.",
      {
        expectedUpdatedAt: modDetailBeforeV3.activeModeration?.submittedAt,
        expectedRevisionId: modDetailBeforeV3.currentRevision?.id,
      },
    );
    assert.equal(approvedV3.service.approvedRevisionId, revisedV3.revision.id);

    await authService.signInAsDemoUser("usr_drv_karim");
    const driverDetailAfterV3 = await publicServicesService.getPublishedServiceById(
      createdDraft.service.id,
    );
    assert.equal(driverDetailAfterV3.priceEgpSnapshot, 790);
    assert.equal(
      driverDetailAfterV3.titleSnapshot.en,
      "Heliopolis Pro ECU & Fuel Trim Package",
    );

    // 8. Admin withdraws published service; Driver can no longer list or open it by old link
    await authService.signInAsDemoUser("usr_adm_nadia");
    const withdrawn = await adminService.withdrawPublishedService(
      createdDraft.service.id,
      "Service discontinued during Stage 8 audit.",
    );
    assert.equal(withdrawn.status, "unpublished");

    await authService.signInAsDemoUser("usr_drv_karim");
    const driverDirectoryAfterWithdraw =
      await publicServicesService.listPublishedServices({
        query: "Heliopolis Pro ECU",
      });
    assert.equal(driverDirectoryAfterWithdraw.services.length, 0);
    await expectDataError(
      () => publicServicesService.getPublishedServiceById(createdDraft.service.id),
      "NOT_FOUND",
      "old public link fails after admin withdrawal",
    );

    // Verify reproducible reset restores baseline and clears dynamic non-seed session
    await authService.signInAsDemoUser(newProviderId);
    await demoStoreService.resetDataset();
    assert.equal(await authService.getCurrentAuth(), null);
    const reloadedAfterReset = readDemoStore();
    assert.equal(reloadedAfterReset.users.length, 6);
    assert.equal(
      reloadedAfterReset.services.some((s) => s.id === createdDraft.service.id),
      false,
    );
  });

  it("upgrades compatible persisted Stage 2 data cleanly without losing user records", () => {
    const lsMap = getRawLocalStorageMap();
    const freshSeed = readDemoStore();
    const legacyV2 = {
      schemaVersion: 2,
      updatedAt: "2026-12-01T00:00:00.000Z",
      users: freshSeed.users,
      vehicles: [
        ...freshSeed.vehicles,
        {
          id: "veh_legacy_1",
          ownerUserId: "usr_drv_karim",
          makeModel: "Kia Sportage",
          year: 2019,
          mileageKm: 82000,
          fuelType: { en: "Gasoline 92", ar: "بنزين ٩٢" },
          obdPaired: false,
        },
      ],
      scans: freshSeed.scans.map((s) => ({
        ...s,
        sourceType: undefined,
        isSimulated: undefined,
      })),
      activeVehicleByUser: freshSeed.activeVehicleByUser,
      driverPreferences: freshSeed.driverPreferences,
      providerProfiles: freshSeed.providerProfiles,
      providerApplications: freshSeed.providerApplications,
      categories: freshSeed.categories,
      services: freshSeed.services.map((svc) =>
        svc.id === "svc_delta_2"
          ? { ...svc, status: "paused", approvedRevisionId: undefined }
          : svc,
      ),
      serviceRevisions: freshSeed.serviceRevisions,
      bookings: freshSeed.bookings,
      platformSettings: {
        id: "settings_global",
        maintenanceMode: false,
        requireCommercialRegForPublish: true,
        allowAiDiagnosticHandoff: true,
        maxVehiclesPerDriver: 5,
        updatedByUserId: "usr_own_tarek",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      auditEvents: freshSeed.auditEvents,
    };

    lsMap.set("veyro:demo-db:v2", JSON.stringify(legacyV2));

    const migrated = readDemoStore();
    assert.equal(migrated.schemaVersion, 7);
    const legacyVehicle = migrated.vehicles.find((v) => v.id === "veh_legacy_1");
    assert.equal(legacyVehicle?.make, "Kia");
    assert.equal(legacyVehicle?.model, "Sportage");
    const legacyPausedSvc = migrated.services.find((s) => s.id === "svc_delta_2");
    assert.equal(legacyPausedSvc?.status, "unpublished");
    assert.ok(migrated.dtcKnowledge.length >= 7);
    assert.ok(migrated.serviceModerations.length >= 4);
    assert.equal(migrated.platformSettings.directoryPageSize, 8);
    assert.equal(migrated.platformSettings.directoryShowContactButtons, true);
  });
});
