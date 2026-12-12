"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bell,
  CalendarCheck,
  Car,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  CreditCard,
  Globe,
  HelpCircle,
  History,
  LogOut,
  MapPin,
  Moon,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import { useAuth } from "@/components/shared/auth-provider";
import { fetchAuthCapabilities } from "@/lib/data/http-client";
import { getApiBaseUrl } from "@/lib/data/repository-mode";
import { useFeedback } from "@/components/shared/feedback-provider";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useTheme } from "@/components/shared/theme-provider";
import { LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AppDictionary } from "@/i18n/get-dictionary";
import {
  consumerAccountService,
  consumerBookingService,
} from "@/lib/data/consumer-services";
import { fetchCurrentAuthMe } from "@/lib/data/http-client";
import { DataLayerError } from "@/lib/data/rules";
import {
  authService,
  driverService,
  type DriverWorkspaceData,
} from "@/lib/data/services";
import type {
  ConsumerBookingRecord,
  DistanceUnit,
  Locale,
  ObdProtocolPreference,
  SavedAddressRecord,
  SavedPaymentCardRecord,
  UserNotificationRecord,
} from "@/types/veyro";

interface DriverAccountViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type AccountSection =
  | "menu"
  | "addresses"
  | "payments"
  | "notifications"
  | "appearance";

export function DriverAccountView({ locale, dict }: DriverAccountViewProps) {
  const searchParams = useSearchParams();
  const { auth, apiMode, refreshAuth, signOut } = useAuth();
  const [googleAvailable, setGoogleAvailable] = React.useState(false);
  React.useEffect(() => {
    if (!apiMode) return;
    let active = true;
    void fetchAuthCapabilities().then((value) => {
      if (active) setGoogleAvailable(Boolean(value.googleAvailable));
    }).catch(() => {});
    return () => { active = false; };
  }, [apiMode]);
  const { notify } = useFeedback();
  const { theme, setTheme } = useTheme();
  const isAr = locale === "ar";
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  const BackChevron = isAr ? ChevronRight : ChevronLeft;
  const rawSectionParam = searchParams.get("section") as AccountSection | null;

  const [loading, setLoading] = React.useState(true);
  const [section, setSection] = React.useState<AccountSection>(
    rawSectionParam &&
      ["addresses", "payments", "notifications", "appearance"].includes(
        rawSectionParam,
      )
      ? rawSectionParam
      : "menu",
  );
  const [notifFilter, setNotifFilter] = React.useState<"all" | "unread">(
    "all",
  );

  React.useEffect(() => {
    if (
      rawSectionParam &&
      ["addresses", "payments", "notifications", "appearance"].includes(
        rawSectionParam,
      )
    ) {
      setSection(rawSectionParam);
    } else if (!rawSectionParam) {
      setSection("menu");
    }
  }, [rawSectionParam]);
  const [workspace, setWorkspace] = React.useState<DriverWorkspaceData | null>(
    null,
  );
  const [addresses, setAddresses] = React.useState<SavedAddressRecord[]>([]);
  const [cards, setCards] = React.useState<SavedPaymentCardRecord[]>([]);
  const [notifications, setNotifications] = React.useState<
    UserNotificationRecord[]
  >([]);
  const [bookings, setBookings] = React.useState<ConsumerBookingRecord[]>([]);

  // Edit profile modal
  const [editProfileOpen, setEditProfileOpen] = React.useState(false);
  const [nameEn, setNameEn] = React.useState("");
  const [govEn, setGovEn] = React.useState("");

  // Add address form
  const [newAddrLabel, setNewAddrLabel] = React.useState("");
  const [newAddrLine, setNewAddrLine] = React.useState("");
  const [newAddrCity, setNewAddrCity] = React.useState("Cairo");

  // Add card form
  const [newCardNumber, setNewCardNumber] = React.useState("");
  const [newCardExp, setNewCardExp] = React.useState("09/29");

  // Technical prefs (Stage 8-9 preserved)
  const [distanceUnit, setDistanceUnit] = React.useState<DistanceUnit>("km");
  const [protocol, setProtocol] =
    React.useState<ObdProtocolPreference>("auto_ble");

  const loadAll = React.useCallback(async () => {
    if (apiMode) {
      const [me, ws, addrs, notifs, bkgs] = await Promise.all([
        fetchCurrentAuthMe(),
        driverService.getWorkspace().catch(() => null),
        consumerAccountService.listAddresses(),
        consumerAccountService.listNotifications(),
        consumerBookingService.listForCurrentDriver(),
      ]);
      setAddresses(addrs);
      setCards([]);
      setNotifications(notifs);
      setBookings(bkgs);
      setDistanceUnit(
        ws?.preferences.distanceUnit ?? me.driverPreference?.distanceUnit ?? "km",
      );
      setProtocol(
        ws?.preferences.preferredObdProtocol ??
          me.driverPreference?.preferredObdProtocol ??
          "auto_ble",
      );
      setNameEn(me.user.displayName[locale]);
      setGovEn(me.user.governorate[locale]);
      setWorkspace(ws);
      return;
    }

    const [ws, addrs, savedCards, notifs, bkgs] = await Promise.all([
      driverService.getWorkspace(),
      consumerAccountService.listAddresses(),
      consumerAccountService.listCards(),
      consumerAccountService.listNotifications(),
      consumerBookingService.listForCurrentDriver(),
    ]);
    setWorkspace(ws);
    setAddresses(addrs);
    setCards(savedCards);
    setNotifications(notifs);
    setBookings(bkgs);
    setDistanceUnit(ws.preferences.distanceUnit);
    setProtocol(ws.preferences.preferredObdProtocol);
    if (auth?.user) {
      setNameEn(auth.user.displayName[locale]);
      setGovEn(auth.user.governorate[locale]);
    }
  }, [apiMode, auth?.user, locale]);

  React.useEffect(() => {
    let active = true;
    void loadAll()
      .catch(() => {
        // Explicit inline states handle partial API availability cleanly.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAll]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await consumerAccountService.updateProfile({
        nameEn,
        nameAr: nameEn,
        governorateEn: govEn,
        governorateAr: govEn,
      });
      await refreshAuth();
      setEditProfileOpen(false);
      notify({
        tone: "success",
        title: isAr ? "تم تحديث الملف الشخصي" : "Profile updated",
      });
    } catch (err) {
      notify({
        tone: "error",
        title: isAr ? "تعذر تحديث الملف" : "Profile update failed",
        description:
          err instanceof DataLayerError ? err.localizedMessage[locale] : undefined,
      });
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await consumerAccountService.addAddress({
        label: newAddrLabel || "Home",
        addressLine: newAddrLine,
        city: newAddrCity,
      });
      setNewAddrLabel("");
      setNewAddrLine("");
      const updated = await consumerAccountService.listAddresses();
      setAddresses(updated);
      notify({
        tone: "success",
        title: isAr ? "تم حفظ العنوان" : "Address saved",
      });
    } catch (err) {
      notify({
        tone: "error",
        title: isAr ? "تعذر حفظ العنوان" : "Unable to save address",
        description:
          err instanceof DataLayerError ? err.localizedMessage[locale] : undefined,
      });
    }
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await consumerAccountService.addCard({
        brand: "Visa",
        holderName: auth?.user.displayName.en ?? "VEYRO Driver",
        cardNumber: newCardNumber,
        expiry: newCardExp,
      });
      setNewCardNumber("");
      const updated = await consumerAccountService.listCards();
      setCards(updated);
      notify({
        tone: "success",
        title: isAr ? "تم حفظ البطاقة التجريبية" : "Demo card saved",
      });
    } catch (err) {
      notify({
        tone: "error",
        title: isAr ? "تعذر حفظ البطاقة" : "Unable to save card",
        description:
          err instanceof DataLayerError ? err.localizedMessage[locale] : undefined,
      });
    }
  };

  const handleSavePreferences = async () => {
    try {
      if (apiMode) {
        await authService.updateCurrentAccountProfile({
          preferredLocale: locale,
          distanceUnit,
          preferredObdProtocol: protocol,
        });
        await refreshAuth();
      } else {
        await driverService.updatePreferences({
          preferredLocale: locale,
          distanceUnit,
          scanRemindersEnabled: true,
          maintenanceAlertsEnabled: true,
          preferredObdProtocol: protocol,
        });
      }
      notify({
        tone: "success",
        title: isAr ? "تم حفظ الإعدادات" : "Preferences saved",
      });
    } catch (err) {
      notify({
        tone: "error",
        title: isAr ? "تعذر حفظ الإعدادات" : "Failed to save preferences",
        description:
          err instanceof DataLayerError ? err.localizedMessage[locale] : undefined,
      });
    }
  };

  if (loading || (!apiMode && !workspace)) {
    return <LoadingState rows={5} />;
  }

  const unreadCount = notifications.filter((n) => n.unread).length;
  const filteredNotifications =
    notifFilter === "unread"
      ? notifications.filter((n) => n.unread)
      : notifications;

  const handleMarkOneRead = async (notificationId: string) => {
    await consumerAccountService.markNotificationRead(notificationId);
    setNotifications(await consumerAccountService.listNotifications());
    window.dispatchEvent(new Event("veyro:notifications-updated"));
  };

  const handleMarkAllRead = async () => {
    await consumerAccountService.markAllNotificationsRead();
    setNotifications(await consumerAccountService.listNotifications());
    window.dispatchEvent(new Event("veyro:notifications-updated"));
    notify({
      tone: "success",
      title: isAr ? "تم تحديد جميع الإشعارات كمقروءة" : "All notifications marked read",
    });
  };

  const formatNotifDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(isAr ? "ar-EG" : "en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const resolveNotifHref = (href?: string) => {
    if (!href) return null;
    if (href.startsWith(`/${locale}/`) || href === `/${locale}`) return href;
    return `/${locale}${href.startsWith("/") ? href : `/${href}`}`;
  };

  const activeVehicle = workspace?.vehicles.find((vehicle) => vehicle.id === workspace.activeVehicleId) ?? workspace?.vehicles[0];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Polished Profile Hero Banner (Shown on Main Profile View) */}
      {section === "menu" ? (
        <section className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3.5">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="relative flex size-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-lg font-extrabold text-white shadow-sm ring-4 ring-[var(--brand-soft)] sm:size-18">
              {auth?.user.avatarInitials ?? <User className="size-7" />}
              <span
                aria-hidden="true"
                className="absolute -bottom-1 -end-1 size-4 rounded-full border-2 border-[var(--bg-surface)] bg-emerald-500"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-extrabold tracking-tight text-[var(--text-primary)] sm:text-xl">
                  {auth?.user.displayName[locale]}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand-soft-text)]">
                  <ShieldCheck className="size-3" />
                  <span>{dict.roles[auth?.user.role ?? "driver"].label}</span>
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                <span dir="ltr" className="font-semibold text-[var(--text-secondary)]">
                  {auth?.user.handle}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3 text-[var(--brand-primary)]" />
                  <span>{auth?.user.governorate[locale]}</span>
                </span>
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setEditProfileOpen(true)}
            className="h-9 rounded-xl bg-[var(--bg-surface)] px-3.5 text-xs font-bold shadow-2xs"
          >
            <Pencil className="size-3.5 text-[var(--brand-primary)]" />
            <span>{isAr ? "تعديل الحساب" : "Edit profile"}</span>
          </Button>
        </div>

        <dl className="mt-4 grid gap-3 rounded-2xl bg-[var(--bg-surface-subtle)] p-3 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs text-[var(--text-muted)]">{isAr ? "البريد الإلكتروني" : "Email address"}</dt>
            <dd className="break-all font-semibold"><bdi>{auth?.user.email ?? "—"}</bdi></dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-[var(--text-muted)]">{isAr ? "العربية النشطة" : "Active vehicle"}</dt>
            <dd className="font-semibold">{activeVehicle?.nickname || activeVehicle?.makeModel || (isAr ? "مفيش عربية مضافة" : "No vehicle added")}</dd>
          </div>
        </dl>
        {googleAvailable && (
          <Button asChild variant="outline" className="mt-4">
            <a href={getApiBaseUrl() + "/auth/google/start?" + new URLSearchParams({ locale, intent: "link" })}>
              {isAr ? "ربط حساب Google" : "Link Google account"}
            </a>
          </Button>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)]/70 pt-3.5">
          <Link
            href={`/${locale}/driver/vehicles`}
            className="rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/85 p-2.5 text-center transition-colors hover:border-[var(--brand-primary)]"
          >
            <p className="text-lg font-extrabold leading-tight text-[var(--text-primary)]">
              {workspace?.vehicles.length ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-[var(--text-muted)]">
              {isAr ? "المركبات" : "Vehicles"}
            </p>
          </Link>
          <Link
            href={`/${locale}/driver/bookings`}
            className="rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/85 p-2.5 text-center transition-colors hover:border-[var(--brand-primary)]"
          >
            <p className="text-lg font-extrabold leading-tight text-[var(--text-primary)]">
              {bookings.length}
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-[var(--text-muted)]">
              {isAr ? "الحجوزات" : "Bookings"}
            </p>
          </Link>
          <button
            type="button"
            onClick={() => setSection("notifications")}
            className="cursor-pointer rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/85 p-2.5 text-center transition-colors hover:border-[var(--brand-primary)]"
          >
            <p
              className={`text-lg font-extrabold leading-tight ${
                unreadCount > 0
                  ? "text-[var(--brand-primary)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {unreadCount}
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-[var(--text-muted)]">
              {isAr ? "إشعار جديد" : "Unread"}
            </p>
          </button>
        </div>
        </section>
      ) : (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSection("menu")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-secondary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
          >
            <BackChevron className="size-3.5" />
            <span>{isAr ? "العودة لحسابي" : "Back to My account"}</span>
          </button>
        </div>
      )}

      {/* GROUPED NATIVE-STYLE ACCOUNT MENU */}
      {section === "menu" ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="px-1 text-xs font-extrabold tracking-wide text-[var(--text-muted)]">
              {isAr ? "المركبة والخدمات" : "Vehicles & Services"}
            </p>
            <div className="divide-y divide-[var(--border-subtle)]/75 overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
              {[
                {
                  label: isAr ? "مركباتي" : "My vehicles",
                  count: workspace?.vehicles.length ?? 0,
                  href: `/${locale}/driver/vehicles`,
                  icon: Car,
                },
                {
                  label: isAr ? "سجل الخدمات والفواتير" : "Service history",
                  count: bookings.length,
                  href: `/${locale}/driver/bookings`,
                  icon: History,
                },
                {
                  label: isAr ? "العناوين المحفوظة" : "Saved addresses",
                  count: addresses.length,
                  onClick: () => setSection("addresses"),
                  icon: MapPin,
                },
                {
                  label: isAr ? "طرق الدفع" : "Payment methods",
                  count: cards.length,
                  onClick: () => setSection("payments"),
                  icon: CreditCard,
                },
              ].map((item) => {
                const Icon = item.icon;
                const inner = (
                  <>
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                        <Icon className="size-4" />
                      </span>
                      <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--text-secondary)]">
                        {item.count}
                      </span>
                      <Chevron className="size-4 text-[var(--text-muted)]" />
                    </span>
                  </>
                );
                const rowCls =
                  "flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[var(--bg-surface-subtle)]/70";
                return item.href ? (
                  <Link key={item.label} href={item.href} className={rowCls}>
                    {inner}
                  </Link>
                ) : (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className={rowCls}
                  >
                    {inner}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-xs font-extrabold tracking-wide text-[var(--text-muted)]">
              {isAr ? "الإشعارات والتفضيلات" : "Alerts & Preferences"}
            </p>
            <div className="divide-y divide-[var(--border-subtle)]/75 overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
              <button
                type="button"
                onClick={() => setSection("notifications")}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[var(--bg-surface-subtle)]/70"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                    <Bell className="size-4" />
                  </span>
                  <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {isAr ? "الإشعارات" : "Notifications"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {unreadCount > 0 ? (
                    <span className="rounded-full bg-[var(--brand-primary)] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                      {isAr ? `${unreadCount} جديد` : `${unreadCount} new`}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-muted)]">
                      {notifications.length}
                    </span>
                  )}
                  <Chevron className="size-4 text-[var(--text-muted)]" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSection("appearance")}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[var(--bg-surface-subtle)]/70"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                    <Globe className="size-4" />
                  </span>
                  <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {isAr ? "اللغة والمظهر" : "Language & appearance"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-muted)]">
                    {isAr ? "العربية" : "English"} ·{" "}
                    {theme === "dark"
                      ? isAr
                        ? "داكن"
                        : "Dark"
                      : isAr
                        ? "فاتح"
                        : "Light"}
                  </span>
                  <Chevron className="size-4 text-[var(--text-muted)]" />
                </span>
              </button>

              <Link
                href={`/${locale}/driver/assistant`}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[var(--bg-surface-subtle)]/70"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                    <HelpCircle className="size-4" />
                  </span>
                  <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {isAr ? "المساعدة والدعم" : "Help & support"}
                  </span>
                </span>
                <Chevron className="size-4 text-[var(--text-muted)]" />
              </Link>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOut(locale)}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-4 py-3.5 text-sm font-bold text-[var(--status-critical-text)] transition-opacity hover:opacity-90"
          >
            <LogOut className="size-4" />
            <span>{isAr ? "تسجيل الخروج" : "Log out"}</span>
          </button>
        </div>
      ) : null}

      {/* SAVED ADDRESSES SECTION */}
      {section === "addresses" ? (
        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-lg font-extrabold">
            {isAr ? "العناوين المحفوظة" : "Saved addresses"}
          </h2>
          <div className="space-y-2.5">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-surface-subtle)] p-3.5 text-sm"
              >
                <div>
                  <p className="font-extrabold">{addr.label}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {addr.addressLine}, {addr.city}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Delete address"
                  onClick={async () => {
                    await consumerAccountService.deleteAddress(addr.id);
                    setAddresses(await consumerAccountService.listAddresses());
                  }}
                  className="text-[var(--status-critical-text)]"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={(e) => void handleAddAddress(e)} className="space-y-2.5 pt-2">
            <Input
              value={newAddrLabel}
              onChange={(e) => setNewAddrLabel(e.target.value)}
              placeholder={isAr ? "الاسم (المنزل / العمل)" : "Label (Home / Work)"}
            />
            <Input
              value={newAddrLine}
              onChange={(e) => setNewAddrLine(e.target.value)}
              placeholder={isAr ? "الشارع والمنطقة" : "Street address"}
              required
            />
            <Input
              value={newAddrCity}
              onChange={(e) => setNewAddrCity(e.target.value)}
              placeholder={isAr ? "المدينة" : "City"}
              required
            />
            <Button type="submit" className="h-11 w-full rounded-2xl font-bold">
              <Plus className="size-4" />
              <span>{isAr ? "حفظ العنوان" : "Add address"}</span>
            </Button>
          </form>
        </section>
      ) : null}

      {/* PAYMENT METHODS SECTION */}
      {section === "payments" && apiMode ? (
        <p className="text-sm">{isAr ? "الدفع نقدًا للورشة بعد الخدمة." : "Pay the workshop in cash after the service."}</p>
      ) : null}
      {section === "payments" && !apiMode ? (
        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-lg font-extrabold">
            {isAr ? "طرق الدفع" : "Payment methods"}
          </h2>
          <div className="space-y-2.5">
            {cards.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-2xl bg-[var(--bg-surface-subtle)] p-3.5 text-sm"
              >
                <div>
                  <p className="font-extrabold" dir="ltr">
                    {c.brand} •••• {c.last4}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]" dir="ltr">
                    Exp {c.expiry}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await consumerAccountService.deleteCard(c.id);
                    setCards(await consumerAccountService.listCards());
                  }}
                  className="text-[var(--status-critical-text)]"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={(e) => void handleAddCard(e)} className="space-y-2.5 pt-2">
            <Input
              value={newCardNumber}
              onChange={(e) => setNewCardNumber(e.target.value)}
              placeholder="4242 •••• •••• 4242"
              dir="ltr"
              required
            />
            <Input
              value={newCardExp}
              onChange={(e) => setNewCardExp(e.target.value)}
              placeholder="MM/YY"
              dir="ltr"
              required
            />
            <Button type="submit" className="h-11 w-full rounded-2xl font-bold">
              <Plus className="size-4" />
              <span>{isAr ? "إضافة بطاقة تجريبية" : "Add demo card"}</span>
            </Button>
          </form>
        </section>
      ) : null}

      {/* NOTIFICATIONS CENTER SECTION */}
      {section === "notifications" ? (
        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs">
                <Bell className="size-4.5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
                    {isAr ? "الإشعارات" : "Notifications"}
                  </h2>
                  {unreadCount > 0 ? (
                    <span className="rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--brand-soft-text)]">
                      {isAr ? `${unreadCount} غير مقروء` : `${unreadCount} unread`}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {isAr
                    ? "تحديثات الحجوزات، نتائج الفحص، والتنبيهات الفورية"
                    : "Booking updates, scan alerts & live status updates"}
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
              className="h-9 rounded-xl px-3 text-xs font-bold"
            >
              <CheckCheck className="size-3.5 text-[var(--brand-primary)]" />
              <span>{isAr ? "تحديد الكل كمقروء" : "Mark all read"}</span>
            </Button>
          </div>

          {/* All / Unread Segmented Tabs */}
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/75 p-1">
            <button
              type="button"
              onClick={() => setNotifFilter("all")}
              className={`cursor-pointer rounded-xl py-2 text-xs font-bold transition-colors ${
                notifFilter === "all"
                  ? "bg-[var(--brand-primary)] text-white shadow-2xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isAr
                ? `الكل (${notifications.length})`
                : `All (${notifications.length})`}
            </button>
            <button
              type="button"
              onClick={() => setNotifFilter("unread")}
              className={`cursor-pointer rounded-xl py-2 text-xs font-bold transition-colors ${
                notifFilter === "unread"
                  ? "bg-[var(--brand-primary)] text-white shadow-2xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isAr
                ? `غير مقروء (${unreadCount})`
                : `Unread (${unreadCount})`}
            </button>
          </div>

          {filteredNotifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/60 p-6 text-center">
              <span className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                <Bell className="size-5" />
              </span>
              <p className="mt-3 text-sm font-extrabold text-[var(--text-primary)]">
                {notifFilter === "unread"
                  ? isAr
                    ? "تمت قراءة جميع الإشعارات"
                    : "You're all caught up!"
                  : isAr
                    ? "لا توجد إشعارات بعد"
                    : "No notifications yet"}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {isAr
                  ? "ستظهر هنا تحديثات الحجوزات ونتائج الفحص الجديدة."
                  : "Booking progress and new scan insights will appear here."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredNotifications.map((n) => {
                const CategoryIcon =
                  n.category === "booking"
                    ? CalendarCheck
                    : n.category === "diagnostic"
                      ? Cpu
                      : n.category === "promo"
                        ? Sparkles
                        : ShieldCheck;
                const categoryLabel =
                  n.category === "booking"
                    ? isAr
                      ? "الحجوزات"
                      : "Booking"
                    : n.category === "diagnostic"
                      ? isAr
                        ? "فحص الأعطال"
                        : "Diagnostic"
                      : n.category === "promo"
                        ? isAr
                          ? "عروض"
                          : "Offer"
                        : isAr
                          ? "النظام"
                          : "System";
                const resolvedHref = resolveNotifHref(n.href);
                const cardBody = (
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        n.unread
                          ? "bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs"
                          : "bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                      }`}
                    >
                      <CategoryIcon className="size-4.5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand-primary)] shadow-2xs">
                            {categoryLabel}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                            <Clock className="size-3" />
                            <span>{formatNotifDate(n.createdAt)}</span>
                          </span>
                        </div>
                        {n.unread ? (
                          <span
                            aria-label={isAr ? "غير مقروء" : "Unread"}
                            className="size-2.5 shrink-0 rounded-full bg-[var(--brand-primary)] ring-4 ring-[var(--brand-soft)]"
                          />
                        ) : null}
                      </div>

                      <p className="mt-1.5 text-sm font-extrabold text-[var(--text-primary)]">
                        {n.title[locale]}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {n.body[locale]}
                      </p>

                      {resolvedHref ? (
                        <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-primary)]">
                          <span>{isAr ? "عرض التفاصيل" : "View details"}</span>
                          <Chevron className="size-3.5" />
                        </span>
                      ) : null}
                    </div>
                  </div>
                );

                const itemCls = `block w-full rounded-2xl border p-3.5 text-start transition-all sm:p-4 ${
                  n.unread
                    ? "border-[var(--brand-primary)]/45 bg-[var(--brand-soft)]/35 shadow-2xs ring-1 ring-[var(--brand-primary)]/10 hover:border-[var(--brand-primary)]"
                    : "border-[var(--border-subtle)]/85 bg-[var(--bg-surface-subtle)]/75 hover:border-[var(--brand-primary)]/35 hover:bg-[var(--bg-surface)]"
                }`;

                return resolvedHref ? (
                  <Link
                    key={n.id}
                    href={resolvedHref}
                    onClick={() => {
                      if (n.unread) void handleMarkOneRead(n.id);
                    }}
                    className={itemCls}
                  >
                    {cardBody}
                  </Link>
                ) : (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (n.unread) void handleMarkOneRead(n.id);
                    }}
                    className={`${itemCls} cursor-pointer`}
                  >
                    {cardBody}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* LANGUAGE & APPEARANCE SECTION */}
      {section === "appearance" ? (
        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-lg font-extrabold">
            {isAr ? "اللغة والمظهر" : "Language & appearance"}
          </h2>

          <div className="flex items-center justify-between rounded-2xl bg-[var(--bg-surface-subtle)] p-4">
            <span className="text-sm font-bold">
              {isAr ? "لغة التطبيق" : "App language"}
            </span>
            <React.Suspense fallback={null}>
              <LanguageSwitcher
                locale={locale}
                label={dict.common.languageLabel}
              />
            </React.Suspense>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-[var(--bg-surface-subtle)] p-4">
            <span className="text-sm font-bold">
              {isAr ? "وضع العرض" : "Theme mode"}
            </span>
            <div className="inline-flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={theme === "light" ? "primary" : "outline"}
                onClick={() => setTheme("light")}
                className="rounded-xl"
              >
                <Sun className="size-3.5" />
                <span>{isAr ? "فاتح" : "Light"}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={theme === "dark" ? "primary" : "outline"}
                onClick={() => setTheme("dark")}
                className="rounded-xl"
              >
                <Moon className="size-3.5" />
                <span>{isAr ? "داكن" : "Dark"}</span>
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="pref-distance" className="text-xs font-bold text-[var(--text-muted)]">
                {isAr ? "وحدة المسافة" : "Distance unit"}
              </label>
              <Select
                value={distanceUnit}
                onValueChange={(v) => setDistanceUnit(v as DistanceUnit)}
              >
                <SelectTrigger id="pref-distance" className="rounded-2xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="km">km</SelectItem>
                  <SelectItem value="mi">mi</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pref-protocol" className="text-xs font-bold text-[var(--text-muted)]">
                {isAr ? "بروتوكول الفحص الافتراضي" : "Default OBD protocol"}
              </label>
              <Select
                value={protocol}
                onValueChange={(v) =>
                  setProtocol(v as ObdProtocolPreference)
                }
              >
                <SelectTrigger id="pref-protocol" className="rounded-2xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto_ble">Bluetooth / BLE</SelectItem>
                  <SelectItem value="elm327_wifi">Wi-Fi Adapter</SelectItem>
                  <SelectItem value="manual">Manual / USB</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            type="button"
            onClick={() => void handleSavePreferences()}
            className="h-11 w-full rounded-2xl font-bold"
          >
            {isAr ? "حفظ الإعدادات" : "Save preferences"}
          </Button>
        </section>
      ) : null}

      {/* EDIT PROFILE DIALOG */}
      <Dialog open={editProfileOpen} onOpenChange={setEditProfileOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "تعديل الملف الشخصي" : "Edit profile"}
            </DialogTitle>
            <DialogDescription>
              {isAr
                ? "حدث اسمك ومنطقتك في الجلسة الحالية"
                : "Update your name and governorate in the demo session"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
            <Input
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder={isAr ? "الاسم الكامل" : "Full name"}
              required
            />
            <Input
              value={govEn}
              onChange={(e) => setGovEn(e.target.value)}
              placeholder={isAr ? "المحافظة" : "Governorate"}
            />
            <Button type="submit" className="h-11 w-full rounded-2xl font-bold">
              {isAr ? "حفظ التعديلات" : "Save changes"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
