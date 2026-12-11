import { Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { GlobalHttpExceptionFilter } from "./common/filters/http-exception.filter";
import type { AppEnv } from "./config/env";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService<AppEnv, true>);
  const logger = new Logger("Bootstrap");

  const port = configService.get("PORT", { infer: true });
  const apiPrefix = configService.get("API_PREFIX", { infer: true });
  const swaggerPath = configService.get("SWAGGER_PATH", { infer: true });
  const corsOriginsRaw = configService.get("CORS_ORIGIN", { infer: true });

  const allowedOrigins = corsOriginsRaw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const production = configService.get("NODE_ENV", { infer: true }) === "production";
  const proxyHops = configService.get("API_TRUST_PROXY_HOPS", { infer: true });
  if (proxyHops > 0) app.set("trust proxy", proxyHops);
  app.disable("x-powered-by");
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    });
    if (req.path.startsWith("/" + apiPrefix + "/")) res.set("Cache-Control", "no-store");
    if (production && !req.secure) {
      res.status(426).json({ statusCode: 426, error: "HTTPS_REQUIRED" });
      return;
    }
    if (production) res.set("Strict-Transport-Security", "max-age=31536000");
    const origin = req.get("Origin");
    if (origin && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !allowedOrigins.includes(origin)) {
      res.status(403).json({ statusCode: 403, error: "ORIGIN_NOT_ALLOWED" });
      return;
    }
    next();
  });

  app.useBodyParser("json", { limit: "300kb" });
  app.use(cookieParser());

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-VEYRO-Client"],
  });

  app.setGlobalPrefix(apiPrefix);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle("VEYRO API")
    .setDescription(
      "VEYRO Stage 1 Backend Foundation — Accounts, Vehicles, OBD-II Diagnostics, Maintenance, Providers, Service Moderation, Knowledge & Audit.",
    )
    .setVersion("1.0.0")
    .addBearerAuth()
    .addTag("health", "API & PostgreSQL health checks")
    .addTag("auth", "Stage 2 authentication & sessions")
    .addTag("driver", "Stage 2 driver vehicles, scans, maintenance & bookings")
    .addTag("provider", "Stage 2 provider onboarding, profile & service drafts")
    .addTag("admin", "Stage 2 admin moderation, categories, knowledge & governance")
    .addTag("public", "Stage 2 published workshop directory")
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  if (configService.get("NODE_ENV", { infer: true }) !== "production") {
    SwaggerModule.setup(swaggerPath, app, document);
  }

  app.enableShutdownHooks();

  const bindHost = configService.get("API_BIND_HOST", { infer: true });
  if (bindHost) await app.listen(port, bindHost);
  else await app.listen(port);
  logger.log(
    `VEYRO API listening on http://localhost:${port}/${apiPrefix} (Swagger: http://localhost:${port}/${swaggerPath})`,
  );
}

void bootstrap();
