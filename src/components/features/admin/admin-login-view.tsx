"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Crown,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/shared/auth-provider";
import { useFeedback } from "@/components/shared/feedback-provider";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { LoadingState } from "@/components/shared/states";
import { useTheme } from "@/components/shared/theme-provider";
import { VeyroLogo } from "@/components/shared/veyro-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { getDefaultRouteForRole } from "@/lib/auth/permissions";
import { DataLayerError } from "@/lib/data/rules";
import { authService } from "@/lib/data/services";
import type { DemoUser, Locale } from "@/types/veyro";

interface AdminLoginViewProps {
  locale: Locale;
  dict: AppDictionary;
}

function getSafeAdminNext(nextRaw: string | null, locale: Locale): string | null {
  if (!nextRaw) return null;
  if (!nextRaw.startsWith(`/${locale}/admin`) || nextRaw.startsWith("//")) {
    return null;
  }
  if (nextRaw === `/${locale}/admin/login`) return null;
  return nextRaw;
}

export function AdminLoginView({ locale, dict }: AdminLoginViewProps) {
  const searchParams = useSearchParams();
  const {
    auth,
    apiMode,
    isHydrated,
    sessionNotice,
    signInAsDemoUser,
    signInWithCredentials,
    signOut,
  } = useAuth();
  const { notify } = useFeedback();
  const { theme, toggleTheme } = useTheme();
  const isAr = locale === "ar";
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const nextParam = getSafeAdminNext(searchParams.get("next"), locale);
  const signedOut = searchParams.get("signedOut") === "1";
  const reasonParam = searchParams.get("reason");

  const [staffUsers, setStaffUsers] = React.useState<DemoUser[]>([]);
  const [loading, setLoading] = React.useState(!apiMode);
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState(
    apiMode ? "" : "nadia@veyro.admin",
  );
  const [password, setPassword] = React.useState(apiMode ? "" : "••••••••");

  React.useEffect(() => {
    if (apiMode) {
      setLoading(false);
      return;
    }
    let active = true;
    void authService
      .listDemoUsers()
      .then((list) => {
        if (active) {
          setStaffUsers(
            list.filter((u) => u.role === "admin" || u.role === "owner"),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiMode]);

  const navigateHard = (destination: string) => {
    window.location.assign(destination);
  };

  const handleStaffSignIn = async (userId: string) => {
    setBusy(true);
    setFormError(null);
    try {
      const nextAuth = await signInAsDemoUser(userId);
      notify({
        tone: "success",
        title: isAr ? "تم تسجيل دخول المشرف" : "Admin session started",
        description: nextAuth.user.displayName[locale],
      });
      navigateHard(
        nextParam ?? getDefaultRouteForRole(locale, nextAuth.user.role),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      const nextAuth = await signInWithCredentials({
        identifier: email.trim(),
        password,
        portal: "admin",
      });
      notify({
        tone: "success",
        title: isAr ? "تم تسجيل دخول المشرف" : "Admin session started",
        description: nextAuth.user.displayName[locale],
      });
      navigateHard(
        nextParam ?? getDefaultRouteForRole(locale, nextAuth.user.role),
      );
    } catch (error) {
      const message =
        error instanceof DataLayerError
          ? error.localizedMessage[locale]
          : isAr
            ? "تعذر تسجيل الدخول إلى بوابة الإدارة."
            : "Unable to sign into the Admin Portal.";
      setFormError(message);
      notify({
        tone: "error",
        title: isAr ? "فشل تسجيل الدخول" : "Admin sign-in failed",
        description: message,
      });
    } finally {
      setBusy(false);
    }
  };

  if (!isHydrated || loading) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <LoadingState rows={4} />
      </div>
    );
  }

  const isStaffSignedIn =
    auth && (auth.user.role === "admin" || auth.user.role === "owner");

  const adminReasonBanner =
    reasonParam === "suspended"
      ? sessionNotice?.[locale] ??
        (isAr
          ? "هذا الحساب الإداري موقوف حالياً."
          : "This staff account is currently suspended.")
      : reasonParam === "expired"
        ? sessionNotice?.[locale] ??
          (isAr
            ? "انتهت صلاحية الجلسة الإدارية. يرجى تسجيل الدخول مجدداً."
            : "Your Admin session expired or was revoked. Sign in again.")
        : null;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <VeyroLogo size="md" />
          <span className="rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--brand-soft-text)]">
            {isAr ? "بوابة الإدارة" : "Admin Portal"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isAr ? "تبديل المظهر" : "Toggle theme"}
            className="inline-flex size-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            {theme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </button>
          <React.Suspense fallback={null}>
            <LanguageSwitcher
              locale={locale}
              label={dict.common.languageLabel}
            />
          </React.Suspense>
        </div>
      </header>

      <main className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-lg space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:mt-10 sm:p-9">
        {signedOut ? (
          <div className="flex items-center gap-2 rounded-2xl border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] px-4 py-3 text-sm font-medium text-[var(--status-healthy-text)]">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>
              {isAr
                ? "تم تسجيل الخروج من لوحة الإدارة بنجاح."
                : "Signed out of the Admin Portal cleanly."}
            </span>
          </div>
        ) : null}

        {adminReasonBanner ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs font-semibold text-[var(--status-warning-text)]"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{adminReasonBanner}</span>
          </div>
        ) : null}

        {isStaffSignedIn ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-4 py-3 text-sm">
            <div>
              <p className="font-bold text-[var(--brand-soft-text)]">
                {auth.user.displayName[locale]} ·{" "}
                {dict.roles[auth.user.role].label}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => navigateHard(nextParam ?? `/${locale}/admin`)}
                className="rounded-xl"
              >
                {isAr ? "دخول لوحة الإدارة" : "Open Admin Panel"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void signOut(locale)}
                className="rounded-xl"
              >
                {isAr ? "خروج" : "Sign out"}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
          <div className="mb-6 space-y-2">
            <div className="inline-flex size-11 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <LockKeyhole className="size-5" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {isAr ? "دخول لوحة الإدارة" : "Admin & Owner Sign In"}
            </h1>
            <p className="text-sm text-[var(--text-muted)]">
              {isAr
                ? "بوابة مستقلة لإدارة المراكز، مراجعة الخدمات، التصنيفات، وسجل التدقيق."
                : "Dedicated operations portal separated from customer accounts."}
            </p>
          </div>

          {formError ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-critical-text)]"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{formError}</span>
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleFormSubmit(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="staff-email" className="text-xs font-semibold text-[var(--text-secondary)]">
                {isAr ? "البريد الإداري" : "Admin email or handle"}
              </label>
              <Input id="staff-email" autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@veyro.admin"
                dir="ltr"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="staff-password" className="text-xs font-semibold text-[var(--text-secondary)]">
                {isAr ? "كلمة المرور" : "Password"}
              </label>
              <Input id="staff-password" autoComplete="current-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isAr ? "أدخل كلمة المرور" : "Enter password"}
                required
              />
            </div>

            <Button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-2xl text-base font-bold"
            >
              {busy
                ? isAr
                  ? "جاري التحقق..."
                  : "Signing in..."
                : isAr
                  ? "دخول لوحة الإدارة"
                  : "Sign in to Admin Portal"}
            </Button>
          </form>

          {apiMode && (
            <Link href={"/" + locale + "/auth?mode=forgot"} className="mt-3 inline-block text-sm font-semibold text-[var(--brand-primary)] underline">
              {isAr ? "نسيت كلمة المرور؟" : "Forgot password?"}
            </Link>
          )}

          {!apiMode ? (
            <div className="mt-6 space-y-2.5 border-t border-[var(--border-subtle)] pt-5">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {isAr ? "حسابات الإدارة التجريبية" : "Staff Demo Accounts"}
              </p>
              {staffUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  disabled={!user.active || busy}
                  onClick={() => void handleStaffSignIn(user.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-start transition-colors hover:border-[var(--brand-primary)] disabled:opacity-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white">
                      {user.role === "owner" ? (
                        <Crown className="size-4" />
                      ) : (
                        <ShieldCheck className="size-4" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold">
                          {user.displayName[locale]}
                        </span>
                        <StatusChip tone="info" withDot={false}>
                          {dict.roles[user.role].label}
                        </StatusChip>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        {user.summaryHint[locale]}
                      </p>
                    </div>
                  </div>
                  <ArrowIcon className="size-4 shrink-0 text-[var(--brand-primary)]" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
