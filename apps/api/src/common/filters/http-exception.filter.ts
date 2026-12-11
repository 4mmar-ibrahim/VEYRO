import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";

export interface ErrorEnvelope {
  statusCode: number;
  error: string;
  message: string;
  localizedMessage: {
    en: string;
    ar: string;
  };
  details?: unknown;
  path: string;
  timestamp: string;
}

const ARABIC_BY_STATUS: Record<number, string> = {
  400: "تعذر التحقق من صحة البيانات المرسلة.",
  401: "يلزم تسجيل الدخول بحساب نشط.",
  403: "ليست لديك صلاحية لتنفيذ هذا الإجراء.",
  404: "العنصر المطلوب غير موجود.",
  409: "تعارض مع حالة السجل الحالية أو قيمة مكررة.",
  429: "تم تجاوز الحد المسموح من المحاولات مؤقتاً. يرجى الانتظار والمحاولة مجدداً.",
  501: "هذه الميزة غير مفعلة في إعدادات البيئة الحالية.",
  502: "تعذر الحصول على استجابة صالحة من خدمة المساعد الذكي الخارجية.",
  503: "الخدمة أو قاعدة البيانات غير متاحة مؤقتاً.",
  504: "انتهت مهلة انتظار خدمة المساعد الذكي. يرجى إعادة المحاولة.",
  500: "حدث خطأ غير متوقع في الخادم.",
};

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = "INTERNAL_SERVER_ERROR";
    let message = "Unexpected server error";
    let customLocalizedEn: string | undefined;
    let customLocalizedAr: string | undefined;
    let details: unknown;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        message = body;
      } else if (body && typeof body === "object") {
        const record = body as Record<string, unknown>;
        if (typeof record.error === "string") {
          errorCode = record.error.toUpperCase().replace(/\s+/g, "_");
        } else {
          errorCode = HttpStatus[statusCode] ?? "HTTP_ERROR";
        }
        if (Array.isArray(record.message)) {
          message = "Validation failed";
          details = record.message;
        } else if (typeof record.message === "string") {
          message = record.message;
        }
        if (record.localizedMessage && typeof record.localizedMessage === "object") {
          const localized = record.localizedMessage as Record<string, unknown>;
          if (typeof localized.en === "string") customLocalizedEn = localized.en;
          if (typeof localized.ar === "string") customLocalizedAr = localized.ar;
          if (message === "Unexpected server error" && customLocalizedEn) message = customLocalizedEn;
        }
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") {
        statusCode = HttpStatus.CONFLICT;
        errorCode = "CONFLICT";
        message = "A record with this unique value already exists.";
      } else if (exception.code === "P2025") {
        statusCode = HttpStatus.NOT_FOUND;
        errorCode = "NOT_FOUND";
        message = "Requested record was not found.";
      } else {
        statusCode = HttpStatus.BAD_REQUEST;
        errorCode = "DATABASE_ERROR";
        message = "Database request failed.";
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.path} (${exception.name})`,
      );
    }

    const envelope: ErrorEnvelope = {
      statusCode,
      error: errorCode,
      message,
      localizedMessage: {
        en: customLocalizedEn ?? message,
        ar:
          customLocalizedAr ??
          ARABIC_BY_STATUS[statusCode] ??
          ARABIC_BY_STATUS[HttpStatus.INTERNAL_SERVER_ERROR]!,
      },
      ...(details !== undefined ? { details } : {}),
      path: request.path,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(envelope);
  }
}
