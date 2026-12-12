"use client";

import * as React from "react";
import { bookingStatusLabel } from "@/lib/data/booking-status";
import Link from "next/link";
import {
  Activity,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileEdit,
  Plus,
  Truck,
  UserCheck,
  Wrench,
} from "lucide-react";
import { BookingMessages } from "@/components/features/booking-messages";
import { useFeedback } from "@/components/shared/feedback-provider";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { consumerBookingService } from "@/lib/data/consumer-services";
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import { providerService, type ProviderWorkspaceData } from "@/lib/data/services";
import type {
  ConsumerBookingRecord,
  ConsumerBookingStatus,
  Locale,
  OnboardingStatus,
  ServiceLifecycleStatus,
  StatusTone,
} from "@/types/veyro";

interface ProviderWorkspaceProps {
  locale: Locale;
  dict: AppDictionary;
}

function toneForOnboardingStatus(status: OnboardingStatus): StatusTone {
  switch (status) {
    case "approved":
      return "healthy";
    case "submitted":
    case "under_review":
      return "info";
    case "rejected":
      return "critical";
    default:
      return "warning";
  }
}

function toneForServiceStatus(status: ServiceLifecycleStatus): StatusTone {
  switch (status) {
    case "published":
      return "healthy";
    case "pending_review":
      return "info";
    case "changes_requested":
      return "warning";
    case "suspended":
      return "critical";
    default:
      return "neutral";
  }
}

export function ProviderWorkspace({ locale, dict }: ProviderWorkspaceProps) {
  const { notify } = useFeedback();
  const apiMode = isApiMode();
  const isAr = locale === "ar";
  const dash = dict.provider.dashboard;
  const statusLabels = dict.provider.statusLabels;
  const onboardingLabels = dict.provider.onboardingStatusLabels;

  const [workspace, setWorkspace] = React.useState<ProviderWorkspaceData | null>(
    null,
  );
  const [liveRequests, setLiveRequests] = React.useState<
    ConsumerBookingRecord[]
  >([]);
  const [messageBookingId, setMessageBookingId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await providerService.getWorkspace();
      const requests = await consumerBookingService.listForCurrentProvider();
      setWorkspace(data);
      setLiveRequests(requests);
    } catch (err) {
      setLoadError(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dash.errorDesc,
      );
    } finally {
      setLoading(false);
    }
  }, [dash.errorDesc, locale]);

  React.useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleAdvanceStatus = async (
    bookingId: string,
    nextStatus: Exclude<ConsumerBookingStatus, "cancelled">,
  ) => {
    try {
      await consumerBookingService.updateStatusByProvider(bookingId, nextStatus);
    } catch (err) {
      notify({ tone: "error", title: err instanceof DataLayerError ? err.localizedMessage[locale] : (isAr ? "تعذر تحديث الحجز" : "Could not update the booking") });
      return;
    }
    const refreshed = await consumerBookingService.listForCurrentProvider();
    setLiveRequests(refreshed);
    notify({
      tone: "success",
      title: isAr ? "تم تحديث حالة الطلب" : "Job status updated",
    });
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError || !workspace) {
    return (
      <ErrorState
        title={dash.errorTitle}
        description={loadError ?? dash.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  const pendingRequests = liveRequests.filter(
    (r) => r.status !== "cancelled",
  );

  return (
    <div className="space-y-6">
      {/* Mechanic / Workshop Hero Header (Matches Figma Mechanic Dashboard) */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-extrabold text-[var(--brand-soft-text)]">
                {isAr ? "لوحة الميكانيكي والورشة" : "Mechanic dashboard"}
              </span>
              <StatusChip
                tone={toneForOnboardingStatus(workspace.application.status)}
              >
                {onboardingLabels[workspace.application.status]}
              </StatusChip>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {workspace.profile.workshopName[locale]}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {workspace.profile.governorate[locale]} ·{" "}
              {workspace.profile.addressSummary[locale]}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild className="h-11 rounded-2xl font-bold">
              <Link href={`/${locale}/provider/services/new`}>
                <Plus className="size-4" />
                <span>{isAr ? "إضافة خدمة" : "Add service"}</span>
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-11 rounded-2xl font-bold"
            >
              <Link href={`/${locale}/provider/onboarding`}>
                <ClipboardList className="size-4" />
                <span>{isAr ? "ملف الاعتماد" : "Onboarding"}</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* Figma Mechanic Quick Tiles */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: isAr ? "طلبات اليوم" : "View bookings",
              count: String(pendingRequests.length),
              href: "#today-requests",
              icon: CalendarCheck2,
            },
            {
              label: isAr ? "كتالوج الخدمات" : "My services",
              count: String(workspace.services.length),
              href: `/${locale}/provider/services`,
              icon: Wrench,
            },
            {
              label: isAr ? "بيانات الورشة" : "Workshop profile",
              count: `${workspace.profile.baysCount} ${isAr ? "مسارات" : "bays"}`,
              href: `/${locale}/provider/profile`,
              icon: Building2,
            },
            {
              label: isAr ? "التبديل للسائق" : "Driver mode",
              count: isAr ? "تبديل" : "Switch",
              href: `/${locale}/auth?chooseRole=1`,
              icon: UserCheck,
            },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.label}
                href={tile.href}
                className="flex flex-col gap-1.5 rounded-2xl bg-[var(--bg-surface-subtle)] p-4 transition-colors hover:bg-[var(--brand-soft)]"
              >
                <div className="flex items-center justify-between text-[var(--brand-primary)]">
                  <Icon className="size-5" />
                  <span className="text-xs font-extrabold">{tile.count}</span>
                </div>
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {tile.label}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* TODAY'S SERVICE REQUESTS (Synced Live With Driver Bookings) */}
      <section
        id="today-requests"
        className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-xs)]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">
            {isAr ? "طلبات الصيانة اليوم" : "Today's service requests"}
          </h2>
          <span className="text-xs font-semibold text-[var(--text-muted)]">
            {pendingRequests.length} {isAr ? "طلب" : "requests"}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {pendingRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-extrabold text-[var(--brand-primary)]"
                    dir="ltr"
                  >
                    {req.bookingNumber}
                  </span>
                  <StatusChip
                    tone={
                      req.status === "completed"
                        ? "healthy"
                        : req.status === "confirmed"
                          ? "warning"
                          : "info"
                    }
                  >
                    {bookingStatusLabel(req.status, locale)}
                  </StatusChip>
                </div>
                <p className="text-base font-extrabold">
                  {req.serviceTitle[locale]}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {req.driverName?.[locale] && <span>{req.driverName[locale]} · </span>}{req.vehicleLabel} · {req.scheduledDateIso}{" "}
                  {req.scheduledTimeSlot}
                </p>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  {req.addressText} · {req.totalEgp} EGP
                </p>
                {req.locationNotes && (
                  <p className="break-words text-xs text-[var(--text-secondary)]">{req.locationNotes}</p>
                )}
              </div>

              {apiMode && (
                <Button size="sm" variant="outline" onClick={() => setMessageBookingId(req.id)}>
                  {isAr ? "مراسلة السائق" : "Message driver"}
                </Button>
              )}
              {req.status !== "completed" ? (
                <div className="flex flex-wrap gap-2">
                  {req.status === "pending" && (
                    <>
                      <Button size="sm" onClick={() => void handleAdvanceStatus(req.id, "confirmed")}>{isAr ? "قبول" : "Accept"}</Button>
                      <Button size="sm" variant="outline" onClick={() => void handleAdvanceStatus(req.id, "rejected")}>{isAr ? "رفض" : "Reject"}</Button>
                    </>
                  )}
                  {req.status === "confirmed" && req.locationType !== "workshop" ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        void handleAdvanceStatus(req.id, "on_the_way")
                      }
                      className="rounded-xl"
                    >
                      <Truck className="size-3.5" />
                      <span>{isAr ? "في الطريق" : "On the way"}</span>
                    </Button>
                  ) : null}
                  {req.status === "on_the_way" || (req.status === "confirmed" && req.locationType === "workshop") ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        void handleAdvanceStatus(req.id, "in_progress")
                      }
                      className="rounded-xl"
                    >
                      <Activity className="size-3.5" />
                      <span>{isAr ? "بدء العمل" : "Start work"}</span>
                    </Button>
                  ) : null}
                  {req.status === "in_progress" ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        void handleAdvanceStatus(req.id, "completed")
                      }
                      className="rounded-xl"
                    >
                      <CheckCircle2 className="size-3.5" />
                      <span>{isAr ? "إنهاء وإصدار الإيصال" : "Complete"}</span>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {messageBookingId && (
        <BookingMessages locale={locale} bookingId={messageBookingId} onClose={() => setMessageBookingId(null)} />
      )}

      {/* PUBLISHED & DRAFT SERVICES CATALOG (Preserves Stage 8-9 Lifecycle) */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">
            {isAr ? "باقات خدمات الورشة" : "Workshop service packages"}
          </h2>
          <Link
            href={`/${locale}/provider/services`}
            className="text-xs font-bold text-[var(--brand-primary)] hover:underline"
          >
            {isAr ? "إدارة الكل" : "Manage all"}
          </Link>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {workspace.services.map((svc) => (
            <div
              key={svc.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="truncate text-sm font-extrabold">
                  {svc.title[locale]}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {svc.priceEgp} EGP · {svc.estimatedMinutes} min
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusChip tone={toneForServiceStatus(svc.status)}>
                  {statusLabels[svc.status]}
                </StatusChip>
                <Button asChild size="sm" variant="outline" className="rounded-xl">
                  <Link href={`/${locale}/provider/services/${svc.id}/edit`}>
                    <FileEdit className="size-3.5" />
                  </Link>
                </Button>
              </div>
            </div>
          ))}
        </div>

        {workspace.bookings.length > 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface-muted)] px-4 py-3 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Clock className="size-3.5" />
              {isAr
                ? `${workspace.bookings.length} حجوزات مسارات نشطة في الورشة`
                : `${workspace.bookings.length} scheduled workshop bay slots tracked`}
            </span>
          </div>
        ) : null}
      </section>
    </div>
  );
}
