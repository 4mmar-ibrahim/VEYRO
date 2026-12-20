import { ApiProperty, ApiPropertyOptional, PartialType } from "@nestjs/swagger";
import {
  DiagnosticSeverity,
  DistanceUnit,
  ObdProtocolPreference,
  ReminderStatus,
  ReminderTriggerType,
  ScanSourceType,
  StatusTone,
} from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

export class LocalizedTextDto {
  @ApiProperty({ example: "Gasoline 95" })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  en!: string;

  @ApiProperty({ example: "بنزين ٩٥" })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  ar!: string;
}

export class CreateOrUpdateVehicleDto {
  @ApiPropertyOptional({ example: "Daily Commuter" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  nickname?: string;

  @ApiProperty({ example: "Hyundai" })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  make!: string;

  @ApiProperty({ example: "Elantra CN7" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  model!: string;

  @ApiProperty({ minimum: 1960, maximum: 2030, example: 2022 })
  @IsInt()
  @Min(1960)
  @Max(2030)
  year!: number;

  @ApiPropertyOptional({ example: "GLS" })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  trim?: string;

  @ApiPropertyOptional({ example: "ABC-4821" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  plateNumber?: string;

  @ApiPropertyOptional({
    description:
      "Plaintext VIN or masked reference (6-24 chars). Encrypted server-side via AES-256-GCM; never logged or returned raw.",
    example: "KMHL14JA5MA104821",
  })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  @Matches(/^$|^[A-Za-z0-9*-]{6,24}$/, {
    message:
      "VIN must be empty or 6-24 alphanumeric characters (hyphens or * allowed for masked edits).",
  })
  vinMasked?: string;

  @ApiPropertyOptional({
    description: "Optional explicit plaintext VIN alias (encrypted at rest)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  @Matches(/^$|^[A-Za-z0-9-]{6,24}$/, {
    message: "VIN must be 6-24 alphanumeric characters or hyphens.",
  })
  vin?: string;

  @ApiProperty({ minimum: 0, maximum: 2500000, example: 64200 })
  @IsInt()
  @Min(0)
  @Max(2_500_000)
  mileageKm!: number;

  @ApiProperty({ type: LocalizedTextDto })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  fuelType!: LocalizedTextDto;

  @ApiProperty({ example: false })
  @IsBoolean()
  obdPaired!: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  setAsActive?: boolean;
}

export class SetActiveVehicleDto {
  @ApiProperty({ example: "veh_drv1_elantra" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  vehicleId!: string;
}

export class DiagnosticCodeInputDto {
  @ApiProperty({ example: "P0300" })
  @IsString()
  @MinLength(5)
  @MaxLength(10)
  code!: string;

  @ApiPropertyOptional({ enum: DiagnosticSeverity })
  @IsOptional()
  @IsEnum(DiagnosticSeverity)
  severity?: DiagnosticSeverity;

  @ApiPropertyOptional({ example: "Random or multiple cylinder misfire detected" })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class CreateDiagnosticScanDto {
  @ApiProperty({ example: "veh_drv1_elantra" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  vehicleId!: string;

  @ApiProperty({ enum: ScanSourceType })
  @IsEnum(ScanSourceType)
  sourceType!: ScanSourceType;

  @ApiProperty({ example: false })
  @IsBoolean()
  isSimulated!: boolean;

  @ApiProperty({ example: "USB ELM327" })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  adapterName!: string;

  @ApiProperty({
    description:
      "Idempotency key generated per completed scan action so retries never duplicate history rows.",
    example: "44c7f218-6719-4ce6-bfba-a8fdab43d970",
  })
  @IsString()
  @MinLength(4)
  @MaxLength(120)
  clientRequestId!: string;

  @ApiPropertyOptional({ example: "misfire" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  scenarioId?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 15000, example: 800 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(15000)
  rpm?: number;

  @ApiPropertyOptional({ example: "12.6 V" })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  batteryVoltage?: string;

  @ApiPropertyOptional({ minimum: -40, maximum: 215, example: 90 })
  @IsOptional()
  @IsInt()
  @Min(-40)
  @Max(215)
  coolantTempC?: number;

  @ApiProperty({ type: [DiagnosticCodeInputDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DiagnosticCodeInputDto)
  codes!: DiagnosticCodeInputDto[];

  @ApiPropertyOptional({ enum: StatusTone })
  @IsOptional()
  @IsEnum(StatusTone)
  statusOverride?: StatusTone;

  @ApiPropertyOptional({ type: LocalizedTextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  statusLabelOverride?: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  recommendationOverride?: LocalizedTextDto;
}

export class ImportRawDiagnosticScanDto {
  @ApiProperty({ example: "veh_drv1_elantra" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  vehicleId!: string;

  @ApiProperty({ example: "upl_1796770000_xy99" })
  @IsString()
  @MinLength(4)
  @MaxLength(120)
  clientRequestId!: string;

  @ApiProperty({ enum: ["json", "csv"] })
  @IsEnum(["json", "csv"])
  format!: "json" | "csv";

  @ApiProperty({ description: "Raw JSON or CSV file contents (max 256 KB)" })
  @IsString()
  @MinLength(2)
  @MaxLength(262_144)
  rawContent!: string;
}

export class UpdateDriverPreferencesDto {
  @ApiProperty({ enum: ["en", "ar"] })
  @IsEnum(["en", "ar"])
  preferredLocale!: "en" | "ar";

  @ApiProperty({ enum: DistanceUnit })
  @IsEnum(DistanceUnit)
  distanceUnit!: DistanceUnit;

  @ApiProperty()
  @IsBoolean()
  scanRemindersEnabled!: boolean;

  @ApiProperty()
  @IsBoolean()
  maintenanceAlertsEnabled!: boolean;

  @ApiProperty({ enum: ObdProtocolPreference })
  @IsEnum(ObdProtocolPreference)
  preferredObdProtocol!: ObdProtocolPreference;
}

export class CreateMaintenanceRecordDto {
  @ApiProperty({ example: "veh_drv1_elantra" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  vehicleId!: string;

  @ApiProperty({ example: "Synthetic Engine Oil 5W-30" })
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  title!: string;

  @ApiProperty({ example: "2026-12-09" })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "serviceDateIso must be formatted as YYYY-MM-DD.",
  })
  serviceDateIso!: string;

  @ApiProperty({ minimum: 0, maximum: 2500000, example: 65000 })
  @IsInt()
  @Min(0)
  @Max(2_500_000)
  mileageKm!: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000, example: 1850 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  costEgp?: number;

  @ApiPropertyOptional({ example: "Delta Precision Auto Care" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  workshopName?: string;

  @ApiPropertyOptional({ example: "Replaced filter and topped up coolant." })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateMaintenanceRecordDto extends PartialType(
  CreateMaintenanceRecordDto,
) {}

export class CreateMaintenanceReminderDto {
  @ApiProperty({ example: "veh_drv1_elantra" })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  vehicleId!: string;

  @ApiProperty({ example: "Spark Plug Inspection" })
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  title!: string;

  @ApiProperty({ enum: ReminderTriggerType })
  @IsEnum(ReminderTriggerType)
  triggerType!: ReminderTriggerType;

  @ApiPropertyOptional({ minimum: 0, maximum: 2500000, example: 75000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_500_000)
  targetMileageKm?: number;

  @ApiPropertyOptional({ example: "2027-03-01" })
  @IsOptional()
  @Matches(/^$|^\d{4}-\d{2}-\d{2}$/, {
    message: "dueDateIso must be formatted as YYYY-MM-DD.",
  })
  dueDateIso?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateMaintenanceReminderDto extends PartialType(
  CreateMaintenanceReminderDto,
) {
  @ApiPropertyOptional({ enum: ReminderStatus })
  @IsOptional()
  @IsEnum(ReminderStatus)
  status?: ReminderStatus;
}

export class AssistantHistoryMessageDto {
  @ApiProperty({ enum: ["user", "assistant"], example: "user" })
  @IsString()
  @IsIn(["user", "assistant"])
  role!: "user" | "assistant";

  @ApiProperty({ example: "My check engine light came on after idling." })
  @IsString()
  @MinLength(1)
  @MaxLength(1500)
  text!: string;
}

export class AskAssistantDto {
  @ApiProperty({
    example: "My scan showed P0300 on Mazda 3 Sedan — what should I check next?",
  })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @ApiProperty({ enum: ["en", "ar"], example: "en" })
  @IsString()
  @IsIn(["en", "ar"])
  locale!: "en" | "ar";

  @ApiPropertyOptional({ example: "scn_123456" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  scanId?: string;

  @ApiPropertyOptional({ type: [AssistantHistoryMessageDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => AssistantHistoryMessageDto)
  history?: AssistantHistoryMessageDto[];
}
