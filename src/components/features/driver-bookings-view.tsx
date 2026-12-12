"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck2,
  CalendarClock,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Plus,
  Receipt,
  Star,
  User,
  Wrench,
  XCircle,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { consumerBookingService } from "@/lib/data/consumer-services";
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import type { ConsumerBookingRecord, Locale } from "@/types/veyro";

interface DriverBookingsViewProps {
  locale: Locale;
}

const CANCEL_REASONS_EN = [
  "Schedule changed",
  "Found another mechanic",
  "Booked by mistake",
  "Wait time too long",
];

const CANCEL_REASONS_AR = [
  "تغير موعدي",
  "وجدت ميكانيكي آخر",
  "تم الحجز بالخطأ",
  "مدة الانتظار طويلة",
];

const RATING_TAGS_EN = ["On time", "Fair price", "Clean work", "Friendly"];
const RATING_TAGS_AR = ["في الموعد", "سعر مناسب", "عمل متقن", "تعامل راقٍ"];

export function DriverBookingsView({ locale }: DriverBookingsViewProps) {
  const router = useRouter();
  const { notify } = useFeedback();
  const isAr = locale === "ar";

  const [saving, setSaving] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [bookings, setBookings] = React.useState<ConsumerBookingRecord[]>([]);
  const [tab, setTab] = React.useState<"upcoming" | "completed" | "cancelled">(
    "upcoming",
  );

  // Cancel Dialog
  const [cancelTarget, setCancelTarget] =
    React.useState<ConsumerBookingRecord | null>(null);
  const [cancelReason, setCancelReason] = React.useState(
    (isAr ? CANCEL_REASONS_AR[0] : CANCEL_REASONS_EN[0]) ?? "Schedule changed",
  );

  // Reschedule Dialog
  const [rescheduleTarget, setRescheduleTarget] =
    React.useState<ConsumerBookingRecord | null>(null);
  const [newDateIso, setNewDateIso] = React.useState("2026-12-10");
  const [newSlot, setNewSlot] = React.useState("12:00 PM");

  // Rate Service Dialog
  const [rateTarget, setRateTarget] =
    React.useState<ConsumerBookingRecord | null>(null);
  const [stars, setStars] = React.useState(5);
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [reviewComment, setReviewComment] = React.useState("");

  const loadBookings = React.useCallback(async () => {
    setLoadError(null);
    const list = await consumerBookingService.listForCurrentDriver();
    setBookings(list);
  }, []);

  React.useEffect(() => {
    let active = true;
    void loadBookings()
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : isAr
              ? "تعذر تحميل الحجوزات حالياً."
              : "Failed to load bookings.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAr, loadBookings, locale]);

  const upcomingList = bookings.filter(
    (b) =>
      b.status === "pending" || b.status === "confirmed" ||
      b.status === "on_the_way" ||
      b.status === "in_progress",
  );
  const completedList = bookings.filter((b) => b.status === "completed");
  const cancelledList = bookings.filter((b) => b.status === "cancelled" || b.status === "rejected");

  const activeList =
    tab === "upcoming"
      ? upcomingList
      : tab === "completed"
        ? completedList
        : cancelledList;

  async function saveBookingAction(action: () => Promise<unknown>, onSuccess: () => void, successTitle: string) {
    if (saving) return;
    setSaving(true);
    try {
      await action();
      onSuccess();
      await loadBookings();
      notify({ tone: "success", title: successTitle });
    } catch (error) {
      notify({
        tone: "error",
        title: isAr ? "تعذر تحديث الحجز" : "Could not update the booking",
        description: error instanceof DataLayerError ? error.localizedMessage[locale] : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  function handleConfirmCancel() {
    if (!cancelTarget) return;
    return saveBookingAction(
      () => consumerBookingService.cancelBooking(cancelTarget.id, cancelReason),
      () => setCancelTarget(null),
      isAr ? "تم إلغاء الحجز" : "Booking cancelled",
    );
  }

  function handleConfirmReschedule() {
    if (!rescheduleTarget) return;
    return saveBookingAction(
      () => consumerBookingService.rescheduleBooking(rescheduleTarget.id, newDateIso, newSlot),
      () => setRescheduleTarget(null),
      isAr ? "تم تعديل موعد الحجز" : "Booking rescheduled",
    );
  }

  function handleConfirmRating() {
    if (!rateTarget) return;
    return saveBookingAction(
      () => consumerBookingService.submitRating(rateTarget.id, stars, selectedTags, reviewComment),
      () => { setRateTarget(null); setSelectedTags([]); setReviewComment(""); },
      isAr ? "شكراً لتقييمك!" : "Thank you for your review!",
    );
  }

  if (loading) {
    return <LoadingState rows={4} />;
  }

  if (loadError) {
    return (
      <ErrorState
        title={isAr ? "تعذر تحميل الحجوزات" : "Could not load bookings"}
        description={loadError}
        onRetry={() => {
          setLoading(true);
          void loadBookings()
            .catch((err) => {
              setLoadError(
                err instanceof DataLayerError
                  ? err.localizedMessage[locale]
                  : isAr
                    ? "تعذر تحميل الحجوزات حالياً."
                    : "Failed to load bookings.",
              );
            })
            .finally(() => setLoading(false));
        }}
        retryLabel={isAr ? "إعادة المحاولة" : "Retry"}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Unified Header */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-xs)]">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            {isAr ? "حجوزاتي" : "My bookings"}
          </h1>
          <p className="truncate text-xs text-[var(--text-muted)] sm:text-sm">
            {isAr
              ? "مواعيد الصيانة النشطة والفواتير السابقة"
              : "Active visits, receipts, and ratings"}
          </p>
        </div>
        <Button
          asChild
          className="h-9 shrink-0 rounded-xl px-3.5 text-xs font-bold shadow-[var(--shadow-sm)] sm:h-10 sm:px-4 sm:text-sm"
        >
          <Link href={`/${locale}/driver/bookings/new`}>
            <Plus className="size-4" />
            <span>{isAr ? "حجز جديد" : "New booking"}</span>
          </Link>
        </Button>
      </div>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/85 p-1">
        {[
          {
            id: "upcoming" as const,
            label: isAr
              ? `القادمة (${upcomingList.length})`
              : `Upcoming (${upcomingList.length})`,
          },
          {
            id: "completed" as const,
            label: isAr
              ? `المكتملة (${completedList.length})`
              : `Completed (${completedList.length})`,
          },
          {
            id: "cancelled" as const,
            label: isAr
              ? `الملغاة والمرفوضة (${cancelledList.length})`
              : `Cancelled / rejected (${cancelledList.length})`,
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`cursor-pointer rounded-xl py-2 text-xs font-bold transition-all sm:text-sm ${
              tab === item.id
                ? "bg-[var(--brand-primary)] text-white shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Booking Cards */}
      {activeList.length === 0 ? (
        <EmptyState
          title={
            tab === "cancelled"
              ? isAr
                ? "لا توجد حجوزات ملغاة أو مرفوضة"
                : "No cancelled or rejected bookings"
              : isAr
                ? "لا توجد حجوزات هنا حالياً"
                : "No bookings in this tab"
          }
          description={
            isAr
              ? "احجز خدمة صيانة أو فحص لسيارتك في دقائق."
              : "Schedule a mobile mechanic or workshop visit in minutes."
          }
          action={
            <Button
              type="button"
              onClick={() => router.push(`/${locale}/driver/bookings/new`)}
            >
              {isAr ? "احجز خدمة" : "Book a service"}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {activeList.map((bkg) => (
            <div
              key={bkg.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--brand-soft-border)] sm:p-4"
            >
              <div className="space-y-2.5">
                {/* Top Card Row: Icon + Service Title + Booking # + StatusChip */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`relative flex size-10 shrink-0 items-center justify-center rounded-xl border ${
                        bkg.status === "completed"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : bkg.status === "cancelled"
                            ? "border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                            : "border-blue-200 bg-blue-50 text-[var(--brand-primary)] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                      }`}
                    >
                      {bkg.status === "on_the_way" ? (
                        <Navigation className="size-4.5" />
                      ) : bkg.status === "completed" ? (
                        <CheckCircle2 className="size-4.5" />
                      ) : bkg.status === "cancelled" ? (
                        <XCircle className="size-4.5" />
                      ) : (
                        <Wrench className="size-4.5" />
                      )}
                      {bkg.status === "on_the_way" ? (
                        <span className="absolute -end-1 -top-1 size-2.5 rounded-full border-2 border-[var(--bg-surface)] bg-emerald-500" />
                      ) : null}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          dir="ltr"
                          className="rounded-md bg-[var(--brand-soft)]/70 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[var(--brand-soft-text)]"
                        >
                          {bkg.bookingNumber}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                          <MapPin className="size-2.5 shrink-0" />
                          <span>
                            {bkg.locationType === "my_location"
                              ? isAr
                                ? "في موقعي"
                                : "Mobile"
                              : isAr
                                ? "في المركز"
                                : "Workshop"}
                          </span>
                        </span>
                      </div>
                      <h2 className="mt-0.5 truncate text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                        {bkg.serviceTitle[locale]}
                      </h2>
                    </div>
                  </div>

                  <StatusChip
                    tone={
                      bkg.status === "completed"
                        ? "healthy"
                        : bkg.status === "cancelled"
                          ? "critical"
                          : "info"
                    }
                  >
                    {bkg.status === "pending" ? (isAr ? "قيد الانتظار" : "Pending") : bkg.status === "rejected" ? (isAr ? "مرفوض" : "Rejected") : bkg.status === "confirmed"
                      ? isAr
                        ? "مؤكد"
                        : "Confirmed"
                      : bkg.status === "on_the_way"
                        ? isAr
                          ? `في الطريق${bkg.etaMinutes == null ? "" : " · " + bkg.etaMinutes + " د"}`
                          : `On the way${bkg.etaMinutes == null ? "" : " · " + bkg.etaMinutes + "m"}`
                        : bkg.status === "in_progress"
                          ? isAr
                            ? "قيد العمل"
                            : "In progress"
                          : bkg.status === "completed"
                            ? isAr
                              ? "مكتمل"
                              : "Completed"
                            : isAr
                              ? "ملغي"
                              : "Cancelled"}
                  </StatusChip>
                </div>

                {/* Compact Structured Metadata Panel */}
                <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)]/75 bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="inline-flex min-w-0 items-center gap-1 font-semibold">
                      <Car className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                      <span className="truncate">{bkg.vehicleLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--text-primary)]">
                      <User className="size-3 shrink-0 text-[var(--text-muted)]" />
                      <span>{bkg.mechanicName[locale]}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/60 pt-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                      <Clock className="size-3 shrink-0" />
                      <span dir="ltr">
                        {bkg.scheduledDateIso} · {bkg.scheduledTimeSlot}
                      </span>
                    </span>
                    <span className="text-xs font-extrabold text-[var(--brand-primary)]">
                      {isAr ? `${bkg.totalEgp} ج.م` : `${bkg.totalEgp} EGP`}
                    </span>
                  </div>
                </div>

                {bkg.ratingStars ? (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    <span>
                      {bkg.ratingStars}/5 ·{" "}
                      {isAr ? "تم التقييم" : "Reviewed"}
                    </span>
                  </div>
                ) : null}

                {bkg.status === "cancelled" && bkg.cancelReason ? (
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {isAr ? "السبب:" : "Reason:"} {bkg.cancelReason}
                  </p>
                ) : null}
              </div>

              {/* Slim Compact Actions Bar */}
              <div className="border-t border-[var(--border-subtle)]/60 pt-2.5">
                {tab === "upcoming" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      asChild
                      size="sm"
                      className="h-9 flex-1 rounded-xl text-xs font-bold"
                    >
                      <Link href={`/${locale}/driver/bookings/${bkg.id}`}>
                        <CalendarCheck2 className="size-3.5" />
                        <span>{isAr ? "تتبع الخدمة" : "Track"}</span>
                      </Link>
                    </Button>
                    {(!isApiMode() || bkg.status === "confirmed" || bkg.status === "pending") && <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setRescheduleTarget(bkg);
                        setNewDateIso(bkg.scheduledDateIso);
                        setNewSlot(bkg.scheduledTimeSlot);
                      }}
                      className="h-9 rounded-xl px-3 text-xs font-bold"
                    >
                      <CalendarClock className="size-3.5" />
                      <span>{isAr ? "تعديل" : "Reschedule"}</span>
                    </Button>}
                    {(!isApiMode() || bkg.status !== "in_progress") && <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setCancelTarget(bkg)}
                      className="h-9 rounded-xl border border-[var(--status-critical-border)]/60 px-3 text-xs font-bold text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)]"
                    >
                      <XCircle className="size-3.5" />
                      <span>{isAr ? "إلغاء" : "Cancel"}</span>
                    </Button>}
                  </div>
                ) : null}

                {tab === "completed" ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="h-9 flex-1 rounded-xl text-xs font-bold"
                    >
                      <Link href={`/${locale}/driver/bookings/${bkg.id}`}>
                        <Receipt className="size-3.5" />
                        <span>{isAr ? "الفاتورة" : "Receipt"}</span>
                      </Link>
                    </Button>
                    {!bkg.ratingStars ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setRateTarget(bkg);
                          setStars(5);
                        }}
                        className="h-9 flex-1 rounded-xl text-xs font-bold"
                      >
                        <Star className="size-3.5" />
                        <span>{isAr ? "تقييم" : "Rate"}</span>
                      </Button>
                    ) : null}
                    <Button
                      asChild
                      size="sm"
                      variant="secondary"
                      className="h-9 flex-1 rounded-xl text-xs font-bold"
                    >
                      <Link
                        href={`/${locale}/driver/bookings/new?serviceId=${bkg.serviceId}&mechanicId=${bkg.mechanicId}&vehicleId=${bkg.vehicleId}`}
                      >
                        <Wrench className="size-3.5" />
                        <span>{isAr ? "إعادة حجز" : "Book again"}</span>
                      </Link>
                    </Button>
                  </div>
                ) : null}

                {tab === "cancelled" ? (
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="h-9 w-full rounded-xl text-xs font-bold"
                  >
                    <Link
                      href={`/${locale}/driver/bookings/new?serviceId=${bkg.serviceId}`}
                    >
                      <Wrench className="size-3.5" />
                      <span>{isAr ? "إعادة الحجز" : "Book again"}</span>
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CANCEL BOOKING DIALOG */}
      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(o) => !o && setCancelTarget(null)}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "إلغاء الحجز" : "Cancel booking"}
            </DialogTitle>
            <DialogDescription>
              {isAr
                ? "اختر سبب الإلغاء لتأكيد إغلاق الطلب"
                : "Please share why you are cancelling this visit"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5">
            {(isAr ? CANCEL_REASONS_AR : CANCEL_REASONS_EN).map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => setCancelReason(reason)}
                className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-sm font-semibold ${
                  cancelReason === reason
                    ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                    : "border-[var(--border-subtle)]"
                }`}
              >
                <span>{reason}</span>
                {cancelReason === reason ? (
                  <CheckCircle2 className="size-4 text-[var(--brand-primary)]" />
                ) : null}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="destructive"
            disabled={saving}
            onClick={() => void handleConfirmCancel()}
            className="h-11 w-full rounded-2xl font-bold"
          >
            {isAr ? "تأكيد الإلغاء" : "Confirm cancellation"}
          </Button>
        </DialogContent>
      </Dialog>

      {/* RESCHEDULE DIALOG */}
      <Dialog
        open={Boolean(rescheduleTarget)}
        onOpenChange={(o) => !o && setRescheduleTarget(null)}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "تعديل موعد الحجز" : "Reschedule booking"}
            </DialogTitle>
            <DialogDescription>
              {rescheduleTarget?.bookingNumber} ·{" "}
              {rescheduleTarget?.serviceTitle[locale]}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              type="date"
              value={newDateIso}
              onChange={(e) => setNewDateIso(e.target.value)}
              className="h-11 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-pill-input)] px-3.5 text-sm font-semibold"
              dir="ltr"
            />
            <div className="grid grid-cols-3 gap-2" dir="ltr">
              {["09:00 AM", "12:00 PM", "03:00 PM"].map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setNewSlot(slot)}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    newSlot === slot
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                      : "border-[var(--border-subtle)]"
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
            <Button
              type="button"
              disabled={saving}
            onClick={() => void handleConfirmReschedule()}
              className="h-11 w-full rounded-2xl font-bold"
            >
              {isAr ? "حفظ الموعد الجديد" : "Save new schedule"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* RATE THIS SERVICE DIALOG */}
      <Dialog
        open={Boolean(rateTarget)}
        onOpenChange={(o) => !o && setRateTarget(null)}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "قيّم تجربتك مع الخدمة" : "Rate this service"}
            </DialogTitle>
            <DialogDescription>
              {rateTarget?.mechanicName[locale]} ·{" "}
              {rateTarget?.serviceTitle[locale]}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex justify-center gap-2" dir="ltr">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setStars(value)}
                  aria-label={`${value} stars`}
                  className="p-1"
                >
                  <Star
                    className={`size-8 ${
                      value <= stars
                        ? "fill-amber-400 text-amber-400"
                        : "text-slate-300"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {(isAr ? RATING_TAGS_AR : RATING_TAGS_EN).map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setSelectedTags((prev) =>
                        prev.includes(tag)
                          ? prev.filter((t) => t !== tag)
                          : [...prev, tag],
                      )
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold ${
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                        : "border-[var(--border-subtle)]"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            <textarea
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              rows={3}
              placeholder={
                isAr
                  ? "أضف تعليقك حول جودة الصيانة (اختياري)..."
                  : "Share your feedback (optional)..."
              }
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-pill-input)] p-3 text-sm"
            />

            <Button
              type="button"
              disabled={saving}
            onClick={() => void handleConfirmRating()}
              className="h-11 w-full rounded-2xl font-bold"
            >
              {isAr ? "إرسال التقييم" : "Submit review"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
