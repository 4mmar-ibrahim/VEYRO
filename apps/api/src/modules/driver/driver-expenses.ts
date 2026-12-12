import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, Post, Put } from "@nestjs/common";
import { ExpenseCategory, type VehicleExpense } from "@prisma/client";
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from "class-validator";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";

class ExpenseInput {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  customCategoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  vehicleId?: string;

  @IsEnum(ExpenseCategory)
  category!: ExpenseCategory;

  @IsString()
  @MaxLength(100)
  title!: string;

  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountPiastres!: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  spentOn!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

class CategoryInput {
  @IsString()
  @MaxLength(60)
  name!: string;
}

function expenseData(input: ExpenseInput) {
  const spentOn = new Date(input.spentOn + "T00:00:00Z");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  if (!Number.isFinite(spentOn.getTime()) || spentOn.toISOString().slice(0, 10) !== input.spentOn || input.spentOn > today || !input.title.trim()) {
    throw new BadRequestException({
      error: "INVALID_EXPENSE",
      localizedMessage: {
        en: "Enter a description and a valid expense date up to today.",
        ar: "اكتب وصفًا واختر تاريخ مصروف صحيحًا حتى اليوم.",
      },
    });
  }
  return {
    category: input.category,
    title: input.title.trim(),
    amountPiastres: input.amountPiastres,
    spentOn,
    notes: input.notes?.trim() || null,
  };
}

function mapExpense(expense: VehicleExpense) {
  return {
    id: expense.id,
    vehicleId: expense.vehicleId,
    vehicleLabel: expense.vehicleLabel,
    category: expense.customCategoryId ?? expense.category,
    title: expense.title,
    amountPiastres: expense.amountPiastres,
    spentOn: expense.spentOn.toISOString().slice(0, 10),
    notes: expense.notes ?? "",
  };
}

@Injectable()
export class DriverExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  listCategories(ownerUserId: string) {
    return this.prisma.customExpenseCategory.findMany({
      where: { ownerUserId }, orderBy: { name: "asc" }, select: { id: true, name: true },
    });
  }

  createCategory(ownerUserId: string, input: CategoryInput) {
    const name = input.name.normalize("NFKC").trim().replace(/\s+/gu, " ");
    if (!name || name.length > 60) throw new BadRequestException("Enter a category name.");
    const normalizedName = name.toLowerCase();
    const defaults = ["gasoline", "بنزين", "engine oil", "زيت", "jerrycan", "جيركن",
      "car wash", "غسيل عربية", "maintenance", "صيانة", "parts & accessories", "قطع غيار وإكسسوارات",
      "parking & tolls", "ركن ورسوم طرق", "insurance & licensing", "تأمين وترخيص", "other", "أخرى"];
    if (defaults.includes(normalizedName)) throw new BadRequestException("This category already exists.");
    return this.prisma.customExpenseCategory.upsert({
      where: { ownerUserId_normalizedName: { ownerUserId, normalizedName } },
      create: { ownerUserId, name, normalizedName },
      update: {},
      select: { id: true, name: true },
    });
  }

  async list(ownerUserId: string) {
    const rows = await this.prisma.vehicleExpense.findMany({
      where: { ownerUserId },
      orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
    });
    return rows.map(mapExpense);
  }

  async save(ownerUserId: string, input: ExpenseInput, id?: string) {
    const data = expenseData(input);
    return this.prisma.$transaction(async (db) => {
      if (input.customCategoryId && !await db.customExpenseCategory.findFirst({
        where: { id: input.customCategoryId, ownerUserId }, select: { id: true },
      })) throw new NotFoundException("Expense category not found.");
      const expense = { ...data, customCategoryId: input.customCategoryId ?? null };
      const vehicle = input.vehicleId
        ? await db.vehicle.findFirst({
            where: { id: input.vehicleId, ownerUserId },
            select: { id: true, makeModel: true, nickname: true },
          })
        : null;
      if ((input.vehicleId || !id) && !vehicle) {
        throw new NotFoundException({
          error: "VEHICLE_NOT_FOUND",
          localizedMessage: { en: "Choose a vehicle from your garage.", ar: "اختر عربية من الجراج الخاص بك." },
        });
      }
      const assignment = vehicle ? {
        vehicleId: vehicle.id,
        vehicleLabel: vehicle.nickname || vehicle.makeModel,
      } : undefined;
      if (id) {
        const changed = await db.vehicleExpense.updateMany({
          where: { id, ownerUserId },
          data: { ...expense, ...assignment },
        });
        if (!changed.count) throw new NotFoundException("Expense not found.");
        return mapExpense(await db.vehicleExpense.findUniqueOrThrow({ where: { id } }));
      }
      if (!assignment) throw new NotFoundException("Vehicle not found.");
      return mapExpense(await db.vehicleExpense.create({
        data: { ...expense, ...assignment, ownerUserId },
      }));
    });
  }

  async remove(ownerUserId: string, id: string) {
    const deleted = await this.prisma.vehicleExpense.deleteMany({ where: { id, ownerUserId } });
    if (!deleted.count) throw new NotFoundException("Expense not found.");
    return { ok: true };
  }
}

@Roles("driver")
@Controller("driver/expenses")
export class DriverExpensesController {
  constructor(private readonly expenses: DriverExpensesService) {}

  @Get("categories")
  categories(@CurrentUser() actor: AuthenticatedAccount) {
    return this.expenses.listCategories(actor.id);
  }

  @Post("categories")
  createCategory(@CurrentUser() actor: AuthenticatedAccount, @Body() input: CategoryInput) {
    return this.expenses.createCategory(actor.id, input);
  }

  @Get()
  list(@CurrentUser() actor: AuthenticatedAccount) {
    return this.expenses.list(actor.id);
  }

  @Post()
  create(@CurrentUser() actor: AuthenticatedAccount, @Body() input: ExpenseInput) {
    return this.expenses.save(actor.id, input);
  }

  @Put(":id")
  update(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string, @Body() input: ExpenseInput) {
    return this.expenses.save(actor.id, input, id);
  }

  @Delete(":id")
  remove(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string) {
    return this.expenses.remove(actor.id, id);
  }
}
