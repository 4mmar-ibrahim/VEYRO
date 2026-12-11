import {
  Controller,
  Get,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { Public } from "../modules/auth/decorators/public.decorator";
import { PrismaService } from "../prisma/prisma.service";

class HealthResponseDto {
  @ApiProperty({ example: "ok" })
  status!: "ok" | "degraded";

  @ApiProperty({ example: "veyro-api" })
  service!: string;

  @ApiProperty({ example: "v1" })
  version!: string;

  @ApiProperty({
    example: { status: "up", latencyMs: 3 },
  })
  database!: {
    status: "up" | "down";
    latencyMs: number;
  };

  @ApiProperty({ example: "2026-12-09T00:00:00.000Z" })
  timestamp!: string;
}

@ApiTags("health")
@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: "Check API and PostgreSQL readiness" })
  @ApiOkResponse({ type: HealthResponseDto })
  @ApiServiceUnavailableResponse({
    description: "Database connection is currently unavailable",
  })
  async check(): Promise<HealthResponseDto> {
    const db = await this.prisma.ping();
    const payload: HealthResponseDto = {
      status: db.connected ? "ok" : "degraded",
      service: "veyro-api",
      version: "v1",
      database: {
        status: db.connected ? "up" : "down",
        latencyMs: db.latencyMs,
      },
      timestamp: new Date().toISOString(),
    };

    if (!db.connected) {
      throw new ServiceUnavailableException(
        "Database connectivity check failed.",
      );
    }

    return payload;
  }
}
