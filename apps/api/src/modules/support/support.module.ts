import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, Post, Query } from "@nestjs/common";
import { IsString, MaxLength, MinLength } from "class-validator";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { AdminAccess } from "../auth/guards/admin-access.guard";

const messageFields = { id: true, text: true, fromSupport: true, createdAt: true } satisfies Prisma.SupportMessageSelect;

class SupportMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;
}

function positiveInteger(value?: string) {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!/^\d{1,10}$/.test(value) || n < 1 || n > 2147483647) throw new BadRequestException("Invalid page.");
  return n;
}

function textOf(dto: SupportMessageDto) {
  const text = dto.text.trim();
  if (!text) throw new BadRequestException("Enter a message.");
  return text;
}

@Roles("driver")
@Controller("driver/support")
class DriverSupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("messages")
  async read(@CurrentUser() actor: AuthenticatedAccount, @Query("before") before?: string) {
    return readMessages(this.prisma, actor.id, before);
  }

  @Post("messages")
  async send(@CurrentUser() actor: AuthenticatedAccount, @Body() dto: SupportMessageDto) {
    const text = textOf(dto);
    return this.prisma.$transaction(async (tx) => {
      await tx.supportThread.upsert({
        where: { customerId: actor.id }, create: { customerId: actor.id }, update: { updatedAt: new Date() },
      });
      return tx.supportMessage.create({
        data: { customerId: actor.id, senderId: actor.id, fromSupport: false, text },
        select: messageFields,
      });
    });
  }
}

@Roles("admin", "owner")
@Controller("admin/support")
class AdminSupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("threads")
  async list(@Query("page") rawPage?: string, @Query("search") search?: string) {
    const page = positiveInteger(rawPage) ?? 1;
    if (page > 10000 || (search !== undefined && (typeof search !== "string" || search.length > 100))) {
      throw new BadRequestException("Invalid inbox filter.");
    }
    const query = search?.trim();
    const threads = await this.prisma.supportThread.findMany({
      where: query ? { customer: { OR: [
        { displayNameEn: { contains: query, mode: "insensitive" } },
        { displayNameAr: { contains: query, mode: "insensitive" } },
        { handle: { contains: query, mode: "insensitive" } },
      ] } } : undefined,
      orderBy: [{ updatedAt: "desc" }, { customerId: "asc" }],
      skip: (page - 1) * 30,
      take: 31,
      select: {
        customerId: true, updatedAt: true,
        customer: { select: { displayNameEn: true, displayNameAr: true, handle: true } },
        messages: { orderBy: { id: "desc" }, take: 1, select: messageFields },
      },
    });
    return { threads: threads.slice(0, 30), hasMore: threads.length > 30 };
  }

  @Get("threads/:customerId/messages")
  async read(@Param("customerId") customerId: string, @Query("before") before?: string) {
    if (!await this.prisma.supportThread.findUnique({ where: { customerId }, select: { customerId: true } })) {
      throw new NotFoundException("Support conversation not found.");
    }
    return readMessages(this.prisma, customerId, before);
  }

  @AdminAccess("admin:manage_support")
  @Post("threads/:customerId/messages")
  async send(@CurrentUser() actor: AuthenticatedAccount, @Param("customerId") customerId: string, @Body() dto: SupportMessageDto) {
    const text = textOf(dto);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supportThread.updateMany({ where: { customerId }, data: { updatedAt: new Date() } });
      if (!updated.count) throw new NotFoundException("Support conversation not found.");
      return tx.supportMessage.create({
        data: { customerId, senderId: actor.id, fromSupport: true, text },
        select: messageFields,
      });
    });
  }
}

async function readMessages(prisma: PrismaService, customerId: string, before?: string) {
  const cursor = positiveInteger(before);
  const messages = await prisma.supportMessage.findMany({
    where: { customerId, ...(cursor !== undefined ? { id: { lt: cursor } } : {}) },
    orderBy: { id: "desc" },
    take: 51,
    select: messageFields,
  });
  return { messages: messages.slice(0, 50).reverse(), hasOlder: messages.length > 50 };
}

@Module({ controllers: [DriverSupportController, AdminSupportController] })
export class SupportModule {}
