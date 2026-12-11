"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CalendarPlus,
  Car,
  Wallet,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Cog,
  Disc,
  Droplets,
  Grid2x2,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Snowflake,
  Star,
  User,
  Wrench,
} from "lucide-react";
import { DriverHeroCarScene } from "@/components/features/driver-hero-car-scene";
import { useAuth } from "@/components/shared/auth-provider";
import { LoadingState } from "@/components/shared/states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AppDictionary } from "@/i18n/get-dictionary";
import {
  consumerBookingService,
  mechanicDirectoryService,
} from "@/lib/data/consumer-services";
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import { driverService } from "@/lib/data/services";
import type {
  ConsumerBookingRecord,
  ConsumerServicePackage,
  DistanceUnit,
  Locale,
  MechanicProfileRecord,
  VehicleWithLatestScan,
} from "@/types/veyro";

export function formatDistance(
  km: number,
  unit: DistanceUnit,
  locale: Locale,
  dict: AppDictionary,
): string {
  const value = unit === "mi" ? Math.round(km * 0.621371) : km;
  const formatted = new Intl.NumberFormat(
    locale === "ar" ? "ar-EG" : "en-US",
  ).format(value);
  const unitLabel = unit === "mi" ? dict.common.miUnit : dict.common.kmUnit;
  return `${formatted} ${unitLabel}`;
}

interface ServiceVisualTheme {
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
  glowClass: string;
}

const SERVICE_VISUAL_THEMES: Record<string, ServiceVisualTheme> = {
  pkg_engine: {
    icon: Cog,
    badgeClass:
      "bg-blue-50 text-[#007bff] border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    glowClass: "from-blue-500/10 via-transparent to-transparent",
  },
  pkg_brakes: {
    icon: Disc,
    badgeClass:
      "bg-amber-50 text-amber-600 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    glowClass: "from-amber-500/10 via-transparent to-transparent",
  },
  pkg_ac: {
    icon: Snowflake,
    badgeClass:
      "bg-cyan-50 text-cyan-600 border-cyan-200/80 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30",
    glowClass: "from-cyan-500/10 via-transparent to-transparent",
  },
  pkg_oil: {
    icon: Droplets,
    badgeClass:
      "bg-emerald-50 text-emerald-600 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    glowClass: "from-emerald-500/10 via-transparent to-transparent",
  },
};

const DEFAULT_SERVICE_THEME: ServiceVisualTheme = {
  icon: Wrench,
  badgeClass:
    "bg-blue-50 text-[#007bff] border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
  glowClass: "from-blue-500/10 via-transparent to-transparent",
};

interface DriverDashboardProps {
  locale: Locale;
  dict: AppDictionary;
}

export function DriverDashboard({ locale }: DriverDashboardProps) {
  const { auth } = useAuth();
  const apiMode = isApiMode();
  const isAr = locale === "ar";
  const Chevron = isAr ? ChevronLeft : ChevronRight;

  const [loading, setLoading] = React.useState(true);
  const [packages, setPackages] = React.useState<ConsumerServicePackage[]>([]);
  const [mechanics, setMechanics] = React.useState<MechanicProfileRecord[]>([]);
  const [upcomingBooking, setUpcomingBooking] =
    React.useState<ConsumerBookingRecord | null>(null);
  const [activeVehicle, setActiveVehicle] =
    React.useState<VehicleWithLatestScan | null>(null);
  const [apiNotice, setApiNotice] = React.useState<string | null>(null);
  const [moreOpen, setMoreOpen] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setApiNotice(null);

    if (apiMode) {
      void Promise.all([
        driverService.getWorkspace(),
        consumerBookingService.listForCurrentDriver().catch(() => []),
      ]).then(([ws, bookings]) => {
          if (!active) return;
          setPackages([]);
          setMechanics([]);
          setUpcomingBooking(bookings.find((booking) => booking.status !== "completed" && booking.status !== "cancelled") ?? null);
          const activeVeh =
            ws.vehicles.find((v) => v.id === ws.activeVehicleId) ??
            ws.vehicles[0] ??
            null;
          setActiveVehicle(activeVeh);
          setApiNotice(
            isAr
              ? `تم الاتصال بالخادم الحقيقي (${ws.vehicles.length} مركبة${activeVeh ? ` · النشطة: ${activeVeh.makeModel}` : ""}). دليل المراكز المعتمدة ومساعد الصيانة متصلان بالكامل.`
              : `Live API session active (${ws.vehicles.length} vehicle(s)${activeVeh ? ` · active: ${activeVeh.makeModel}` : ""}). Approved workshop directory and AI diagnostic assistant are connected.`,
          );
        })
        .catch((err) => {
          if (!active) return;
          setApiNotice(
            err instanceof DataLayerError
              ? err.localizedMessage[locale]
              : isAr
                ? "تعذر تحميل بيانات السائق."
                : "Failed to load driver workspace.",
          );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }

    void Promise.all([
      mechanicDirectoryService.listServicePackages(),
      mechanicDirectoryService.listMechanics(),
      consumerBookingService.listForCurrentDriver(),
      driverService.getWorkspace().catch(() => null),
    ])
      .then(([pkgs, mechs, bkgs, ws]) => {
        if (!active) return;
        setPackages(pkgs);
        setMechanics(mechs);
        const activeBkg =
          bkgs.find(
            (b) => b.status !== "completed" && b.status !== "cancelled",
          ) ?? null;
        setUpcomingBooking(activeBkg);
        if (ws) {
          const activeVeh =
            ws.vehicles.find((v) => v.id === ws.activeVehicleId) ??
            ws.vehicles[0] ??
            null;
          setActiveVehicle(activeVeh);
        } else {
          setActiveVehicle(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        setApiNotice(
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : isAr
              ? "تعذر تحميل بيانات لوحة التحكم."
              : "Failed to load driver dashboard data.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiMode, auth?.user.id, isAr, locale]);

  if (loading) {
    return <LoadingState rows={5} />;
  }

  const exploreItems = [
    {
      id: "book",
      label: isAr ? "احجز خدمة" : "Book a service",
      href: `/${locale}/driver/bookings/new`,
      icon: CalendarPlus,
    },
    {
      id: "mechanics",
      label: isAr ? "أقرب ميكانيكي" : "Find mechanics",
      href: `/${locale}/driver/workshops`,
      icon: Wrench,
    },
    {
      id: "diagnostic",
      label: isAr ? "فحص الأعطال" : "Car diagnostic",
      href: `/${locale}/driver/scans?mode=symptom`,
      icon: Activity,
    },
    {
      id: "more",
      label: isAr ? "المزيد" : "More",
      icon: Grid2x2,
      onClick: () => setMoreOpen(true),
    },
  ];

  return (
    <div className="space-y-6">
      {apiNotice ? (
        <div className="rounded-2xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-4 py-3 text-xs font-semibold text-[var(--brand-soft-text)]">
          {auth?.user.displayName[locale]} · {apiNotice}
        </div>
      ) : null}
      {/* Compact Unified Driver + Vehicle Card + Character Driving Scene */}
      <section className="space-y-2.5">
        {(() => {
          const displayName =
            auth?.user.displayName[locale]?.trim() ||
            (isAr ? "السائق" : "Driver");
          const englishInitials = auth?.user.displayName.en
            ?.trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0] ?? "")
            .join("")
            .toUpperCase();
          const dtcCount = activeVehicle?.latestScan?.codes.length ?? 0;
          const hasScan = Boolean(activeVehicle?.latestScan);
          const hasAlerts = hasScan && dtcCount > 0;

          const quickActionButtons = (
            <>
              <Link
                href={
                  apiMode
                    ? `/${locale}/driver/workshops`
                    : `/${locale}/driver/bookings/new`
                }
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-bold text-white shadow-[var(--shadow-sm)] transition-all hover:bg-[var(--brand-primary-hover)] active:scale-[0.98] md:h-10 md:px-5"
              >
                {apiMode ? (
                  <>
                    <Wrench className="size-3.5 shrink-0" />
                    <span>{isAr ? "مراكز الصيانة" : "Workshops"}</span>
                  </>
                ) : (
                  <>
                    <CalendarPlus className="size-3.5 shrink-0" />
                    <span>{isAr ? "احجز خدمة" : "Book a service"}</span>
                  </>
                )}
              </Link>
              <Link
                href={`/${locale}/driver/scans`}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-bold text-[var(--text-primary)] shadow-xs transition-all hover:border-[var(--brand-primary)] hover:bg-[var(--bg-surface-subtle)] active:scale-[0.98] md:h-10 md:px-5"
              >
                <Activity className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                <span>{isAr ? "فحص OBD-II" : "Scan Vehicle"}</span>
              </Link>
            </>
          );

          return (
            <div className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-gradient-to-br from-[#f8fbff] via-[var(--bg-surface)] to-[#edf4ff] p-3 shadow-[var(--shadow-sm)] dark:from-[#0f172a] dark:via-[#111c33] dark:to-[#0b1220] md:p-4">
              <div className="grid items-center gap-3 md:grid-cols-[1.05fr_1fr] md:gap-5">
                {/* 1. Compact Unified Customer & Vehicle Box */}
                <div className="space-y-2.5">
                  <div className="rounded-2xl border border-[var(--border-subtle)]/90 bg-[var(--bg-surface)]/90 px-3 py-2.5 shadow-xs backdrop-blur-sm dark:bg-slate-900/75">
                    {/* Customer + Health Status Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-[11px] font-extrabold text-white shadow-xs">
                          {!isAr && englishInitials ? (
                            englishInitials
                          ) : (
                            <User className="size-4" />
                          )}
                        </span>
                        <div className="min-w-0 leading-tight">
                          <p className="text-[10px] font-semibold text-[var(--text-muted)]">
                            {isAr ? "مرحباً بعودتك" : "Welcome back"}
                          </p>
                          <h1 className="truncate text-sm font-extrabold tracking-tight text-[var(--text-primary)] md:text-base">
                            {displayName}
                          </h1>
                        </div>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          hasAlerts
                            ? "border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                        }`}
                      >
                        {hasAlerts ? (
                          <AlertTriangle className="size-3 shrink-0" />
                        ) : (
                          <ShieldCheck className="size-3 shrink-0" />
                        )}
                        <span>
                          {hasScan
                            ? dtcCount > 0
                              ? isAr
                                ? `${dtcCount} أعطال`
                                : `${dtcCount} DTCs`
                              : isAr
                                ? "الفحص سليم"
                                : "Healthy"
                            : isAr
                              ? "جاهز للفحص"
                              : "OBD Ready"}
                        </span>
                      </span>
                    </div>

                    {/* Slim Vehicle Specs Strip inside the same unified box */}
                    <Link
                      href={`/${locale}/driver/vehicles`}
                      className="group mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/75 pt-2 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Car className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                        <span className="truncate font-bold text-[var(--text-primary)]">
                          {activeVehicle
                            ? `${activeVehicle.makeModel} · ${activeVehicle.year}`
                            : isAr
                              ? "أضف مركبتك النشطة"
                              : "Add active vehicle"}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {activeVehicle?.plateNumber ? (
                          <span
                            dir="ltr"
                            className="rounded-md bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-secondary)]"
                          >
                            {activeVehicle.plateNumber}
                          </span>
                        ) : null}
                        <Chevron className="size-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </Link>
                  </div>

                  {/* Desktop Quick Actions */}
                  <div className="hidden items-center gap-2 md:flex">
                    {quickActionButtons}
                  </div>
                </div>

                {/* 2. Compact Stylized Character Car Driving Scene */}
                <DriverHeroCarScene />

                {/* Mobile Quick Actions */}
                <div className="grid grid-cols-2 gap-2 md:hidden">
                  {quickActionButtons}
                </div>
              </div>
            </div>
          );
        })()}

        {upcomingBooking ? (
          <Link
            href={`/${locale}/driver/bookings/${upcomingBooking.id}`}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--brand-soft-border)] bg-gradient-to-r from-[#eaf4ff] via-[#f4f9ff] to-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)] transition-all hover:border-[var(--brand-primary)] hover:shadow-[var(--shadow-sm)] dark:from-[#0f2544] dark:via-[#111f36] dark:to-[#0f172a]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-xs">
                {upcomingBooking.status === "on_the_way" ? (
                  <Navigation className="size-4" />
                ) : (
                  <Wrench className="size-4" />
                )}
                <span className="absolute -end-1 -top-1 flex size-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-3 rounded-full border-2 border-white bg-emerald-500" />
                </span>
              </div>

              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-full bg-[var(--brand-primary)]/12 px-2 py-0.5 text-[10px] font-extrabold text-[var(--brand-soft-text)]">
                    {upcomingBooking.status === "on_the_way"
                      ? isAr
                        ? `في الطريق${upcomingBooking.etaMinutes == null ? "" : " · " + upcomingBooking.etaMinutes + " د"}`
                        : `On the way${upcomingBooking.etaMinutes == null ? "" : " · " + upcomingBooking.etaMinutes + "m"}`
                      : upcomingBooking.status === "in_progress"
                        ? isAr
                          ? "قيد التنفيذ"
                          : "In progress"
                        : isAr
                          ? "حجز مؤكد"
                          : "Confirmed"}
                  </span>
                  <span
                    dir="ltr"
                    className="font-mono text-[11px] font-bold text-[var(--text-muted)]"
                  >
                    {upcomingBooking.bookingNumber}
                  </span>
                </div>

                <p className="truncate text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                  {upcomingBooking.mechanicName[locale]} —{" "}
                  {upcomingBooking.serviceTitle[locale]}
                </p>

                <p className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  <Clock className="size-3 shrink-0" />
                  <span dir="ltr">
                    {upcomingBooking.scheduledDateIso} ·{" "}
                    {upcomingBooking.scheduledTimeSlot}
                  </span>
                </p>
              </div>
            </div>

            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--brand-soft-border)] bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-xs transition-transform group-hover:scale-105">
              <Chevron className="size-4" />
            </span>
          </Link>
        ) : null}
      </section>

      {/* EXPLORE Strip: Balanced Rounded Tile Cards */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
          {isAr ? "استكشف" : "EXPLORE"}
        </h2>
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {exploreItems.map((item) => {
            const Icon = item.icon;
            const tileClass =
              "group flex flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-2.5 shadow-[var(--shadow-xs)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-primary)] hover:bg-[#f5f9ff] hover:shadow-[var(--shadow-sm)] active:scale-95 dark:hover:bg-slate-800/80 sm:px-3 sm:py-3.5";
            const content = (
              <>
                <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs transition-transform duration-150 group-hover:scale-105 sm:size-11">
                  <Icon className="size-5" />
                </span>
                <span className="flex min-h-[1.75rem] items-center justify-center text-center text-[11px] font-bold leading-tight text-[var(--text-primary)] sm:text-xs">
                  {item.label}
                </span>
              </>
            );
            if (item.onClick) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`${tileClass} cursor-pointer`}
                >
                  {content}
                </button>
              );
            }
            return (
              <Link key={item.id} href={item.href!} className={tileClass}>
                {content}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Popular Services Bento Grid (No horizontal scrollbar or repeated car placeholders) */}
      <section className="min-w-0 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
            {isAr ? "الخدمات الشائعة" : "Popular Services"}
          </h2>
          <Link
            href={`/${locale}/driver/bookings/new`}
            className="text-xs font-bold text-[var(--brand-primary)] hover:underline"
          >
            {isAr ? "عرض الكل" : "See all"}
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {packages.map((pkg) => {
            const theme =
              SERVICE_VISUAL_THEMES[pkg.id] ?? DEFAULT_SERVICE_THEME;
            const ServiceIcon = theme.icon;
            return (
              <Link
                key={pkg.id}
                href={`/${locale}/driver/bookings/new?serviceId=${pkg.id}`}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-primary)] hover:shadow-[var(--shadow-sm)] sm:p-3.5"
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${theme.glowClass}`}
                />

                <div className="relative space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs ${theme.badgeClass}`}
                    >
                      <ServiceIcon className="size-4.5" />
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                      <Clock className="size-2.5 shrink-0" />
                      <span>
                        {isAr
                          ? `${pkg.estimatedMinutes} د`
                          : `${pkg.estimatedMinutes}m`}
                      </span>
                    </span>
                  </div>

                  <div>
                    <h3 className="truncate text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                      {pkg.title[locale]}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-[11px] font-medium text-[var(--text-muted)]">
                      {pkg.subtitle[locale]}
                    </p>
                  </div>
                </div>

                <div className="relative mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2">
                  <span className="text-xs font-extrabold text-[var(--brand-primary)]">
                    {isAr
                      ? `من ${pkg.fromPriceEgp} ج.م`
                      : `From ${pkg.fromPriceEgp} EGP`}
                  </span>
                  <span className="flex size-6 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-muted)] transition-colors group-hover:bg-[var(--brand-primary)] group-hover:text-white">
                    <Chevron className="size-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Mechanics Close To You: Detailed Verified Mechanic Cards */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
            {isAr ? "ميكانيكية بالقرب منك" : "Mechanics close to you"}
          </h2>
          <Link
            href={`/${locale}/driver/workshops`}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)]/70 px-2.5 py-1 text-[11px] font-bold text-[var(--brand-soft-text)] transition-colors hover:bg-[var(--brand-soft)]"
          >
            <MapPin className="size-3 shrink-0" />
            <span>{isAr ? "الخريطة" : "Map"}</span>
          </Link>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2">
          {mechanics.map((mech) => (
            <Link
              key={mech.id}
              href={`/${locale}/driver/workshops?mechanicId=${mech.id}`}
              className="group flex min-w-0 flex-col justify-between gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-primary)] hover:shadow-[var(--shadow-sm)] sm:p-3.5"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl border border-blue-200/80 bg-gradient-to-br from-[#eaf4ff] to-[#dbeafe] text-[#0056d6] shadow-2xs dark:border-blue-500/30 dark:from-blue-500/20 dark:to-blue-600/10 dark:text-blue-300">
                  <Wrench className="size-5" />
                  {mech.available ? (
                    <span
                      title={isAr ? "متاح الآن" : "Available"}
                      className="absolute -end-1 -top-1 size-3 rounded-full border-2 border-[var(--bg-surface)] bg-emerald-500"
                    />
                  ) : null}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">
                        {mech.name[locale]}
                      </p>
                      {mech.certified ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <ShieldCheck className="size-2.5 shrink-0" />
                          <span>{isAr ? "معتمد" : "Verified"}</span>
                        </span>
                      ) : null}
                    </div>

                    <span
                      dir="ltr"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]"
                    >
                      <MapPin className="size-2.5 shrink-0 text-[var(--brand-primary)]" />
                      {mech.distanceKm} km
                    </span>
                  </div>

                  <p className="mt-0.5 line-clamp-1 text-[11px] font-medium text-[var(--text-muted)]">
                    {mech.governorate[locale]} · {mech.specialties[locale]}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--text-primary)]">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    <span dir="ltr">{mech.rating}</span>
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">
                      ({mech.reviewsLabel[locale]})
                    </span>
                  </span>
                  <span className="text-[var(--border-strong)]">·</span>
                  <span className="text-[11px] font-extrabold text-[var(--brand-primary)]">
                    {isAr
                      ? `من ${mech.startingPriceEgp} ج.م`
                      : `From ${mech.startingPriceEgp} EGP`}
                  </span>
                </div>

                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-muted)] transition-colors group-hover:bg-[var(--brand-primary)] group-hover:text-white">
                  <Chevron className="size-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* More Sheet Modal (Matches Figma Dashboard-3.png) */}
      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent className="max-w-[390px] rounded-3xl">
          <DialogHeader>
            <DialogTitle>{isAr ? "المزيد" : "More"}</DialogTitle>
            <DialogDescription>
              {isAr ? "كل خدمات سيارتك في مكان واحد" : "All VEYRO tools"}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 pt-1">
            {[
              {
                label: isAr ? "احجز خدمة" : "Book a service",
                href: `/${locale}/driver/bookings/new`,
                icon: CalendarPlus,
              },
              {
                label: isAr ? "ابحث عن ميكانيكي" : "Find mechanics",
                href: `/${locale}/driver/workshops`,
                icon: Wrench,
              },
              {
                label: isAr ? "فحص الأعطال" : "Car diagnostic",
                href: `/${locale}/driver/scans?mode=symptom`,
                icon: Activity,
              },
              {
                label: isAr ? "بحث" : "Search",
                href: `/${locale}/driver/workshops?focusSearch=1`,
                icon: Search,
              },
              {
                label: isAr ? "مركباتي" : "My vehicles",
                href: `/${locale}/driver/vehicles`,
                icon: Car,
              },
              {
                label: isAr ? "المصاريف" : "Expenses",
                href: `/${locale}/driver/expenses`,
                icon: Wallet,
              },
              {
                label: isAr ? "سجل الصيانة والتقارير" : "Maintenance & Reports",
                href: `/${locale}/driver/maintenance`,
                icon: ClipboardList,
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <Link
                  key={row.href}
                  href={row.href}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center justify-between rounded-2xl bg-[var(--bg-surface-muted)] px-4 py-3 text-sm font-bold text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-3">
                    <Icon className="size-4 text-[var(--brand-primary)]" />
                    <span>{row.label}</span>
                  </span>
                  <Chevron className="size-4 text-[var(--text-muted)]" />
                </Link>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
