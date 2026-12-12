"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  MessageCircle,
  Printer,
  Star,
} from "lucide-react";
import { BookingMessages } from "@/components/features/booking-messages";
import { isApiMode } from "@/lib/data/repository-mode";
import { useFeedback } from "@/components/shared/feedback-provider";
import { EmptyState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  consumerBookingService,
  consumerChatService,
} from "@/lib/data/consumer-services";
import type { ConsumerBookingRecord, Locale } from "@/types/veyro";

interface DriverBookingDetailViewProps {
  locale: Locale;
  bookingId: string;
}

const STEPS_ORDER = [
  "pending",
  "confirmed",
  "on_the_way",
  "in_progress",
  "completed",
] as const;

export function DriverBookingDetailView({
  locale,
  bookingId,
}: DriverBookingDetailViewProps) {
  const router = useRouter();
  const { notify } = useFeedback();
  const isAr = locale === "ar";
  const BackArrow = isAr ? ArrowRight : ArrowLeft;

  const [messagesOpen, setMessagesOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [booking, setBooking] = React.useState<ConsumerBookingRecord | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    void consumerBookingService
      .getById(bookingId)
      .then((rec) => {
        if (active) setBooking(rec);
      })
      .catch(() => {
        if (active) {
          setErrorMsg(isAr ? "الحجز غير متاح." : "Booking not found.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookingId, isAr]);

  const handleMessageMechanic = async () => {
    if (!booking) return;
    if (isApiMode()) {
      setMessagesOpen(true);
      return;
    }
    const thread = await consumerChatService.openOrCreatePeerThread({
      peerId: booking.mechanicId,
      peerName: booking.mechanicName,
      peerRoleLabel: { en: "Certified Mechanic", ar: "ميكانيكي معتمد" },
      peerType: "mechanic",
    });
    router.push(`/${locale}/driver/assistant?threadId=${thread.id}`);
  };

  const handleDownloadJsonReceipt = () => {
    if (!booking) return;
    const blob = new Blob([JSON.stringify(booking, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `veyro-receipt-${booking.bookingNumber.replace("#", "")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify({
      tone: "success",
      title: isAr ? "تم تنزيل الإيصال" : "Receipt JSON downloaded",
    });
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (errorMsg || !booking) {
    return (
      <EmptyState
        title={errorMsg ?? (isAr ? "الحجز غير موجود" : "Booking not found")}
        description={
          isAr
            ? "ارجع إلى قائمة حجوزاتك للاطلاع على الطلبات المتاحة."
            : "Return to My bookings to see your active and past visits."
        }
        action={
          <Button
            type="button"
            onClick={() => router.push(`/${locale}/driver/bookings`)}
          >
            {isAr ? "العودة للحجوزات" : "Back to bookings"}
          </Button>
        }
      />
    );
  }

  const currentStepIdx =
    booking.status === "cancelled"
      ? -1
      : STEPS_ORDER.indexOf(
          booking.status as (typeof STEPS_ORDER)[number],
        );

  const stepLabels = [
    { id: "pending", en: "Request submitted", ar: "تم إرسال الطلب", subEn: "Waiting for the workshop", subAr: "في انتظار رد الورشة" },
    {
      id: "confirmed",
      en: "Booking confirmed",
      ar: "تم تأكيد الحجز",
      subEn: "Assigned to mechanic",
      subAr: "تم استلام الطلب من الميكانيكي",
    },
    {
      id: "on_the_way",
      en: "On the way",
      ar: "في الطريق إليك",
      subEn: booking.etaMinutes == null ? "Arrival time pending" : `ETA ${booking.etaMinutes} min`,
      subAr: booking.etaMinutes == null ? "وقت الوصول قيد التحديد" : `الوصول خلال ${booking.etaMinutes} دقيقة`,
    },
    {
      id: "in_progress",
      en: "Service in progress",
      ar: "الخدمة قيد التنفيذ",
      subEn: "Inspection & repair active",
      subAr: "جاري الفحص والصيانة",
    },
    {
      id: "completed",
      en: "Completed",
      ar: "مكتمل",
      subEn: "Service receipt available",
      subAr: "الفاتورة النهائية جاهزة",
    },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6 printable-report">
      {messagesOpen && (
        <BookingMessages locale={locale} bookingId={booking.id} onClose={() => setMessagesOpen(false)} />
      )}
      <div className="flex items-center justify-between gap-3 print-hidden">
        <Link
          href={`/${locale}/driver/bookings`}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold hover:bg-[var(--bg-surface-muted)]"
        >
          <BackArrow className="size-4" />
          <span>{isAr ? "حجوزاتي" : "My bookings"}</span>
        </Link>
        <span className="text-sm font-extrabold text-[var(--brand-primary)]" dir="ltr">
          {booking.bookingNumber}
        </span>
      </div>

      {/* TRACK SERVICE STEPPER (Matches Untitled.pdf Track Service) */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-xs)]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold">
              {booking.status === "completed"
                ? isAr
                  ? "إيصال الخدمة"
                  : "Service receipt"
                : isAr
                  ? "تتبع الخدمة"
                  : "Track service"}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {booking.serviceTitle[locale]} · {booking.vehicleLabel}
            </p>
          </div>
          {booking.status !== "cancelled" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleMessageMechanic()}
              className="rounded-xl print-hidden"
            >
              <MessageCircle className="size-4 text-[var(--brand-primary)]" />
              <span>{isAr ? "مراسلة" : "Message"}</span>
            </Button>
          ) : null}
        </div>

        {booking.status === "rejected" ? (
          <p className="rounded-2xl bg-[var(--status-critical-bg)] p-4 text-sm font-semibold text-[var(--status-critical-text)]">{isAr ? "الورشة رفضت الطلب." : "The workshop declined this request."}</p>
        ) : booking.status === "cancelled" ? (
          <div className="rounded-2xl bg-[var(--status-critical-bg)] p-4 text-sm font-bold text-[var(--status-critical-text)]">
            {isAr
              ? `تم إلغاء هذا الحجز (${booking.cancelReason ?? "—"})`
              : `This booking was cancelled (${booking.cancelReason ?? "—"})`}
          </div>
        ) : (
          <div className="space-y-4">
            {stepLabels.map((step, idx) => {
              const done = idx <= currentStepIdx;
              return (
                <div key={step.id} className="flex items-start gap-3.5">
                  <div
                    className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? "bg-[var(--brand-primary)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-muted)]"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="size-4" />
                    ) : (
                      <Clock className="size-3.5" />
                    )}
                  </div>
                  <div className="flex-1 border-b border-[var(--border-subtle)] pb-3 last:border-b-0">
                    <p
                      className={`text-sm font-extrabold ${
                        done ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {isAr ? step.ar : step.en}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {isAr ? step.subAr : step.subEn}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SERVICE RECEIPT & DETAILS CARD */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">
            {isAr ? "ملخص التكلفة والزيارة" : "Service details & receipt"}
          </h2>
          <div className="flex gap-2 print-hidden">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.print()}
              className="rounded-xl"
            >
              <Printer className="size-3.5" />
              <span>{isAr ? "طباعة" : "Print"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDownloadJsonReceipt}
              className="rounded-xl"
            >
              <Download className="size-3.5" />
              <span>JSON</span>
            </Button>
          </div>
        </div>

        <div className="space-y-2.5 text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">
              {isAr ? "الميكانيكي" : "Mechanic"}
            </span>
            <span className="font-bold">{booking.mechanicName[locale]}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">
              {isAr ? "الموعد" : "Schedule"}
            </span>
            <span className="font-bold" dir="ltr">
              {booking.scheduledDateIso} · {booking.scheduledTimeSlot}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <MapPin className="size-3.5" />
              <span>{isAr ? "الموقع" : "Location"}</span>
            </span>
            <span className="text-end font-semibold">{booking.addressText}</span>
          </div>
          <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2.5">
            <span className="text-[var(--text-muted)]">
              {booking.serviceTitle[locale]}
            </span>
            <span className="font-bold">{booking.basePriceEgp} EGP</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">
              {isAr ? "رسوم الخدمة" : "Service fee"}
            </span>
            <span className="font-bold">{booking.serviceFeeEgp} EGP</span>
          </div>
          <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2.5 text-base font-extrabold">
            <span>{isAr ? "الإجمالي" : "Total"}</span>
            <span className="text-[var(--brand-primary)]">
              {booking.totalEgp} EGP
            </span>
          </div>
        </div>

        {booking.ratingStars ? (
          <div className="rounded-2xl bg-[var(--brand-soft)] p-3.5 text-xs">
            <p className="flex items-center gap-1 font-extrabold text-[var(--brand-soft-text)]">
              <Star className="size-4 fill-amber-400 text-amber-400" />
              <span>
                {isAr
                  ? `تقييمك: ${booking.ratingStars}/5`
                  : `Your rating: ${booking.ratingStars}/5`}
              </span>
            </p>
            {booking.ratingComment ? (
              <p className="mt-1 text-[var(--text-primary)]">
                {booking.ratingComment}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
