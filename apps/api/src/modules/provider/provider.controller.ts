import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { LimitAccountWrites } from "../auth/decorators/limit-account-writes.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import {
  ProviderOnboardingDto,
  ProviderProfileUpdateDto,
  ResubmitProviderServiceDto,
  SaveProviderServiceDto,
  SubmitProviderServiceDto,
} from "./provider.dto";
import { ProviderService } from "./provider.service";

@ApiTags("provider")
@ApiBearerAuth()
@Roles(UserRole.provider)
@Controller("provider")
export class ProviderController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerService: ProviderService,
  ) {}

  @Get("me/access")
  @ApiOperation({
    summary: "Provider workspace access probe (Stage 2/4)",
    description:
      "Allows approved, submitted, under-review, draft, or rejected providers into the Provider workspace while returning current onboarding status.",
  })
  async verifyProviderAccess(@CurrentUser() user: AuthenticatedAccount) {
    const profile = await this.prisma.providerProfile.findFirst({
      where: { ownerUserId: user.id },
      orderBy: { createdAt: "asc" },
    });

    return {
      ok: true,
      workspace: "provider",
      account: user,
      providerProfile: profile
        ? {
            id: profile.id,
            workshopName: {
              en: profile.workshopNameEn,
              ar: profile.workshopNameAr,
            },
            onboardingStatus: profile.onboardingStatus,
            suspended: profile.suspended,
          }
        : null,
    };
  }

  @Get("workspace")
  @ApiOperation({
    summary: "Load authenticated provider workspace",
  })
  async getWorkspace(@CurrentUser() user: AuthenticatedAccount) {
    return this.providerService.getWorkspace(user);
  }

  @Get("services/:serviceId")
  @ApiOperation({
    summary: "Load owned service detail, revisions, and moderation history",
  })
  async getServiceDetail(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("serviceId") serviceId: string,
  ) {
    return this.providerService.getServiceDetailForOwner(user, serviceId);
  }

  @Put("onboarding")
  @ApiOperation({
    summary: "Save or submit provider onboarding profile & application",
  })
  async saveOnboarding(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: ProviderOnboardingDto,
  ) {
    return this.providerService.saveOnboardingProfile(user, dto);
  }

  @Put("profile")
  @ApiOperation({
    summary: "Update provider workshop profile details",
  })
  async updateProfile(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: ProviderProfileUpdateDto,
  ) {
    return this.providerService.updateProviderProfile(user, dto);
  }

  @LimitAccountWrites(30)
  @Post("services/draft")
  @ApiOperation({
    summary: "Create or update a private draft revision of a provider service",
  })
  async saveServiceDraft(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: SaveProviderServiceDto,
  ) {
    return this.providerService.saveServiceDraft(user, dto);
  }

  @LimitAccountWrites(30)
  @Post("services/submit")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Submit a new or updated service revision for admin moderation",
  })
  async submitService(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: SubmitProviderServiceDto,
  ) {
    return this.providerService.submitServiceForReview(user, dto);
  }

  @LimitAccountWrites(30)
  @Post("services/:serviceId/resubmit")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Resubmit changes for an existing service revision",
  })
  async resubmitService(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("serviceId") serviceId: string,
    @Body() dto: ResubmitProviderServiceDto,
  ) {
    return this.providerService.resubmitServiceRevision(user, serviceId, dto);
  }

  @Post("services/:serviceId/withdraw")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Withdraw a pending moderation submission back to draft",
  })
  async withdrawSubmission(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("serviceId") serviceId: string,
  ) {
    return this.providerService.withdrawServiceSubmission(user, serviceId);
  }

  @Post("services/:serviceId/unpublish")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Unpublish a provider service from the public driver catalog",
  })
  async unpublishService(
    @CurrentUser() user: AuthenticatedAccount,
    @Param("serviceId") serviceId: string,
  ) {
    return this.providerService.unpublishService(user, serviceId);
  }
}
