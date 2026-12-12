import { z } from "zod";
import { validAddressList, validHours, validWeekdays } from "./admin-access";

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  ADMIN_ACCESS_NETWORKS: z.string().trim().refine(validAddressList, "Use comma-separated IPs or CIDRs").optional(),
  ADMIN_ACCESS_COUNTRIES: z.string().trim().regex(/^(?:[A-Z]{2},)*[A-Z]{2}$/).optional(),
  ADMIN_ACCESS_HOURS: z.string().trim().refine(validHours, "Use HH:mm-HH:mm in Africa/Cairo").optional(),
  ADMIN_ACCESS_WEEKDAYS: z.string().trim().refine(validWeekdays, "Use comma-separated weekdays 1 (Monday) through 7").optional(),
  API_BIND_HOST: z.string().trim().min(1).optional(),
  API_PREFIX: z
    .string()
    .trim()
    .min(1)
    .default("api/v1")
    .transform((val) => val.replace(/^\/+|\/+$/g, "")),
  SWAGGER_PATH: z
    .string()
    .trim()
    .min(1)
    .default("api/docs")
    .transform((val) => val.replace(/^\/+|\/+$/g, "")),
  CORS_ORIGIN: z
    .string()
    .trim()
    .min(1)
    .default("http://localhost:3000,http://localhost:3005"),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, "DATABASE_URL is required")
    .refine(
      (val) =>
        val.startsWith("postgresql://") || val.startsWith("postgres://"),
      "DATABASE_URL must be a valid PostgreSQL connection string",
    ),
  JWT_SECRET: z
    .string()
    .trim()
    .min(16, "JWT_SECRET must be at least 16 characters"),
  GOOGLE_OAUTH_CLIENT_ID: z.string().trim().min(1).optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().trim().min(1).optional(),
  GOOGLE_OAUTH_REDIRECT_URI: z.string().url().optional(),
  VIN_ENCRYPTION_KEY: z
    .string()
    .trim()
    .min(32, "VIN_ENCRYPTION_KEY must be at least 32 characters"),
  JWT_EXPIRES_IN_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86400)
    .default(900),
  REFRESH_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  AUTH_COOKIE_SECURE: z.enum(["auto", "true", "false"]).default("auto"),
  AUTH_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  AUTH_RATE_LIMIT_TTL_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3600000)
    .default(60000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(500).default(20),
  PASSWORD_RESET_CHANNEL: z.enum(["none", "smtp", "sms"]).default("none"),
  PASSWORD_RESET_DELIVERY_URL: z.string().url().optional(),
  PASSWORD_RESET_DELIVERY_TOKEN: z.string().min(16).optional(),
  PASSWORD_RESET_WEB_ORIGIN: z.string().url().optional(),
  CHATBOT_API_URL: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
      (v) => v === undefined || /^https?:\/\/.+/.test(v),
      "CHATBOT_API_URL must be an http:// or https:// URL when provided",
    ),
  CHATBOT_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  CHATBOT_PROVIDER_MODE: z
    .enum(["veyro_rag", "openai_compatible"])
    .default("veyro_rag"),
  CHATBOT_AUTH_HEADER: z.string().trim().min(1).default("Authorization"),
  CHATBOT_AUTH_SCHEME: z.string().trim().default("Bearer"),
  CHATBOT_MODEL: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  CHATBOT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(12000),
  CHATBOT_RATE_LIMIT_TTL_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3600000)
    .default(60000),
  CHATBOT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(500).default(15),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const config = parsed.data;
  if (config.NODE_ENV === "production") {
    const secureOrigins = config.CORS_ORIGIN.split(",").every((value) => {
      const origin = value.trim();
      try {
        const url = new URL(origin);
        return url.protocol === "https:" && url.origin === origin;
      } catch {
        return false;
      }
    });
    if (!secureOrigins || config.AUTH_COOKIE_SECURE === "false") {
      throw new Error("Production requires HTTPS CORS origins and secure cookies.");
    }
    if (config.JWT_SECRET.length < 32 || /^replace-/i.test(config.JWT_SECRET) ||
        /^replace-/i.test(config.VIN_ENCRYPTION_KEY)) {
      throw new Error("Production requires non-default JWT and VIN secrets of at least 32 characters.");
    }
  }
  return config;
}
