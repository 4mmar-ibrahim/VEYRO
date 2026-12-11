import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  DiagnosticKnowledgeReviewStatus,
  DiagnosticSeverity,
  OnboardingStatus,
  ServiceModerationStatus,
  UserRole,
} from "@prisma/client";
import { Type } from "class-transformer";
import {
  Allow,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class ReviewApplicationDto {
  @ApiProperty({ enum: OnboardingStatus })
  @IsEnum(OnboardingStatus)
  nextStatus!: OnboardingStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(800)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedUpdatedAt?: string;
}

export class SetProviderSuspensionDto {
  @ApiProperty()
  @IsBoolean()
  suspended!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Allow()
  reason?: string | { en?: string; ar?: string };

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedUpdatedAt?: string;
}

export class ReviewServiceModerationDto {
  @ApiProperty({ enum: ["approved", "changes_requested", "suspended"] })
  @IsIn([
    ServiceModerationStatus.approved,
    ServiceModerationStatus.changes_requested,
    ServiceModerationStatus.suspended,
  ])
  decision!: "approved" | "changes_requested" | "suspended";

  @ApiPropertyOptional()
  @IsOptional()
  @Allow()
  reviewerNote?: string | { en?: string; ar?: string };

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedUpdatedAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedRevisionId?: string;
}

export class WithdrawPublishedServiceDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(800)
  reason!: string;

  @ApiPropertyOptional({ enum: ["unpublished", "suspended"] })
  @IsOptional()
  @IsIn(["unpublished", "suspended"])
  mode?: "unpublished" | "suspended";

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expectedUpdatedAt?: string;
}

export class SetUserActiveStatusDto {
  @ApiProperty()
  @IsBoolean()
  active!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(600)
  reason?: string;
}

export class CategoryMutationDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  slug!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameEn!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameAr!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  descriptionEn!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  descriptionAr!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class DtcKnowledgeMutationDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  systemEn!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  systemAr!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  descriptionEn!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  descriptionAr!: string;

  @ApiProperty({ enum: DiagnosticSeverity })
  @IsEnum(DiagnosticSeverity)
  defaultSeverity!: DiagnosticSeverity;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  sampleExplanationEn!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  sampleExplanationAr!: string;

  @ApiProperty({ enum: DiagnosticKnowledgeReviewStatus })
  @IsEnum(DiagnosticKnowledgeReviewStatus)
  reviewStatus!: DiagnosticKnowledgeReviewStatus;

  @ApiProperty()
  @IsBoolean()
  active!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(600)
  reviewerNote?: string;
}

export class OperationalSettingsPatchDto {
  @ApiProperty({ minimum: 4, maximum: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(50)
  directoryPageSize!: number;

  @ApiProperty()
  @IsBoolean()
  directoryShowContactButtons!: boolean;
}

export class UpdatePrivilegedRoleDto {
  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole)
  nextRole!: UserRole;
}

export class UpdatePlatformSettingsDto {
  @ApiProperty()
  @IsBoolean()
  maintenanceMode!: boolean;

  @ApiProperty()
  @IsBoolean()
  requireCommercialRegForPublish!: boolean;

  @ApiProperty()
  @IsBoolean()
  allowAiDiagnosticHandoff!: boolean;

  @ApiProperty({ minimum: 1, maximum: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  maxVehiclesPerDriver!: number;

  @ApiPropertyOptional({ minimum: 4, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(50)
  directoryPageSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  directoryShowContactButtons?: boolean;
}
