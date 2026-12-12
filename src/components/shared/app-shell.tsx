"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  Bot,
  Building2,
  CalendarCheck2,
  CalendarClock,
  Car,
  Wallet,
  ClipboardCheck,
  Crown,
  FileSpreadsheet,
  Headset,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserCircle2,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/shared/auth-provider";
import { useFeedback } from "@/components/shared/feedback-provider";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useTheme } from "@/components/shared/theme-provider";
import { VeyroLogo } from "@/components/shared/veyro-logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { consumerAccountService } from "@/lib/data/consumer-services";
import { cn } from "@/lib/utils";
import type { Locale, VeyroRole } from "@/types/veyro";

export type NavIconName =
  | "dashboard"
  | "car"
  | "activity"
  | "wrench"
  | "bot"
  | "settings"
  | "calendar"
  | "spreadsheet"
  | "users"
  | "shield"
  | "clipboard"
  | "building"
  | "support"
  | "crown";

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  car: Car,
  activity: Activity,
  wrench: Wrench,
  bot: Bot,
  settings: SlidersHorizontal,
  calendar: CalendarClock,
  spreadsheet: FileSpreadsheet,
  users: Users,
  shield: ShieldCheck,
  clipboard: ClipboardCheck,
  building: Building2,
  support: Headset,
  crown: Crown,
};

export interface ShellNavItem {
  id: string;
  label: string;
  href?: string;
  icon: NavIconName;
  status: "available" | "upcoming";
}

interface AppShellProps {
  locale: Locale;
  role: Extract<VeyroRole, "driver" | "provider" | "admin">;
  roleLabel: string;
  roleLabels: Record<VeyroRole, string>;
  shellTitle: string;
  brandName: string;
  stageBadge: string;
  comingSoonLabel: string;
  devEntryLabel: string;
  authEntryLabel: string;
  signOutLabel: string;
  signOutSuccessTitle: string;
  languageLabel: string;
  openMenuLabel: string;
  closeMenuLabel: string;
  navItems: ShellNavItem[];
  headerBadge?: React.ReactNode;
  mobilePrimaryAction?: React.ReactNode;
  children: React.ReactNode;
}

function isNavHrefActive(
  pathname: string,
  locale: Locale,
  role: string,
  href: string,
) {
  const rootHref = `/${locale}/${role}`;
  if (href === rootHref) {
    return pathname === rootHref;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarNavContent({
  locale,
  role,
  roleLabel,
  brandName,
  signOutLabel,
  signOutSuccessTitle,
  navItems,
  pathname,
  onNavigate,
}: {
  locale: Locale;
  role: string;
  roleLabel: string;
  brandName: string;
  signOutLabel: string;
  signOutSuccessTitle: string;
  navItems: ShellNavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  const { auth, signOut } = useAuth();
  const { notify } = useFeedback();

  const handleSignOut = async () => {
    await signOut(locale);
    onNavigate?.();
    notify({ tone: "success", title: signOutSuccessTitle });
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-[var(--text-primary)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
        <Link href={`/${locale}/${role}`} onClick={onNavigate} aria-label={brandName}>
          <VeyroLogo size="md" />
        </Link>
        <span className="rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-soft-text)]">
          {roleLabel}
        </span>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = ICONS[item.icon];
          const active = item.href
            ? isNavHrefActive(pathname, locale, role, item.href)
            : false;
          if (!item.href || item.status === "upcoming") return null;
          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-[var(--brand-soft)] font-semibold text-[var(--brand-soft-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-[var(--border-subtle)] p-3">
        {auth ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleSignOut()}
            className="w-full justify-center text-[var(--status-critical-text)]"
          >
            <LogOut className="size-4" />
            <span>{signOutLabel}</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AppShell({
  locale,
  role,
  roleLabel,
  shellTitle,
  brandName,
  signOutLabel,
  signOutSuccessTitle,
  languageLabel,
  openMenuLabel,
  closeMenuLabel,
  navItems,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { auth, signOut } = useAuth();
  const { notify } = useFeedback();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [unreadCount, setUnreadCount] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    const syncUnread = () => {
      void consumerAccountService
        .listNotifications()
        .then((list) => {
          if (active) {
            setUnreadCount(list.filter((n) => n.unread).length);
          }
        })
        .catch(() => {
          if (active) setUnreadCount(0);
        });
    };
    syncUnread();
    window.addEventListener("veyro:notifications-updated", syncUnread);
    return () => {
      active = false;
      window.removeEventListener("veyro:notifications-updated", syncUnread);
    };
  }, [pathname, auth?.user.id]);

  const activeRoleLabel = auth
    ? auth.user.role === "owner"
      ? locale === "ar"
        ? "المالك"
        : "Owner"
      : roleLabel
    : roleLabel;

  const isDriver = role === "driver";

  const driverBottomTabs = [
    {
      id: "home",
      label: locale === "ar" ? "الرئيسية" : "Home",
      href: `/${locale}/driver`,
      icon: Home,
      isActive:
        pathname === `/${locale}/driver` ||
        pathname.startsWith(`/${locale}/driver/workshops`),
    },
    {
      id: "bookings",
      label: locale === "ar" ? "الحجوزات" : "Bookings",
      href: `/${locale}/driver/bookings`,
      icon: CalendarCheck2,
      isActive: pathname.startsWith(`/${locale}/driver/bookings`),
    },
    {
      id: "chat",
      label: locale === "ar" ? "المحادثات" : "Chat",
      href: `/${locale}/driver/assistant`,
      icon: MessageCircle,
      isActive: pathname.startsWith(`/${locale}/driver/assistant`),
    },
    {
      id: "scanning",
      label: locale === "ar" ? "الفحص" : "Scanning",
      href: `/${locale}/driver/scans`,
      icon: Search,
      isActive:
        pathname.startsWith(`/${locale}/driver/scans`) ||
        pathname.startsWith(`/${locale}/driver/reports`),
    },
    {
      id: "expenses",
      label: locale === "ar" ? "المصاريف" : "Expenses",
      href: `/${locale}/driver/expenses`,
      icon: Wallet,
      isActive: pathname.startsWith(`/${locale}/driver/expenses`),
    },
  ];

  const handleHeaderSignOut = async () => {
    await signOut(locale);
    notify({ tone: "success", title: signOutSuccessTitle });
  };

  // CONSUMER DRIVER SHELL -> Adaptive: Native Mobile App on Phone/Tablet + Full Web App on Desktop
  if (isDriver) {
    return (
      <div className="flex min-h-dvh w-full min-w-0 flex-col bg-transparent text-[var(--text-primary)]">
        {/* Adaptive Sticky Top Header with Soft Glass Illumination */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/85 shadow-[var(--shadow-xs)] backdrop-blur-md print-hidden">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
            <Link
              href={`/${locale}/driver`}
              aria-label="VEYRO Home"
              className="shrink-0 transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <VeyroLogo size="md" />
            </Link>

            {/* Desktop Horizontal Tabs (lg+) */}
            <nav
              aria-label="Primary navigation"
              className="veyro-glass-nav hidden items-center gap-1 rounded-2xl p-1 lg:flex"
            >
              {driverBottomTabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <Link
                    key={tab.id}
                    href={tab.href}
                    aria-current={tab.isActive ? "page" : undefined}
                    className={cn(
                      "veyro-glass-tab inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold",
                      tab.isActive
                        ? "veyro-glass-tab-active"
                        : "text-[var(--text-secondary)]",
                    )}
                  >
                    <Icon className="size-4" />
                    <span>{tab.label}</span>
                  </Link>
                );
              })}
              <Link
                href={`/${locale}/driver/vehicles`}
                aria-current={pathname.startsWith(`/${locale}/driver/vehicles`) ? "page" : undefined}
                className={cn(
                  "veyro-glass-tab inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold",
                  pathname.startsWith(`/${locale}/driver/vehicles`)
                    ? "veyro-glass-tab-active"
                    : "text-[var(--text-secondary)]",
                )}
              >
                <Car className="size-4" />
                <span>{locale === "ar" ? "سياراتي" : "Vehicles"}</span>
              </Link>
            </nav>

            {/* Right Controls: Theme + Language + Bell + Avatar visible on ALL devices */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-2xs transition-all hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] active:scale-95 sm:size-9"
              >
                {theme === "dark" ? (
                  <Sun className="size-4 text-amber-400" />
                ) : (
                  <Moon className="size-4" />
                )}
              </button>

              <React.Suspense fallback={null}>
                <LanguageSwitcher locale={locale} label={languageLabel} />
              </React.Suspense>

              <Link
                href={`/${locale}/driver/account?section=notifications`}
                aria-label={locale === "ar" ? "الإشعارات" : "Notifications"}
                className="relative inline-flex size-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs transition-all hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] active:scale-95 sm:size-9"
              >
                <Bell className="size-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -end-1 -top-1 flex min-w-4.5 items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 text-[10px] font-extrabold leading-4 text-white ring-2 ring-[var(--bg-surface)]">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </Link>

              <Link
                href={`/${locale}/driver/account`}
                aria-label={locale === "ar" ? "حسابي" : "My account"}
                className="inline-flex size-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs transition-all hover:border-[var(--brand-primary)] active:scale-95 sm:size-9"
              >
                {auth?.user.avatarInitials ? (
                  <span className="flex size-full items-center justify-center rounded-full bg-gradient-to-br from-[#007bff] to-[#0056d6] text-[11px] font-extrabold text-white">
                    {auth.user.avatarInitials}
                  </span>
                ) : (
                  <UserCircle2 className="size-5" />
                )}
              </Link>
            </div>
          </div>
        </header>

        {/* Responsive Main Workspace with Smooth Page Entrance */}
        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 pb-[calc(var(--veyro-dock-offset)+5.25rem)] pt-4 sm:px-6 lg:py-8">
          <div key={pathname} className="veyro-page-enter min-w-0">
            {children}
          </div>
        </main>

        {/* Mobile/Tablet Bottom Tabs (Visible below lg desktop nav) */}
        <nav
          aria-label={
            locale === "ar" ? "التنقل السفلي" : "Mobile bottom navigation"
          }
          className="veyro-glass-nav veyro-glass-dock fixed inset-x-3 bottom-[var(--veyro-dock-offset)] z-40 mx-auto max-w-md rounded-[1.4rem] p-1.5 lg:hidden print-hidden"
        >
          <div className="grid grid-cols-5 gap-0.5 sm:gap-1">
            {driverBottomTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  aria-current={tab.isActive ? "page" : undefined}
                  className={cn(
                    "veyro-glass-tab flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-[1rem] px-0.5 py-2 text-center text-xs leading-tight font-bold",
                    tab.isActive
                      ? "veyro-glass-tab-active"
                      : "text-[var(--text-secondary)]",
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      "size-5 shrink-0 transition-transform duration-150",
                      tab.isActive && "scale-105",
                    )}
                    strokeWidth={tab.isActive ? 2.4 : 2}
                  />
                  <span className="max-w-full break-words text-[11px] sm:text-xs">{tab.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  // ADMIN PORTAL SHELL (Separate Operations Console)
  return (
    <div className="flex min-h-dvh bg-transparent text-[var(--text-primary)]">
      <aside className="hidden w-[16.5rem] shrink-0 border-e border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:block print-hidden">
        <div className="sticky top-0 h-dvh">
          <SidebarNavContent
            locale={locale}
            role={role}
            roleLabel={activeRoleLabel}
            brandName={brandName}
            signOutLabel={signOutLabel}
            signOutSuccessTitle={signOutSuccessTitle}
            navItems={navItems}
            pathname={pathname}
          />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/85 shadow-[var(--shadow-xs)] backdrop-blur-md print-hidden">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    aria-label={openMenuLabel}
                    className="inline-flex size-9 items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] lg:hidden"
                  >
                    <Menu className="size-5" />
                  </button>
                </SheetTrigger>
                <SheetContent side="start" closeLabel={closeMenuLabel} className="p-0">
                  <SheetTitle className="sr-only">{shellTitle}</SheetTitle>
                  <SheetDescription className="sr-only">
                    {activeRoleLabel}
                  </SheetDescription>
                  <SidebarNavContent
                    locale={locale}
                    role={role}
                    roleLabel={activeRoleLabel}
                    brandName={brandName}
                    signOutLabel={signOutLabel}
                    signOutSuccessTitle={signOutSuccessTitle}
                    navItems={navItems}
                    pathname={pathname}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </SheetContent>
              </Sheet>

              <Link href={`/${locale}/${role}`} aria-label={brandName}>
                <VeyroLogo size="md" />
              </Link>

              <span className="hidden rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-soft-text)] sm:inline-flex">
                {activeRoleLabel}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
                }
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-2xs transition-all hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] active:scale-95 sm:size-9"
              >
                {theme === "dark" ? (
                  <Sun className="size-4 text-amber-400" />
                ) : (
                  <Moon className="size-4" />
                )}
              </button>

              <React.Suspense fallback={null}>
                <LanguageSwitcher locale={locale} label={languageLabel} />
              </React.Suspense>

              {auth ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleHeaderSignOut()}
                  className="hidden rounded-full sm:inline-flex"
                >
                  <LogOut className="size-3.5" />
                  <span>{signOutLabel}</span>
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <div key={pathname} className="veyro-page-enter min-w-0">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
