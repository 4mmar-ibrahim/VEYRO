import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { type AppEnv, validateEnv } from "./config/env";
import { HealthModule } from "./health/health.module";
import { AdminModule } from "./modules/admin/admin.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { JwtAuthGuard } from "./modules/auth/guards/jwt-auth.guard";
import { AdminAccessGuard } from "./modules/auth/guards/admin-access.guard";
import { RolesGuard } from "./modules/auth/guards/roles.guard";
import { BookingsModule } from "./modules/bookings/bookings.module";
import { DriverModule } from "./modules/driver/driver.module";
import { ProviderModule } from "./modules/provider/provider.module";
import { PublicDirectoryModule } from "./modules/public-directory/public-directory.module";
import { PrismaModule } from "./prisma/prisma.module";
import { SupportModule } from "./modules/support/support.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: [".env", "../../.env"],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<AppEnv, true>) => ({
        throttlers: [
          {
            name: "auth",
            ttl: configService.get("AUTH_RATE_LIMIT_TTL_MS", { infer: true }),
            limit: configService.get("AUTH_RATE_LIMIT_MAX", { infer: true }),
          },
        ],
      }),
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    DriverModule,
    BookingsModule,
    ProviderModule,
    AdminModule,
    PublicDirectoryModule,
    AuditModule,
    SupportModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    { provide: APP_GUARD, useClass: AdminAccessGuard },
  ],
})
export class AppModule {}
