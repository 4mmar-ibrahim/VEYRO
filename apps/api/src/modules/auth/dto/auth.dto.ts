import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  DistanceUnit,
  ObdProtocolPreference,
  WorkshopMapRegion,
} from "@prisma/client";
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsIn,
  Matches,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

const EGYPTIAN_MOBILE = /^01[0125][0-9]{8}$/;
const mobileValidation = {
  message: "Phone must contain 11 digits and start with 010, 011, 012 or 015.",
};

export class RegisterAccountDto {
  @ApiProperty({ example: "Karim Test Driver" })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: "driver.new@veyro.demo" })
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @ApiProperty({ minLength: 8, example: "StrongPass123!" })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ example: "01012345678" })
  @IsOptional()
  @IsString()
  @Matches(EGYPTIAN_MOBILE, mobileValidation)
  phone?: string;

  @ApiPropertyOptional({
    description:
      "Public registration accepts only driver or provider. Admin and Owner are rejected.",
    example: "driver",
  })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ example: "Cairo" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  governorateEn?: string;

  @ApiPropertyOptional({ example: "القاهرة" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  governorateAr?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  acceptedTerms?: boolean;
}

export class ProviderOnboardingRegisterDto {
  @ApiProperty({ example: "Eng. Tamer Adel" })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  applicantName!: string;

  @ApiProperty({ example: "tamer.workshop@veyro.demo" })
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @ApiProperty({ minLength: 8, example: "StrongWorkshop123!" })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ example: "01099112233" })
  @IsOptional()
  @IsString()
  @Matches(EGYPTIAN_MOBILE, mobileValidation)
  contactPhone?: string;

  @ApiPropertyOptional({ example: "+201099112233" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  whatsappNumber?: string;

  @ApiProperty({ example: "Apex Auto Lab" })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  workshopNameEn!: string;

  @ApiProperty({ example: "معمل أبيكس للسيارات" })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  workshopNameAr!: string;

  @ApiPropertyOptional({ example: "cat_diagnostics" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  primaryCategoryId?: string;

  @ApiProperty({ example: "Cairo · Heliopolis" })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  governorateEn!: string;

  @ApiProperty({ example: "القاهرة · مصر الجديدة" })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  governorateAr!: string;

  @ApiPropertyOptional({ enum: WorkshopMapRegion })
  @IsOptional()
  @IsEnum(WorkshopMapRegion)
  mapRegion?: WorkshopMapRegion;

  @ApiProperty({ example: "25 El-Thawra St, Heliopolis, Cairo" })
  @IsString()
  @MinLength(5)
  @MaxLength(240)
  addressSummary!: string;

  @ApiPropertyOptional({ example: "٢٥ شارع الثورة، مصر الجديدة، القاهرة" })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  addressSummaryAr?: string;

  @ApiProperty({ minimum: 1, maximum: 40, example: 4 })
  @IsInt()
  @Min(1)
  @Max(40)
  baysCount!: number;

  @ApiPropertyOptional({ example: "EXT-504" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  contactExt?: string;

  @ApiProperty({ example: "CR-CAI-9120" })
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  commercialRegRef!: string;

  @ApiProperty({ example: "Full OBD-II CAN diagnostics and hybrid checks." })
  @IsString()
  @MinLength(5)
  @MaxLength(400)
  diagnosticCapabilities!: string;

  @ApiPropertyOptional({ example: "فحص كامل لنظام OBD-II والسيارات الهجينة." })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  diagnosticCapabilitiesAr?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  submitImmediately?: boolean;
}

export class LoginDto {
  @ApiProperty({
    description: "Account email address or @handle",
    example: "karim@veyro.demo",
  })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  identifier!: string;

  @ApiProperty({ example: "VeyroDev!2026" })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({
    description: "Optional login portal guard: consumer or admin",
    enum: ["consumer", "admin"],
  })
  @IsOptional()
  @IsEnum(["consumer", "admin"])
  portal?: "consumer" | "admin";
}

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description:
      "Refresh token when not using the HttpOnly veyro_refresh_token cookie.",
  })
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(300)
  refreshToken?: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: "karim@veyro.demo" })
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsOptional()
  @IsIn(["en", "ar"])
  locale?: "en" | "ar";
}

export class CompletePasswordResetDto {
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class UpdateCurrentProfileDto {
  @ApiPropertyOptional({ example: "Karim Mansour" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayNameEn?: string;

  @ApiPropertyOptional({ example: "كريم منصور" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayNameAr?: string;

  @ApiPropertyOptional({ example: "Cairo" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  governorateEn?: string;

  @ApiPropertyOptional({ example: "القاهرة" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  governorateAr?: string;

  @ApiPropertyOptional({ example: "01011223344" })
  @IsOptional()
  @IsString()
  @Matches(/^(?:01[0125][0-9]{8})?$/, mobileValidation)
  phone?: string;

  @ApiPropertyOptional({ enum: ["en", "ar"] })
  @IsOptional()
  @IsEnum(["en", "ar"])
  preferredLocale?: "en" | "ar";

  @ApiPropertyOptional({ enum: DistanceUnit })
  @IsOptional()
  @IsEnum(DistanceUnit)
  distanceUnit?: DistanceUnit;

  @ApiPropertyOptional({ enum: ObdProtocolPreference })
  @IsOptional()
  @IsEnum(ObdProtocolPreference)
  preferredObdProtocol?: ObdProtocolPreference;
}
