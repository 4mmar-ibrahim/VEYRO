import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { type AuthenticatedAccount } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { LimitAccountWrites } from "../auth/decorators/limit-account-writes.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { AssistantService } from "./assistant.service";
import { DriverService } from "./driver.service";
import {
  AskAssistantDto,
  CreateDiagnosticScanDto,
  CreateMaintenanceRecordDto,
  CreateMaintenanceReminderDto,
  CreateOrUpdateVehicleDto,
  ImportRawDiagnosticScanDto,
  SetActiveVehicleDto,
  UpdateDriverPreferencesDto,
  UpdateMaintenanceRecordDto,
  UpdateMaintenanceReminderDto,
} from "./dto/driver.dto";

@ApiTags("driver")
@ApiBearerAuth()
@Roles(UserRole.driver)
@Controller("driver")
export class DriverController {
  constructor(
    private readonly driverService: DriverService,
    private readonly assistantService: AssistantService,
  ) {}

  @Get("me/access")
  @ApiOperation({
    summary: "Verify Driver guard access and return owned vehicle summary count",
  })
  verifyDriverAccess(@CurrentUser() actor: AuthenticatedAccount) {
    return this.driverService.verifyAccessSummary(actor);
  }

  @Get("workspace")
  @ApiOperation({
    summary: "Return authenticated Driver workspace (vehicles, active vehicle, scan history, preferences)",
  })
  getWorkspace(@CurrentUser() actor: AuthenticatedAccount) {
    return this.driverService.getWorkspace(actor);
  }

  @Patch("preferences")
  @ApiOperation({ summary: "Update Driver technical & notification preferences" })
  updatePreferences(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: UpdateDriverPreferencesDto,
  ) {
    return this.driverService.updatePreferences(actor, dto);
  }

  @Get("vehicles")
  @ApiOperation({ summary: "List vehicles owned by the authenticated Driver" })
  listVehicles(@CurrentUser() actor: AuthenticatedAccount) {
    return this.driverService.listVehicles(actor);
  }

  @Post("vehicles")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Create a vehicle for the authenticated Driver (encrypts VIN at rest)",
  })
  createVehicle(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: CreateOrUpdateVehicleDto,
  ) {
    return this.driverService.createVehicle(actor, dto);
  }

  @Get("vehicles/:id")
  @ApiOperation({ summary: "Get vehicle details and owned scan history" })
  getVehicleById(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") vehicleId: string,
  ) {
    return this.driverService.getVehicleById(actor, vehicleId);
  }

  @Patch("vehicles/:id")
  @ApiOperation({ summary: "Update an owned vehicle" })
  updateVehicle(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") vehicleId: string,
    @Body() dto: CreateOrUpdateVehicleDto,
  ) {
    return this.driverService.updateVehicle(actor, vehicleId, dto);
  }

  @Put("active-vehicle")
  @ApiOperation({ summary: "Select the active vehicle for the authenticated Driver" })
  setActiveVehicleBody(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: SetActiveVehicleDto,
  ) {
    return this.driverService.setActiveVehicle(actor, dto.vehicleId);
  }

  @Put("vehicles/:id/active")
  @ApiOperation({ summary: "Select the specified owned vehicle as active" })
  setActiveVehicleParam(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") vehicleId: string,
  ) {
    return this.driverService.setActiveVehicle(actor, vehicleId);
  }

  @Delete("vehicles/:id")
  @ApiOperation({
    summary: "Remove an owned vehicle and cascade linked scans, records, and reminders",
  })
  removeVehicle(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") vehicleId: string,
  ) {
    return this.driverService.removeVehicle(actor, vehicleId);
  }

  @Get("scans")
  @ApiOperation({ summary: "List diagnostic scans owned by the authenticated Driver" })
  listScans(
    @CurrentUser() actor: AuthenticatedAccount,
    @Query("vehicleId") vehicleId?: string,
  ) {
    return this.driverService.listScans(actor, vehicleId);
  }

  @LimitAccountWrites(30)
  @Post("scans")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Persist a validated diagnostic scan idempotently via (ownerUserId, clientRequestId)",
  })
  saveScan(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: CreateDiagnosticScanDto,
  ) {
    return this.driverService.saveDiagnosticScan(actor, dto);
  }

  @LimitAccountWrites(30)
  @Post("scans/import")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Parse, validate, and persist a JSON or CSV diagnostic import (max 256 KB)",
  })
  importRawScan(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: ImportRawDiagnosticScanDto,
  ) {
    return this.driverService.importRawDiagnosticScan(actor, dto);
  }

  @Get("scans/:id")
  @ApiOperation({ summary: "Get details for an owned diagnostic scan" })
  getScanById(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") scanId: string,
  ) {
    return this.driverService.getScanById(actor, scanId);
  }

  @Get("maintenance")
  @ApiOperation({ summary: "Get maintenance records and reminders for a selected owned vehicle" })
  getMaintenanceWorkspace(
    @CurrentUser() actor: AuthenticatedAccount,
    @Query("vehicleId") vehicleId?: string,
  ) {
    return this.driverService.getMaintenanceWorkspace(actor, vehicleId);
  }

  @Post("maintenance/records")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a maintenance log record for an owned vehicle" })
  createMaintenanceRecord(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: CreateMaintenanceRecordDto,
  ) {
    return this.driverService.createMaintenanceRecord(actor, dto);
  }

  @Patch("maintenance/records/:id")
  @ApiOperation({ summary: "Update an owned maintenance log record" })
  updateMaintenanceRecord(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") recordId: string,
    @Body() dto: UpdateMaintenanceRecordDto,
  ) {
    return this.driverService.updateMaintenanceRecord(actor, recordId, dto);
  }

  @Delete("maintenance/records/:id")
  @ApiOperation({ summary: "Delete an owned maintenance log record" })
  removeMaintenanceRecord(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") recordId: string,
  ) {
    return this.driverService.removeMaintenanceRecord(actor, recordId);
  }

  @Post("maintenance/reminders")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a mileage or date maintenance reminder for an owned vehicle" })
  createMaintenanceReminder(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: CreateMaintenanceReminderDto,
  ) {
    return this.driverService.createMaintenanceReminder(actor, dto);
  }

  @Patch("maintenance/reminders/:id")
  @ApiOperation({ summary: "Update an owned maintenance reminder" })
  updateMaintenanceReminder(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") reminderId: string,
    @Body() dto: UpdateMaintenanceReminderDto,
  ) {
    return this.driverService.updateMaintenanceReminder(
      actor,
      reminderId,
      dto,
    );
  }

  @Post("maintenance/reminders/:id/complete")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark an owned maintenance reminder as completed" })
  completeMaintenanceReminder(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") reminderId: string,
  ) {
    return this.driverService.completeMaintenanceReminder(actor, reminderId);
  }

  @Delete("maintenance/reminders/:id")
  @ApiOperation({ summary: "Delete an owned maintenance reminder" })
  removeMaintenanceReminder(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("id") reminderId: string,
  ) {
    return this.driverService.removeMaintenanceReminder(actor, reminderId);
  }

  @Get("reports")
  @ApiOperation({ summary: "List eligible diagnostic scans owned by the authenticated Driver" })
  getEligibleReports(@CurrentUser() actor: AuthenticatedAccount) {
    return this.driverService.getEligibleReports(actor);
  }

  @Get("reports/:scanId/export")
  @ApiOperation({ summary: "Build and export a structured JSON report for an owned scan" })
  exportScanReport(
    @CurrentUser() actor: AuthenticatedAccount,
    @Param("scanId") scanId: string,
  ) {
    return this.driverService.buildScanReportExport(actor, scanId);
  }

  @Get("assistant/status")
  @ApiOperation({
    summary:
      "Check AI assistant upstream availability and platform governance status",
  })
  getAssistantStatus() {
    return this.assistantService.getStatus();
  }

  @Post("assistant/messages")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Proxy an authenticated diagnostic chat message to the server-side AI chatbot with verified non-PII scan context",
  })
  askAssistant(
    @CurrentUser() actor: AuthenticatedAccount,
    @Body() dto: AskAssistantDto,
  ) {
    return this.assistantService.sendMessage(actor, dto);
  }
}
