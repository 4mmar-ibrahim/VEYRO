"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { bookingStatusLabel } from "@/lib/data/booking-status";
import { consumerBookingService } from "@/lib/data/consumer-services";
import { DataLayerError } from "@/lib/data/rules";
import type { ConsumerBookingRecord, ConsumerBookingStatus, Locale } from "@/types/veyro";

const actions: Partial<Record<ConsumerBookingStatus, Exclude<ConsumerBookingStatus, "cancelled">[]>> = {
  pending: ["confirmed", "rejected"],
  confirmed: ["on_the_way", "in_progress"],
  on_the_way: ["in_progress"],
  in_progress: ["completed"],
};

export function AdminBookingsView({ locale }: { locale: Locale }) {
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const [rows, setRows] = React.useState<ConsumerBookingRecord[] | null>(null);
  const [loadError, setLoadError] = React.useState(false);
  const [actionError, setActionError] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    setLoadError(false);
    try { setRows(await consumerBookingService.listForAdministration()); }
    catch { setLoadError(true); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  async function update(id: string, next: Exclude<ConsumerBookingStatus, "cancelled">) {
    if (busyId) return;
    setBusyId(id);
    setActionError("");
    try {
      const saved = await consumerBookingService.updateStatusByProvider(id, next);
      setRows((current) => current?.map((item) => item.id === id ? saved : item) ?? null);
    } catch (error) {
      setActionError(error instanceof DataLayerError ? error.localizedMessage[locale] : t("Could not update booking.", "تعذر تحديث الحجز."));
    } finally { setBusyId(null); }
  }

  if (loadError) return <ErrorState title={t("Could not load bookings", "تعذر تحميل الحجوزات")} description={t("Try again.", "جرّب مرة تانية.")} retryLabel={t("Retry", "إعادة المحاولة")} onRetry={() => void load()} />;
  if (!rows) return <LoadingState rows={4} />;
  const normalized = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!status || row.status === status) &&
    [row.bookingNumber, row.serviceTitle[locale], row.mechanicName[locale], row.driverName?.[locale]].some((value) => value?.toLowerCase().includes(normalized)));
  const statuses = [...new Set(rows.map((row) => row.status))];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-extrabold">{t("Bookings", "الحجوزات")}</h1>
        <Button variant="outline" onClick={() => void load()}>{t("Refresh", "تحديث")}</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-semibold"><span>{t("Search bookings", "ابحث في الحجوزات")}</span><Input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="space-y-1 text-sm font-semibold"><span>{t("Status", "الحالة")}</span>
          <select className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{t("All statuses", "كل الحالات")}</option>
            {statuses.map((item) => <option key={item} value={item}>{bookingStatusLabel(item, locale)}</option>)}
          </select>
        </label>
      </div>
      {actionError && <p role="alert" className="text-[var(--status-critical-text)]">{actionError}</p>}
      {filtered.length ? <div className="grid gap-3 md:grid-cols-2">
        {filtered.map((row) => <article key={row.id} className="min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-bold"><bdi>{row.bookingNumber}</bdi></p>
            <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand-soft-text)]">{bookingStatusLabel(row.status, locale)}</span>
          </div>
          <h2 className="font-extrabold">{row.serviceTitle[locale]}</h2>
          <dl className="grid gap-2 break-words text-sm sm:grid-cols-2">
            <div><dt className="text-[var(--text-muted)]">{t("Workshop", "الورشة")}</dt><dd>{row.mechanicName[locale]}</dd></div>
            <div><dt className="text-[var(--text-muted)]">{t("Driver and vehicle", "السائق والعربية")}</dt><dd>{[row.driverName?.[locale], row.vehicleLabel].filter(Boolean).join(" · ")}</dd></div>
            <div><dt className="text-[var(--text-muted)]">{t("Scheduled for", "ميعاد الحجز")}</dt><dd><bdi>{row.scheduledDateIso} · {row.scheduledTimeSlot}</bdi></dd></div>
            <div><dt className="text-[var(--text-muted)]">{t("Address and notes", "العنوان والملاحظات")}</dt><dd>{row.addressText}{row.locationNotes && <p>{row.locationNotes}</p>}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            {(actions[row.status] ?? []).map((next) => <Button key={next} type="button" size="sm" variant="outline" disabled={busyId !== null} onClick={() => void update(row.id, next)}>{bookingStatusLabel(next, locale)}</Button>)}
          </div>
        </article>)}
      </div> : <EmptyState title={t("No matching bookings", "مفيش حجوزات مطابقة")} description={t("Change the filters to see other bookings.", "غيّر الفلاتر لعرض حجوزات تانية.")} />}
    </div>
  );
}
