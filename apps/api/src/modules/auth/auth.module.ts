import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AppEnv } from "../../config/env";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthThrottlerGuard } from "./guards/auth-throttler.guard";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { RolesGuard } from "./guards/roles.guard";
import { AUTH_JWT_SERVICE } from "./jwt-service.token";

@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: AUTH_JWT_SERVICE,
      inject: [ConfigService],
      useFactory: async (configService: ConfigService<AppEnv, true>) => {
        const { JwtService } = await import("@nestjs/jwt");
        return new JwtService({
          secret: configService.get("JWT_SECRET", { infer: true }),
          signOptions: {
            expiresIn: configService.get("JWT_EXPIRES_IN_SECONDS", { infer: true }),
          },
        });
      },
    },
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    AuthThrottlerGuard,
  ],
  exports: [AUTH_JWT_SERVICE, AuthService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
