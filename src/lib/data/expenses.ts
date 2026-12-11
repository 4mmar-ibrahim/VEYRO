import { veyroHttpRequest } from "./http-client";
import { isApiMode } from "./repository-mode";
import { assertActorPermission, DataLayerError } from "./rules";
import { readDemoSession, readDemoStore, writeDemoStore } from "./store";

export const expenseCategories = {
  fuel: { en: "Fuel", ar: "بنزين ووقود" },
  oil: { en: "Oil & fluids", ar: "زيوت وسوائل" },
  maintenance: { en: "Maintenance", ar: "صيانة" },
  parts: { en: "Parts & accessories", ar: "قطع غيار وإكسسوارات" },
  parking: { en: "Parking & tolls", ar: "ركن ورسوم طرق" },
  insurance: { en: "Insurance & licensing", ar: "تأمين وترخيص" },
  other: { en: "Other", ar: "أخرى" },
} as const;

export type ExpenseCategory = keyof typeof expenseCategories;

export interface ExpenseInput {
  vehicleId?: string;
  category: ExpenseCategory;
  title: string;
  amountPiastres: number;
  spentOn: string;
  notes: string;
}

export interface VehicleExpense extends Omit<ExpenseInput, "vehicleId"> {
  id: string;
  vehicleId: string | null;
  vehicleLabel: string;
}

export interface DemoExpense extends VehicleExpense {
  ownerUserId: string;
}

function expenseActor() {
  const store = readDemoStore();
  const session = readDemoSession();
  const actor = store.users.find((user) => user.id === session?.userId) ?? null;
  assertActorPermission(actor, "driver:write_own");
  return { store, actor };
}

export const expenseService = {
  async list(): Promise<VehicleExpense[]> {
    if (isApiMode()) return veyroHttpRequest("/driver/expenses", { cache: "no-store" });
    const { store, actor } = expenseActor();
    return (store.expenses ?? [])
      .filter((row) => row.ownerUserId === actor.id)
      .map((row) => ({
        ...row,
        vehicleId: store.vehicles.some((vehicle) => vehicle.id === row.vehicleId) ? row.vehicleId : null,
      }));
  },

  async save(input: ExpenseInput, id?: string): Promise<VehicleExpense> {
    if (isApiMode()) {
      return veyroHttpRequest(id ? "/driver/expenses/" + encodeURIComponent(id) : "/driver/expenses", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(input),
      });
    }

    const { store, actor } = expenseActor();
    const rows = store.expenses ?? [];
    const previous = rows.find((row) => row.id === id && row.ownerUserId === actor.id);
    const vehicle = store.vehicles.find((row) => row.id === input.vehicleId && row.ownerUserId === actor.id);
    if ((input.vehicleId && !vehicle) || (id ? !previous : !vehicle)) {
      throw new DataLayerError("NOT_FOUND", {
        en: "The expense or vehicle could not be found.",
        ar: "المصروف أو العربية مش موجودين.",
      });
    }
    const entry = {
      ...input,
      id: id ?? crypto.randomUUID(),
      ownerUserId: actor.id,
      vehicleId: vehicle?.id ?? null,
      vehicleLabel: vehicle?.nickname || vehicle?.makeModel || previous?.vehicleLabel || "",
    };
    writeDemoStore({ ...store, expenses: [entry, ...rows.filter((row) => row.id !== id)] });
    return entry;
  },

  async remove(id: string) {
    if (isApiMode()) {
      await veyroHttpRequest("/driver/expenses/" + encodeURIComponent(id), { method: "DELETE" });
      return;
    }
    const { store, actor } = expenseActor();
    writeDemoStore({
      ...store,
      expenses: (store.expenses ?? []).filter((row) => row.id !== id || row.ownerUserId !== actor.id),
    });
  },
};

export function parseExpenseAmount(value: string): number | null {
  const normalized = value.trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16)).replace(/[٫,]/g, ".");
  const parts = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!parts) return null;
  const piastres = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  return piastres > 0 && piastres <= 100_000_000 ? piastres : null;
}

export function expenseCsvCell(value: string): string {
  const safe = /^[\s\uFEFF]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
