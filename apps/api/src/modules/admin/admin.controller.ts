import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { AdminAccess, AdminAccessBoundary } from "../auth/guards/admin-access.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import {
  CategoryMutationDto,
  DtcKnowledgeMutationDto,
  OperationalSettingsPatchDto,
  ReviewApplicationDto,
  ReviewServiceModerationDto,
  SetProviderSuspensionDto,
  SetUserActiveStatusDto,
  UpdatePlatformSettingsDto,
  UpdatePrivilegedRoleDto,
  WithdrawPublishedServiceDto,
} from "./admin.dto";
import { AdminService } from "./admin.service";

@ApiTags("admin")
@ApiBearerAuth()
@AdminAccessBoundary()
@Roles(UserRole.admin, UserRole.owner)
@Controller("admin")
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adminService: AdminService,
  ) {}

  @Get("me/access")
  @ApiOperation({
    summary: "Admin operations access probe (Stage 2/4)",
    description:
      "Allows admin and owner roles into operational admin checks while rejecting driver and provider callers.",
  })
  async verifyAdminAccess(@CurrentUser() user: AuthenticatedAccount) {
    const [pendingAppsCount, pendingModsCount] = await Promise.all([
      this.prisma.providerApplication.count({
        where: { status: { in: ["submitted", "under_review"] } },
      }),
      this.prisma.serviceModeration.count({
        where: { status: "pending_review" },
      }),
    ]);

    return {
      ok: true,
      workspace: "admin",
      account: user,
      queues: {
        pendingApplications: pendingAppsCount,
        pendingServiceModerations: pendingModsCount,
      },
    };
  }

  @Roles(UserRole.owner)
  @Get("owner/access")
  @ApiOperation({
    summary: "Owner governance access probe (Stage 2/4)",
    description:
      "Strict Owner-only route rejecting regular Admin accounts alongside Drivers and Providers.",
  })
  async verifyOwnerAccess(@CurrentUser() user: AuthenticatedAccount) {
    const settings = await this.prisma.platformSetting.findFirst();
    return {
      ok: true,
      workspace: "owner_governance",
      account: user,
      platformSettings: settings,
    };
  }

  @Get("workspace")
  @ApiOperation({ summary: "Load Admin operations workspace" })
  async getOperationsWorkspace(@CurrentUser() user: AuthenticatedAccount) {
    return this.adminService.getOperationsWorkspace(user);
  }

  @Get("applications/:applicationId")
  @ApiOperation({ summary: "Load provider onboarding application detail" })
  async getApplicationDetail(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("applicationId") applicationId: string,
  ) {
    return this.adminService.getApplicationDetail(user, applicationId);
  }

  @AdminAccess("admin:moderate_applications")
  @Post("applications/:applicationId/review")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Review and transition a provider application" })
  async reviewApplication(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("applicationId") applicationId: string,
    @Body() dto: ReviewApplicationDto,
  ) {
    return this.adminService.reviewApplication(user, applicationId, dto);
  }

  @Get("providers")
  @ApiOperation({ summary: "List provider profiles with service counters" })
  async listProviders(@CurrentUser() user: AuthenticatedAccount) {
    return this.adminService.listProviders(user);
  }

  @Get("providers/:profileId")
  @ApiOperation({ summary: "Load provider detail and audit history" })
  async getProviderDetail(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("profileId") profileId: string,
  ) {
    return this.adminService.getProviderDetail(user, profileId);
  }

  @AdminAccess("admin:moderate_applications")
  @Post("providers/:profileId/suspension")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Suspend or reactivate a provider workshop" })
  async setProviderSuspension(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("profileId") profileId: string,
    @Body() dto: SetProviderSuspensionDto,
  ) {
    return this.adminService.setProviderSuspension(user, profileId, dto);
  }

  @Get("services/moderations")
  @ApiOperation({ summary: "List service moderation queue" })
  async listServiceModerationQueue() {
    return this.adminService.listServiceModerationQueue();
  }

  @Get("services/:serviceId/moderation")
  @ApiOperation({
    summary: "Inspect a service's live vs pending revision moderation history",
  })
  async getServiceModerationDetail(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("serviceId") serviceId: string,
  ) {
    return this.adminService.getServiceModerationDetail(user, serviceId);
  }

  @AdminAccess("admin:moderate_applications")
  @Post("services/moderations/:moderationId/review")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Approve, request changes on, or suspend a submitted revision",
  })
  async reviewServiceModeration(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("moderationId") moderationId: string,
    @Body() dto: ReviewServiceModerationDto,
  ) {
    return this.adminService.reviewServiceModeration(user, moderationId, dto);
  }

  @AdminAccess("admin:moderate_applications")
  @Post("services/:serviceId/withdraw")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Withdraw or suspend a published service from the public catalog",
  })
  async withdrawPublishedService(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("serviceId") serviceId: string,
    @Body() dto: WithdrawPublishedServiceDto,
  ) {
    return this.adminService.withdrawPublishedService(user, serviceId, dto);
  }

  @Get("users")
  @ApiOperation({ summary: "List user accounts (without private vehicle/scan records)" })
  async listUsersDirectory(@CurrentUser() user: AuthenticatedAccount) {
    return this.adminService.listUsersDirectory(user);
  }

  @Get("users/:userId")
  @ApiOperation({ summary: "Inspect account metadata and audit events" })
  async getUserDetail(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("userId") userId: string,
  ) {
    return this.adminService.getUserDetail(user, userId);
  }

  @AdminAccess("admin:manage_users")
  @Post("users/:userId/status")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Suspend or reactivate a user account" })
  async setUserActiveStatus(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("userId") userId: string,
    @Body() dto: SetUserActiveStatusDto,
  ) {
    return this.adminService.setUserActiveStatus(user, userId, dto);
  }

  @AdminAccess("admin:manage_categories")
  @Post("categories")
  @ApiOperation({ summary: "Create a service category" })
  async createCategory(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: CategoryMutationDto,
  ) {
    return this.adminService.createCategory(user, dto);
  }

  @AdminAccess("admin:manage_categories")
  @Patch("categories/:categoryId")
  @ApiOperation({ summary: "Update a service category" })
  async updateCategory(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("categoryId") categoryId: string,
    @Body() dto: CategoryMutationDto,
  ) {
    return this.adminService.updateCategory(user, categoryId, dto);
  }

  @Get("categories/:categoryId/impact")
  @ApiOperation({ summary: "Preview published/total services affected by category" })
  async getCategoryImpact(@Param("categoryId") categoryId: string) {
    return this.adminService.getCategoryImpact(categoryId);
  }

  @AdminAccess("admin:manage_categories")
  @Post("categories/:categoryId/toggle")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Toggle category active visibility" })
  async toggleCategoryActive(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("categoryId") categoryId: string,
  ) {
    return this.adminService.toggleCategoryActive(user, categoryId);
  }

  @Get("dtc-knowledge")
  @ApiOperation({ summary: "List diagnostic knowledge entries" })
  async listDtcKnowledge(@CurrentUser() user: AuthenticatedAccount) {
    return this.adminService.listDtcKnowledge(user);
  }

  @AdminAccess("admin:manage_knowledge")
  @Post("dtc-knowledge")
  @ApiOperation({ summary: "Create a diagnostic knowledge entry" })
  async createDtcKnowledgeEntry(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: DtcKnowledgeMutationDto,
  ) {
    return this.adminService.createDtcKnowledgeEntry(user, dto);
  }

  @AdminAccess("admin:manage_knowledge")
  @Patch("dtc-knowledge/:entryId")
  @ApiOperation({ summary: "Update a diagnostic knowledge entry" })
  async updateDtcKnowledgeEntry(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("entryId") entryId: string,
    @Body() dto: DtcKnowledgeMutationDto,
  ) {
    return this.adminService.updateDtcKnowledgeEntry(user, entryId, dto);
  }

  @AdminAccess("admin:manage_knowledge")
  @Post("dtc-knowledge/:entryId/toggle")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Toggle diagnostic knowledge active flag" })
  async toggleDtcKnowledgeActive(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("entryId") entryId: string,
  ) {
    return this.adminService.toggleDtcKnowledgeActive(user, entryId);
  }

  @Get("settings")
  @ApiOperation({ summary: "Get operational and governance settings workspace" })
  async getSettingsWorkspace(@CurrentUser() user: AuthenticatedAccount) {
    return this.adminService.getAdminSettingsWorkspace(user);
  }

  @AdminAccess("admin:manage_operations")
  @Patch("settings/operational")
  @ApiOperation({ summary: "Update operational directory display settings" })
  async updateOperationalSettings(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: OperationalSettingsPatchDto,
  ) {
    return this.adminService.updateOperationalSettings(user, dto);
  }

  @Get("audit-events")
  @ApiOperation({ summary: "List recent administrative audit events" })
  async listAuditEvents(@CurrentUser() user: AuthenticatedAccount) {
    return this.adminService.listAuditEvents(user);
  }

  @Roles(UserRole.owner)
  @Get("owner/governance")
  @ApiOperation({ summary: "Load Owner governance workspace" })
  async getOwnerGovernanceWorkspace(
    @CurrentUser() user: AuthenticatedAccount,
  ) {
    return this.adminService.getOwnerGovernanceWorkspace(user);
  }

  @Roles(UserRole.owner)
  @AdminAccess("owner:manage_roles")
  @Patch("owner/users/:userId/role")
  @ApiOperation({ summary: "Update an account's role (Owner only)" })
  async updatePrivilegedRole(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("userId") userId: string,
    @Body() dto: UpdatePrivilegedRoleDto,
  ) {
    return this.adminService.updatePrivilegedRole(user, userId, dto);
  }

  @Roles(UserRole.owner)
  @AdminAccess("owner:manage_settings")
  @Patch("owner/settings")
  @ApiOperation({ summary: "Update Owner governance platform settings" })
  async updatePlatformSettings(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: UpdatePlatformSettingsDto,
  ) {
    return this.adminService.updatePlatformSettings(user, dto);
  }
}
