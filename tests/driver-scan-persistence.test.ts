import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  adminService,
  authService,
  demoStoreService,
  driverService,
} from "@/lib/data/services";
import {
  expectDataError,
  installDomPersistenceMock,
  resetMockStorage,
} from "./setup-dom-mock";

installDomPersistenceMock();

describe("Stage 8 Driver vehicle, simulated scan, report export & chat context persistence", () => {
  beforeEach(() => {
    resetMockStorage();
  });

  it("persists added vehicle, simulated scan, report export, and handoff settings with two-driver isolation", async () => {
    await authService.signInAsDemoUser("usr_drv_karim");
    await demoStoreService.resetDataset();

    // Add a new vehicle and verify never-scanned initial state
    const addedVehicle = await driverService.createVehicle({
      nickname: "Stage 8 Highway SUV",
      make: "Kia",
      model: "Sportage",
      year: 2023,
      plateNumber: "ط ي ق 9042",
      mileageKm: 28400,
      fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
      obdPaired: true,
      setAsActive: true,
    });
    const addedVehicleDetail = await driverService.getVehicleById(addedVehicle.id);
    assert.equal(addedVehicleDetail.vehicle.latestScan, null);
    assert.equal(addedVehicleDetail.vehicle.scanCount, 0);
    assert.equal(addedVehicleDetail.isActive, true);

    // Run a simulated scan with misfire codes
    const savedScan = await driverService.saveDiagnosticScan({
      vehicleId: addedVehicle.id,
      sourceType: "simulator",
      isSimulated: true,
      adapterName: "VEYRO Simulator (Simulated)",
      clientRequestId: "req_s8_driver_sim_1",
      scenarioId: "misfire",
      rpm: 690,
      batteryVoltage: "12.7 V",
      coolantTempC: 91,
      codes: [
        { code: "P0300", severity: "warning" },
        { code: "P0302", severity: "warning" },
      ],
    });
    assert.equal(savedScan.isSimulated, true);
    assert.equal(savedScan.sourceType, "simulator");
    assert.equal(savedScan.dtcCount, 2);

    // Duplicate save with identical clientRequestId must not create a duplicate scan
    const dupSave = await driverService.saveDiagnosticScan({
      vehicleId: addedVehicle.id,
      sourceType: "simulator",
      isSimulated: true,
      adapterName: "VEYRO Simulator (Simulated)",
      clientRequestId: "req_s8_driver_sim_1",
      scenarioId: "misfire",
      rpm: 690,
      batteryVoltage: "12.7 V",
      coolantTempC: 91,
      codes: [{ code: "P0300" }],
    });
    assert.equal(dupSave.id, savedScan.id);

    // Reload workspace -> active vehicle, saved history, scan detail, and report export persist cleanly
    const wsReloaded = await driverService.getWorkspace();
    assert.equal(wsReloaded.activeVehicleId, addedVehicle.id);
    assert.ok(wsReloaded.scanHistory.some((s) => s.id === savedScan.id));

    const scanDetail = await driverService.getScanById(savedScan.id);
    assert.equal(scanDetail.scan.id, savedScan.id);
    assert.equal(scanDetail.vehicle?.id, addedVehicle.id);
    assert.equal(scanDetail.allowAiDiagnosticHandoff, true);

    const eligibleReports = await driverService.getEligibleReports();
    assert.ok(eligibleReports.reports.some((r) => r.scan.id === savedScan.id));

    const exportedReport = await driverService.buildScanReportExport(savedScan.id);
    assert.equal(exportedReport.scan.id, savedScan.id);
    assert.equal(exportedReport.scan.isSimulated, true);
    assert.equal(exportedReport.findings.length, 2);
    assert.equal(exportedReport.vehicle?.id, addedVehicle.id);

    // Owner toggles allowAiDiagnosticHandoff = false -> Scan detail reflects disabled handoff
    await authService.signInAsDemoUser("usr_own_tarek");
    await adminService.updatePlatformSettings({
      maintenanceMode: false,
      requireCommercialRegForPublish: true,
      allowAiDiagnosticHandoff: false,
      maxVehiclesPerDriver: 5,
    });

    await authService.signInAsDemoUser("usr_drv_karim");
    const scanDetailHandoffOff = await driverService.getScanById(savedScan.id);
    assert.equal(scanDetailHandoffOff.allowAiDiagnosticHandoff, false);

    // Second Driver account (usr_drv_salma) cannot access Karim's vehicle, scan, or report
    await authService.signInAsDemoUser("usr_drv_salma");
    const salmaWs = await driverService.getWorkspace();
    assert.equal(
      salmaWs.scanHistory.some((s) => s.id === savedScan.id),
      false,
    );
    await expectDataError(
      () => driverService.getVehicleById(addedVehicle.id),
      "FORBIDDEN",
      "second driver accessing Karim vehicle",
    );
    await expectDataError(
      () => driverService.getScanById(savedScan.id),
      "FORBIDDEN",
      "second driver accessing Karim scan",
    );
    await expectDataError(
      () => driverService.buildScanReportExport(savedScan.id),
      "FORBIDDEN",
      "second driver exporting Karim report",
    );

    // Karim removes added vehicle -> linked scan removed & active vehicle reassigned cleanly
    await authService.signInAsDemoUser("usr_drv_karim");
    const removal = await driverService.removeVehicle(addedVehicle.id);
    assert.equal(removal.removedVehicleId, addedVehicle.id);
    assert.equal(removal.removedScanCount, 1);
    assert.ok(removal.nextActiveVehicleId && removal.nextActiveVehicleId !== addedVehicle.id);

    await expectDataError(
      () => driverService.getScanById(savedScan.id),
      "NOT_FOUND",
      "deleted vehicle scan no longer exists",
    );
  });
});
