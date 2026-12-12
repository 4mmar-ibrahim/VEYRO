import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";

export class BookingScheduleDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledDateIso!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  scheduledTimeSlot!: string;
}

export class CreateBookingDto extends BookingScheduleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  vehicleId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  serviceId!: string;

  @IsOptional()
  @Matches(/^[a-zA-Z0-9_-]{8,100}$/)
  requestId?: string;

  @IsIn(["my_location", "workshop"])
  locationType!: "my_location" | "workshop";

  @IsString()
  @MaxLength(300)
  addressText!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  locationNotes?: string;

  @IsIn(["cash"])
  paymentMethod!: "cash";
}

export class CancelBookingDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class BookingStatusDto {
  @IsIn(["confirmed", "rejected", "on_the_way", "in_progress", "completed"])
  status!: "confirmed" | "rejected" | "on_the_way" | "in_progress" | "completed";
}

export class BookingRatingDto {
  @IsInt()
  @Min(1)
  @Max(5)
  stars!: number;

  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  tags!: string[];

  @IsString()
  @MaxLength(500)
  comment!: string;
}

export class BookingMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;
}

export class SavedAddressDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(300)
  addressLine!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
