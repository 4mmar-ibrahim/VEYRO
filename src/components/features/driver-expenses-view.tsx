"use client";

import * as React from "react";
import Link from "next/link";
import { BarChart3, Download, Printer, Fuel, Pencil, Plus, ReceiptText, Trash2, Wallet } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { expenseCategories, expenseCsvCell, expenseService, parseExpenseAmount, type CustomExpenseCategory, type ExpenseCategory, type VehicleExpense } from "@/lib/data/expenses";
import { DataLayerError } from "@/lib/data/rules";
import { driverService } from "@/lib/data/services";
import type { Locale, VehicleWithLatestScan } from "@/types/veyro";

const presetCategories: Record<string, { en: string; ar: string }> = expenseCategories;
const emptyForm = { vehicleId: "", category: "fuel" as ExpenseCategory, title: "", amount: "", spentOn: "", notes: "" };
const selectClass = "h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm";
const panelClass = "min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] sm:p-6";

function cairoToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
}

export function DriverExpensesView({ locale }: { locale: Locale }) {
  const ar = locale === "ar";
  const t = (english: string, arabic: string) => ar ? arabic : english;
  const today = cairoToday();
  const monthStart = today.slice(0, 7) + "-01";
  const [rows, setRows] = React.useState<VehicleExpense[]>([]);
  const [vehicles, setVehicles] = React.useState<VehicleWithLatestScan[]>([]);
  const [activeVehicleId, setActiveVehicleId] = React.useState<string | null>(null);
  const [loadState, setLoadState] = React.useState<"loading" | "ready" | "error">("loading");
  const [vehicleFilter, setVehicleFilter] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [from, setFrom] = React.useState(monthStart);
  const [to, setTo] = React.useState(today);
  const [editor, setEditor] = React.useState<{ id?: string } | null>(null);
  const [form, setForm] = React.useState(emptyForm);
  const [removeTarget, setRemoveTarget] = React.useState<VehicleExpense | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");

  const [customCategories, setCustomCategories] = React.useState<CustomExpenseCategory[]>([]);
  const [categoryEditor, setCategoryEditor] = React.useState(false);
  const [categoryName, setCategoryName] = React.useState("");
  const [categoryError, setCategoryError] = React.useState("");
  const categories = [...Object.keys(presetCategories), ...customCategories.map((item) => item.id)];
  const categoryLabel = (category: string) => presetCategories[category]?.[locale] ??
    customCategories.find((item) => item.id === category)?.name ?? t("Other", "أخرى");

  async function addCategory(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setCategoryError("");
    try {
      const item = await expenseService.createCategory(categoryName);
      setCustomCategories((items) => [...items.filter(({ id }) => id !== item.id), item]);
      if (editor) setForm((value) => ({ ...value, category: item.id }));
      setCategoryName("");
      setCategoryEditor(false);
    } catch (cause) {
      setCategoryError(cause instanceof DataLayerError ? cause.localizedMessage[locale] : t("Could not save category.", "تعذر حفظ التصنيف."));
    } finally {
      setBusy(false);
    }
  }

  const load = React.useCallback(async () => {
    setLoadState("loading");
    try {
      const [expenses, workspace, custom] = await Promise.all([expenseService.list(), driverService.getWorkspace(), expenseService.categories()]);
      setCustomCategories(custom);
      setRows(expenses);
      setVehicles(workspace.vehicles);
      setActiveVehicleId(workspace.activeVehicleId ?? null);
      setLoadState("ready");
    } catch {
      setLoadState("error");
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const datesValid = !from || !to || from <= to;
  const filtered = datesValid ? rows.filter((row) =>
    (!from || row.spentOn >= from) &&
    (!to || row.spentOn <= to) &&
    (!categoryFilter || row.category === categoryFilter) &&
    (!vehicleFilter || (row.vehicleId ?? "archived") === vehicleFilter),
  ).sort((a, b) => b.spentOn.localeCompare(a.spentOn)) : [];
  const summary = filtered.reduce((result, row) => {
    result.total += row.amountPiastres;
    result.categories.set(row.category, (result.categories.get(row.category) ?? 0) + row.amountPiastres);
    const month = row.spentOn.slice(0, 7);
    result.months.set(month, (result.months.get(month) ?? 0) + row.amountPiastres);
    return result;
  }, { total: 0, categories: new Map<ExpenseCategory, number>(), months: new Map<string, number>() });
  const breakdown = [...summary.categories].sort((a, b) => b[1] - a[1]);
  const trend = [...summary.months].sort(([a], [b]) => a.localeCompare(b)).slice(-6);
  const maxMonth = Math.max(1, ...trend.map(([, amount]) => amount));
  const moneyFormat = new Intl.NumberFormat(ar ? "ar-EG" : "en-EG", { style: "currency", currency: "EGP" });
  const money = (amount: number) => moneyFormat.format(amount / 100);
  const monthLabel = (month: string) => new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"));

  function openEditor(row?: VehicleExpense) {
    setError("");
    setForm(row ? {
      vehicleId: row.vehicleId ?? "",
      category: row.category,
      title: row.title,
      amount: (row.amountPiastres / 100).toFixed(2),
      spentOn: row.spentOn,
      notes: row.notes,
    } : {
      ...emptyForm,
      vehicleId: vehicles.find((vehicle) => vehicle.id === vehicleFilter)?.id ?? activeVehicleId ?? vehicles[0]?.id ?? "",
      spentOn: today,
    });
    setEditor({ id: row?.id });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const amountPiastres = parseExpenseAmount(form.amount);
    if (!amountPiastres || !form.title.trim() || (!editor?.id && !form.vehicleId)) {
      setError(t("Choose a vehicle and enter a description and a valid amount.", "اختر العربية واكتب وصف ومبلغ صحيح."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await expenseService.save({
        vehicleId: form.vehicleId || undefined,
        category: form.category,
        title: form.title.trim(),
        amountPiastres,
        spentOn: form.spentOn,
        notes: form.notes.trim(),
      }, editor?.id);
      setRows((items) => [saved, ...items.filter((row) => row.id !== saved.id)]);
      setEditor(null);
      const hidden = Boolean(
        (from && saved.spentOn < from) || (to && saved.spentOn > to) ||
        (categoryFilter && saved.category !== categoryFilter) ||
        (vehicleFilter && (saved.vehicleId ?? "archived") !== vehicleFilter)
      );
      setNotice(hidden
        ? t("Expense saved outside the current filters.", "المصروف اتحفظ خارج الفلاتر الحالية.")
        : t("Expense saved.", "المصروف اتحفظ."));
    } catch (cause) {
      setError(cause instanceof DataLayerError ? cause.localizedMessage[locale] : t("Could not save the expense.", "تعذر حفظ المصروف."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removeTarget || busy) return;
    setBusy(true);
    setError("");
    try {
      await expenseService.remove(removeTarget.id);
      setRows((items) => items.filter((row) => row.id !== removeTarget.id));
      setRemoveTarget(null);
      setNotice(t("Expense deleted.", "تم حذف المصروف."));
    } catch (cause) {
      setError(cause instanceof DataLayerError ? cause.localizedMessage[locale] : t("Could not delete the expense.", "تعذر حذف المصروف."));
    } finally {
      setBusy(false);
    }
  }

  function downloadReport() {
    const report = [
      [t("Date", "التاريخ"), t("Vehicle", "العربية"), t("Category", "النوع"), t("Description", "الوصف"), t("Amount (EGP)", "المبلغ (جنيه مصري)"), t("Notes", "ملاحظات")],
      ...filtered.map((row) => [row.spentOn, row.vehicleLabel, categoryLabel(row.category), row.title, (row.amountPiastres / 100).toFixed(2), row.notes]),
      ["", "", "", t("Total", "الإجمالي"), (summary.total / 100).toFixed(2), ""],
    ].map((row) => row.map(expenseCsvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", report], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "veyro-expenses-" + today + ".csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (loadState === "loading") return <LoadingState rows={5} />;
  if (loadState === "error") return (
    <ErrorState title={t("Could not load expenses", "تعذر تحميل المصاريف")} description={t("Check your connection and try again.", "اتأكد من الاتصال وحاول تاني.")} retryLabel={t("Retry", "إعادة المحاولة")} onRetry={() => void load()} />
  );

  return (
    <>
    <div className="space-y-5 print-hidden">
      <header className="relative overflow-hidden rounded-3xl bg-[#142e50] p-5 text-white sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-3 inline-flex rounded-xl bg-white/12 p-2.5"><Wallet aria-hidden className="size-5" /></div>
            <h1 className="text-3xl font-bold tracking-tight">{t("Expenses", "المصاريف")}</h1>
            <p className="mt-2 text-sm text-slate-200">{t("Track what you spend on each vehicle.", "تابع كل اللي بتصرفه على عربياتك.")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {vehicles.length ? (
              <Button onClick={() => openEditor()}><Plus className="size-4" />{t("Add expense", "إضافة مصروف")}</Button>
            ) : (
              <Button asChild><Link href={"/" + locale + "/driver/vehicles/new"}>{t("Add a vehicle", "أضف عربية")}</Link></Button>
            )}
            <Button variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => { setCategoryError(""); setCategoryEditor(true); }}>
              <Plus className="size-4" />{t("Add new category", "إضافة تصنيف جديد")}
            </Button>
            <Button variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" disabled={!filtered.length} onClick={() => window.print()}>
              <Printer className="size-4" />{t("Print / Save PDF", "طباعة / حفظ PDF")}
            </Button>
            <Button variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" disabled={!filtered.length} onClick={downloadReport}>
              <Download className="size-4" />{t("Export CSV", "تصدير CSV")}
            </Button>
          </div>
        </div>
        <div className="mt-7 grid gap-2 border-t border-white/15 pt-5 min-[450px]:grid-cols-3 sm:gap-5">
          {[
            { label: t("Total spent", "إجمالي المصاريف"), value: money(summary.total), icon: Wallet },
            { label: t("Expenses recorded", "عدد المصاريف"), value: filtered.length.toLocaleString(ar ? "ar-EG" : "en-EG"), icon: ReceiptText },
            { label: t("Fuel spending", "مصاريف البنزين"), value: money(summary.categories.get("fuel") ?? 0), icon: Fuel },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="min-w-0 rounded-2xl bg-white/8 px-4 py-3">
              <p className="flex items-center gap-2 text-xs text-slate-200"><Icon className="size-4 shrink-0 text-cyan-200" aria-hidden />{label}</p>
              <p className="mt-2 break-words text-xl font-bold tabular-nums sm:text-2xl">{value}</p>
            </div>
          ))}
        </div>
      </header>

      <section className={panelClass} aria-label={t("Report filters", "فلاتر التقرير")}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className="min-w-0 space-y-1 text-sm font-semibold">
            <span>{t("Vehicle", "العربية")}</span>
            <select className={selectClass} value={vehicleFilter} onChange={(event) => setVehicleFilter(event.target.value)}>
              <option value="">{t("All vehicles", "كل العربيات")}</option>
              {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.nickname || vehicle.makeModel}</option>)}
              {rows.some((row) => !row.vehicleId) && <option value="archived">{t("Removed vehicles", "العربيات المحذوفة")}</option>}
            </select>
          </label>
          <label className="min-w-0 space-y-1 text-sm font-semibold">
            <span>{t("Category", "نوع المصروف")}</span>
            <select className={selectClass} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="">{t("All categories", "كل الأنواع")}</option>
              {categories.map((category) => <option key={category} value={category}>{categoryLabel(category)}</option>)}
            </select>
          </label>
          <label className="min-w-0 space-y-1 text-sm font-semibold">
            <span>{t("From", "من تاريخ")}</span><Input type="date" className="min-w-0" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="min-w-0 space-y-1 text-sm font-semibold">
            <span>{t("To", "إلى تاريخ")}</span><Input type="date" className="min-w-0" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => { setFrom(monthStart); setTo(today); }}>{t("This month", "الشهر ده")}</Button>
          <Button size="sm" variant="outline" onClick={() => { setFrom(""); setTo(""); }}>{t("All time", "كل الفترات")}</Button>
          {!datesValid && <p role="alert" className="text-sm text-[var(--status-critical-text)]">{t("End date must follow the start date.", "تاريخ النهاية لازم يكون بعد تاريخ البداية.")}</p>}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={panelClass}>
          <h2 className="text-lg font-bold">{t("Spending by category", "المصاريف حسب النوع")}</h2>
          {!breakdown.length && <p className="mt-3 text-sm text-[var(--text-muted)]">{t("No data for these filters.", "مفيش بيانات للفلاتر دي.")}</p>}
          <ul className="mt-4 space-y-3">
            {breakdown.map(([category, amount]) => {
              const share = Math.round(amount / summary.total * 100);
              return (
                <li key={category}>
                  <div className="mb-1 flex justify-between gap-2 text-sm"><span>{categoryLabel(category)}</span><strong>{money(amount)} <span className="font-normal text-[var(--text-muted)]">· {share}%</span></strong></div>
                  <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface-muted)]"><div className="h-full rounded-full bg-[var(--brand-primary)]" style={{ width: share + "%" }} /></div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={panelClass}>
          <h2 className="flex items-center gap-2 text-lg font-bold"><BarChart3 className="size-4" aria-hidden />{t("Monthly spending", "المصاريف بالشهر")}</h2>
          {!trend.length && <p className="mt-3 text-sm text-[var(--text-muted)]">{t("No data for these filters.", "مفيش بيانات للفلاتر دي.")}</p>}
          <ul className="mt-4 space-y-3">
            {trend.map(([month, amount]) => (
              <li key={month}>
                <div className="mb-1 flex justify-between gap-2 text-sm"><span>{monthLabel(month)}</span><strong>{money(amount)}</strong></div>
                <div aria-hidden className="h-2 overflow-hidden rounded-full bg-[var(--bg-surface-muted)]"><div className="h-full rounded-full bg-teal-500" style={{ width: amount / maxMonth * 100 + "%" }} /></div>
              </li>
            ))}
          </ul>
          {summary.months.size > 6 && <p className="mt-3 text-xs text-[var(--text-muted)]">{t("Showing the latest six months with expenses.", "عرض آخر ٦ شهور فيها مصاريف.")}</p>}
        </section>
      </div>

      <section className={panelClass}>
        <h2 className="mb-4 text-lg font-bold">{t("Expense history", "سجل المصاريف")}</h2>
        <p role="status" className="mb-2 text-sm text-[var(--brand-soft-text)]">{notice}</p>
        {!filtered.length ? <EmptyState title={t("No expenses in this period", "مفيش مصاريف في الفترة دي")} description={t("Add an expense or change the report filters.", "أضف مصروف أو غيّر فلاتر التقرير.")} /> : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filtered.map((row) => (
              <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{row.title}</p>
                  <p className="mt-1 break-words text-xs text-[var(--text-muted)]">{row.vehicleLabel} · {categoryLabel(row.category)} · <time dateTime={row.spentOn}>{row.spentOn}</time></p>
                  {row.notes && <p className="mt-1 break-words text-xs text-[var(--text-secondary)]">{row.notes}</p>}
                </div>
                <strong className="text-sm tabular-nums">{money(row.amountPiastres)}</strong>
                <div className="col-span-2 flex gap-1 sm:col-span-1">
                  <Button variant="ghost" size="icon" aria-label={t("Edit ", "تعديل ") + row.title} onClick={() => openEditor(row)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label={t("Delete ", "حذف ") + row.title} onClick={() => { setError(""); setRemoveTarget(row); }}><Trash2 className="size-4 text-[var(--status-critical-text)]" /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open && !busy) setEditor(null); }}>
        <DialogContent closeLabel={t("Close", "إغلاق")}>
          <DialogTitle>{editor?.id ? t("Edit expense", "تعديل المصروف") : t("Add expense", "إضافة مصروف")}</DialogTitle>
          <DialogDescription>{t("Record the amount paid in Egyptian pounds.", "سجّل المبلغ المدفوع بالجنيه المصري.")}</DialogDescription>
          <form onSubmit={(event) => void save(event)} className="mt-4 grid gap-3 text-sm">
            <label className="space-y-1"><span>{t("Vehicle", "العربية")}</span><select className={selectClass} value={form.vehicleId} required={!editor?.id} onChange={(event) => setForm({ ...form, vehicleId: event.target.value })}>
              <option value="" disabled>{editor?.id ? t("Previously assigned vehicle", "العربية المسجّلة قبل كده") : t("Choose a vehicle", "اختر عربية")}</option>
              {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.nickname || vehicle.makeModel}</option>)}
            </select></label>
            <label className="space-y-1"><span>{t("Category", "نوع المصروف")}</span><select className={selectClass} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as ExpenseCategory })}>
              {categories.map((category) => <option key={category} value={category}>{categoryLabel(category)}</option>)}
            </select></label>
            <Button type="button" variant="outline" size="sm" className="w-fit"
              onClick={() => { setCategoryError(""); setCategoryEditor(true); }}>
              <Plus className="size-4" />{t("Add new category", "إضافة تصنيف جديد")}
            </Button>
            <label className="space-y-1"><span>{t("Description", "الوصف")}</span><Input required maxLength={100} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder={t("e.g. Engine oil 5W-30", "مثال: جركن زيت 5W-30")} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="min-w-0 space-y-1"><span>{t("Amount (EGP)", "المبلغ بالجنيه")}</span><Input required inputMode="decimal" maxLength={12} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></label>
              <label className="min-w-0 space-y-1"><span>{t("Date", "التاريخ")}</span><Input required type="date" max={today} className="min-w-0" value={form.spentOn} onChange={(event) => setForm({ ...form, spentOn: event.target.value })} /></label>
            </div>
            <label className="space-y-1"><span>{t("Notes (optional)", "ملاحظات (اختياري)")}</span><textarea className="min-h-16 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2" maxLength={500} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
            {error && <p role="alert" className="text-[var(--status-critical-text)]">{error}</p>}
            <Button type="submit" disabled={busy}>{busy ? t("Saving…", "جاري الحفظ…") : t("Save expense", "حفظ المصروف")}</Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={Boolean(removeTarget)} onOpenChange={(open) => { if (!open && !busy) setRemoveTarget(null); }}
        title={t("Delete this expense?", "حذف المصروف ده؟")}
        description={error || removeTarget?.title || ""}
        confirmLabel={t("Delete expense", "حذف المصروف")}
        cancelLabel={t("Cancel", "إلغاء")}
        destructive isPending={busy} onConfirm={remove} />
      <Dialog open={categoryEditor} onOpenChange={(open) => { if (!busy) setCategoryEditor(open); }}>
        <DialogContent>
          <DialogTitle>{t("Add new category", "إضافة تصنيف جديد")}</DialogTitle>
          <DialogDescription>{t("Use this category in future expenses.", "استخدم التصنيف ده في المصاريف القادمة.")}</DialogDescription>
          <form onSubmit={(event) => void addCategory(event)} className="space-y-3">
            <label className="block space-y-1 text-sm font-semibold">
              <span>{t("Category name", "اسم التصنيف")}</span>
              <Input required maxLength={60} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} />
            </label>
            {categoryError && <p role="alert" className="text-sm text-[var(--status-critical-text)]">{categoryError}</p>}
            <Button disabled={busy} type="submit">{t("Save category", "حفظ التصنيف")}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
    <section className="print-only printable-report expense-print hidden" dir={ar ? "rtl" : "ltr"} lang={locale}>
      <h1 className="text-2xl font-bold">{t("VEYRO Vehicle Expense Report", "تقرير مصاريف العربيات · VEYRO")}</h1>
      <p>{t("Period", "الفترة")} · <bdi>{from || "—"}</bdi> – <bdi>{to || "—"}</bdi></p>
      <p className="mb-4">{t("Total spent", "الإجمالي")} <strong>{money(summary.total)}</strong> · {filtered.length} {t("entries", "مصروف")}</p>
      <h2 className="font-bold">{t("Category totals", "إجماليات التصنيفات")}</h2>
      <ul className="mb-4">{breakdown.map(([category, amount]) => <li key={category}>{categoryLabel(category)} · {money(amount)}</li>)}</ul>
      <table>
        <thead><tr>{[t("Date", "التاريخ"), t("Vehicle", "العربية"), t("Category", "التصنيف"), t("Description", "الوصف"), t("Amount", "المبلغ")].map((title) => <th scope="col" key={title}>{title}</th>)}</tr></thead>
        <tbody>{filtered.map((row) => <tr key={row.id}>
          <td><bdi>{row.spentOn}</bdi></td><td>{row.vehicleLabel}</td><td>{categoryLabel(row.category)}</td>
          <td>{row.title}{row.notes && <div>{row.notes}</div>}</td><td><bdi>{money(row.amountPiastres)}</bdi></td>
        </tr>)}</tbody>
      </table>
    </section>
    </>
  );
}
