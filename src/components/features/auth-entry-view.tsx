"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Moon,
  Sun,
  UserCheck,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/components/shared/auth-provider";
import { useFeedback } from "@/components/shared/feedback-provider";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { LoadingState } from "@/components/shared/states";
import { useTheme } from "@/components/shared/theme-provider";
import { VeyroLogo } from "@/components/shared/veyro-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { getDefaultRouteForRole } from "@/lib/auth/permissions";
import { consumerAuthExtras } from "@/lib/data/consumer-services";
import { veyroHttpRequest, type ApiAuthCapabilities } from "@/lib/data/http-client";
import { DataLayerError } from "@/lib/data/rules";
import { getApiBaseUrl } from "@/lib/data/repository-mode";
import { authService, demoStoreService } from "@/lib/data/services";
import type { DemoUser, Locale, VeyroRole } from "@/types/veyro";

interface AuthEntryViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type AuthScreenMode = "sign_in" | "register" | "forgot" | "otp" | "reset";
type PublicSignupRole = "driver" | "provider";

function getSafeNextPath(
  nextRaw: string | null,
  locale: Locale,
  role?: VeyroRole,
): string | null {
  if (!nextRaw || nextRaw.startsWith("//")) return null;
  if (role === "provider") {
    return nextRaw.startsWith(`/${locale}/provider`) ? nextRaw : null;
  }
  if (role === "driver") {
    return nextRaw.startsWith(`/${locale}/driver`) ? nextRaw : null;
  }
  if (
    nextRaw.startsWith(`/${locale}/driver`) ||
    nextRaw.startsWith(`/${locale}/provider`)
  ) {
    return nextRaw;
  }
  return null;
}

export function AuthEntryView({ locale, dict }: AuthEntryViewProps) {
  const searchParams = useSearchParams();
  const {
    auth,
    apiMode,
    isHydrated,
    sessionNotice,
    refreshAuth,
    signInAsDemoUser,
    signInWithCredentials,
    registerPublicAccount,
    registerProviderOnboardingWithCredentials,
    signOut,
  } = useAuth();
  const { notify } = useFeedback();
  const { theme, toggleTheme } = useTheme();
  const isAr = locale === "ar";
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const rawNextParam = searchParams.get("next");
  const signedOut = searchParams.get("signedOut") === "1";
  const reasonParam = searchParams.get("reason");
  const initialModeParam = searchParams.get("mode");
  const googleStatus = searchParams.get("google");
  const isGoogleLinkFlow = googleStatus === "existing";

  const [mode, setMode] = React.useState<AuthScreenMode>(
    initialModeParam === "register" || initialModeParam === "provider"
      ? "register"
      : initialModeParam === "reset" && apiMode ? "reset"
      : initialModeParam === "forgot" ? "forgot" : "sign_in",
  );
  const [registerRole, setRegisterRole] = React.useState<PublicSignupRole>(
    initialModeParam === "provider" ? "provider" : "driver",
  );
  const [users, setUsers] = React.useState<DemoUser[]>([]);
  const [loadingUsers, setLoadingUsers] = React.useState(!apiMode);
  const [capabilities, setCapabilities] =
    React.useState<ApiAuthCapabilities | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Sign-In Form (no pre-filled demo credentials in API mode)
  const [emailInput, setEmailInput] = React.useState(
    apiMode ? "" : "karim@veyro.demo",
  );
  const [passwordInput, setPasswordInput] = React.useState(
    apiMode ? "" : "••••••••",
  );

  // Register Form
  const [regName, setRegName] = React.useState("");
  const [regEmail, setRegEmail] = React.useState("");
  const [regPhone, setRegPhone] = React.useState("");
  const [regPassword, setRegPassword] = React.useState("");
  const [regTerms, setRegTerms] = React.useState(true);

  // Provider Onboarding Fields (used when registerRole === "provider")
  const [workshopNameEn, setWorkshopNameEn] = React.useState("");
  const [workshopNameAr, setWorkshopNameAr] = React.useState("");
  const [govEn, setGovEn] = React.useState("Cairo");
  const [govAr, setGovAr] = React.useState("القاهرة");
  const [addressSummary, setAddressSummary] = React.useState("");
  const [baysCount, setBaysCount] = React.useState("2");
  const [commercialRegRef, setCommercialRegRef] = React.useState("");
  const [diagnosticCapabilities, setDiagnosticCapabilities] = React.useState("");

  // Forgot & OTP (demo-only fallback when recovery channel is unavailable)
  const [resetEmail, setResetEmail] = React.useState("");
  const [resetToken, setResetToken] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [resetSent, setResetSent] = React.useState(false);

  React.useEffect(() => {
    if (initialModeParam !== "reset" || !apiMode) return;
    const token = window.location.hash.slice(1);
    if (token) {
      setResetToken(token);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    setMode("reset");
  }, [apiMode, initialModeParam]);

  React.useEffect(() => {
    const role = auth?.user.role;
    if (!apiMode || !isHydrated || signedOut || isGoogleLinkFlow ||
        initialModeParam === "reset" || (role !== "driver" && role !== "provider")) return;
    const target = getSafeNextPath(rawNextParam, locale, role) ??
      getDefaultRouteForRole(locale, role);
    window.location.replace(target);
  }, [apiMode, auth, initialModeParam, isGoogleLinkFlow, isHydrated, locale, rawNextParam, signedOut]);

  async function handleRecovery(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!apiMode) {
      setOtpCountdown(45);
      setMode("otp");
      return;
    }
    setBusy(true);
    try {
      await veyroHttpRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: resetEmail.trim(), locale }),
      });
      setResetSent(true);
    } catch (error) {
      setFormError(error instanceof DataLayerError ? error.localizedMessage[locale] : (isAr ? "تعذر إرسال الرابط." : "Could not request a reset link."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (newPassword !== confirmPassword) {
      setFormError(isAr ? "كلمتا المرور غير متطابقتين." : "The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await veyroHttpRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: resetToken, password: newPassword }),
      });
      setResetToken("");
      setNewPassword("");
      setConfirmPassword("");
      await refreshAuth();
      setMode("sign_in");
      notify({ tone: "success", title: isAr ? "تم تغيير كلمة المرور. سجّل الدخول." : "Password changed. Sign in to continue." });
    } catch (error) {
      setFormError(error instanceof DataLayerError ? error.localizedMessage[locale] : (isAr ? "تعذر تغيير كلمة المرور." : "Could not reset your password."));
    } finally {
      setBusy(false);
    }
  }
  const [otpDigits, setOtpDigits] = React.useState([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
  ]);
  const [otpCountdown, setOtpCountdown] = React.useState(45);

  React.useEffect(() => {
    if (initialModeParam === "register") {
      setMode("register");
    } else if (initialModeParam === "provider") {
      setMode("register");
      setRegisterRole("provider");
    }
  }, [initialModeParam]);

  React.useEffect(() => {
    if (mode !== "otp" || otpCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, otpCountdown]);

  React.useEffect(() => {
    let active = true;
    void authService
      .getAuthCapabilities()
      .then((caps) => {
        if (active) setCapabilities(caps);
      })
      .catch(() => {
        // Handled explicitly via fallback state below.
      });

    if (!apiMode) {
      void authService
        .listDemoUsers()
        .then((list) => {
          if (active) {
            setUsers(list.filter((u) => u.role === "driver" || u.role === "provider"));
          }
        })
        .finally(() => {
          if (active) setLoadingUsers(false);
        });
    } else {
      setLoadingUsers(false);
    }

    return () => {
      active = false;
    };
  }, [apiMode]);

  const enterApp = (role: VeyroRole, destination?: string | null) => {
    const safeTarget =
      getSafeNextPath(destination ?? null, locale, role) ??
      getDefaultRouteForRole(locale, role);
    window.location.assign(safeTarget);
  };

  const switchMode = (nextMode: AuthScreenMode) => {
    setFormError(null);
    setResetSent(false);
    setMode(nextMode);
  };

  const handleSignInSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      const nextAuth = await signInWithCredentials({
        identifier: emailInput.trim(),
        password: passwordInput,
        portal: "consumer",
      });
      notify({
        tone: "success",
        title: isAr ? "أهلاً بك في VEYRO" : "Welcome to VEYRO",
        description: nextAuth.user.displayName[locale],
      });
      if (!isGoogleLinkFlow) enterApp(nextAuth.user.role, rawNextParam);
    } catch (error) {
      const message =
        error instanceof DataLayerError
          ? error.localizedMessage[locale]
          : isAr
            ? "تعذر تسجيل الدخول. تحقق من البيانات وحاول مجدداً."
            : "Sign-in failed. Check your credentials and try again.";
      setFormError(message);
      notify({
        tone: "error",
        title: isAr ? "خطأ في تسجيل الدخول" : "Sign-in failed",
        description: message,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!regTerms) {
      const msg = isAr
        ? "يرجى الموافقة على الشروط والأحكام"
        : "Please accept the terms & conditions";
      setFormError(msg);
      notify({ tone: "error", title: msg });
      return;
    }
    if (regPhone && !/^01[0125][0-9]{8}$/.test(regPhone)) {
      const msg = isAr
        ? "رقم الموبايل لازم يكون ١١ رقم ويبدأ بـ 010 أو 011 أو 012 أو 015."
        : "Enter an 11-digit mobile number starting with 010, 011, 012 or 015.";
      setFormError(msg);
      return;
    }

    setBusy(true);
    try {
      if (apiMode || registerRole === "provider") {
        let nextAuth;
        if (registerRole === "provider" && (!apiMode || workshopNameEn.trim())) {
          nextAuth = await registerProviderOnboardingWithCredentials({
            contactName: regName,
            applicantName: regName,
            email: regEmail,
            password: regPassword,
            contactPhone: regPhone || undefined,
            workshopNameEn: workshopNameEn.trim(),
            workshopNameAr: workshopNameAr.trim() || workshopNameEn.trim(),
            governorateEn: govEn.trim() || "Cairo",
            governorateAr: govAr.trim() || "القاهرة",
            addressSummary:
              addressSummary.trim() || "Workshop address pending update",
            baysCount: Math.max(1, Number.parseInt(baysCount, 10) || 2),
            commercialRegRef: commercialRegRef.trim(),
            diagnosticCapabilities:
              diagnosticCapabilities.trim() || "OBD-II live ECU diagnostics",
            submitImmediately: true,
          });
        } else {
          nextAuth = await registerPublicAccount({
            fullName: regName,
            email: regEmail,
            phone: regPhone || undefined,
            password: regPassword,
            role: registerRole,
            acceptedTerms: regTerms,
          });
        }

        notify({
          tone: "success",
          title: isAr ? "تم إنشاء الحساب بنجاح" : "Account created",
          description: nextAuth.user.displayName[locale],
        });
        enterApp(nextAuth.user.role, rawNextParam);
        return;
      }

      // Demo mode preserves existing demo registration + OTP preview behavior
      await consumerAuthExtras.registerAccount({
        fullName: regName,
        email: regEmail,
        phone: regPhone,
        role: registerRole,
      });
      await refreshAuth();
      setMode("otp");
      setOtpCountdown(45);
      notify({
        tone: "success",
        title: isAr ? "تم إنشاء الحساب" : "Account created",
        description: isAr
          ? "أدخل رمز التحقق 123456 للمتابعة."
          : "Enter demo verification code 123456 to continue.",
      });
    } catch (error) {
      const msg =
        error instanceof DataLayerError
          ? error.localizedMessage[locale]
          : isAr
            ? "تعذر إنشاء الحساب. راجع البيانات."
            : "Registration failed. Check form details.";
      setFormError(msg);
      notify({
        tone: "error",
        title: isAr ? "تحقق من البيانات" : "Check form details",
        description: msg,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOtpVerify = (event: React.FormEvent) => {
    event.preventDefault();
    if (otpDigits.join("").length < 6) {
      notify({
        tone: "error",
        title: isAr ? "أدخل 6 أرقام كاملة" : "Enter the 6-digit code",
      });
      return;
    }
    notify({
      tone: "success",
      title: isAr ? "تم التحقق بنجاح" : "Verification complete",
    });
    enterApp(auth?.user.role ?? "driver", rawNextParam);
  };

  const handleDemoUserSignIn = async (userId: string) => {
    setBusy(true);
    try {
      const nextAuth = await signInAsDemoUser(userId);
      notify({
        tone: "success",
        title: dict.auth.signInSuccessTitle,
        description: nextAuth.user.displayName[locale],
      });
      enterApp(nextAuth.user.role, rawNextParam);
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemo = async () => {
    await demoStoreService.resetDataset();
    const refreshed = await authService.listDemoUsers();
    setUsers(refreshed.filter((u) => u.role === "driver" || u.role === "provider"));
    notify({
      tone: "info",
      title: isAr ? "تمت استعادة البيانات" : "Demo data restored",
    });
  };

  if (!isHydrated || loadingUsers) {
    return (
      <div className="mx-auto max-w-[430px] px-4 py-12">
        <LoadingState rows={5} />
      </div>
    );
  }

  const recoveryAvailable = apiMode
    ? Boolean(capabilities?.passwordRecovery.available)
    : true;
  const recoveryReason =
    capabilities?.passwordRecovery.reason[locale] ??
    (isAr
      ? "استعادة كلمة المرور غير متاحة حالياً لعدم تهيئة قناة إرسال."
      : "Password recovery is unavailable because no delivery channel is configured.");

  const consumerReasonBanner =
    reasonParam === "suspended"
      ? sessionNotice?.[locale] ??
        (isAr
          ? "تم إيقاف هذا الحساب ولا يمكنه الوصول إلى النظام حالياً."
          : "This account is currently suspended and cannot sign in.")
      : reasonParam === "expired"
        ? sessionNotice?.[locale] ??
          (isAr
            ? "انتهت صلاحية الجلسة أو تم إلغاؤها. سجل الدخول للمتابعة."
            : "Your session expired or was revoked. Sign in to continue.")
        : null;
  const googleIntent = auth ? "link" : mode === "register" ? "register" : "login";
  const showGoogle = apiMode && capabilities?.googleAvailable &&
    (!auth || auth.user.role === "driver" || auth.user.role === "provider") &&
    (mode === "sign_in" || (mode === "register" && registerRole === "driver"));
  const googleHref = showGoogle ? getApiBaseUrl() + "/auth/google/start?" + new URLSearchParams({
    locale, intent: googleIntent, accepted: regTerms ? "1" : "0",
  }) : "";

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 sm:px-6">
        {/* Responsive Top Header with VEYRO Logo */}
        <header className="flex items-center justify-between py-4 sm:py-5">
          <Link href={`/${locale}`} aria-label="VEYRO Home">
            <VeyroLogo size="md" />
          </Link>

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

        <main className="mx-auto my-auto w-full max-w-lg space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:p-9">
          {googleStatus && (
            <p role="alert" className="rounded-xl bg-[var(--status-warning-bg)] p-3 text-sm text-[var(--status-warning-text)]">
              {googleStatus === "existing"
                ? (isAr ? "ادخل بكلمة المرور أولًا، ثم اربط حساب Google من هنا." : "Sign in with your password first, then link your Google account here.")
                : googleStatus === "register"
                  ? (isAr ? "أنشئ حسابًا أولًا من صفحة التسجيل." : "Create a driver account from the sign-up form first.")
                  : (isAr ? "تعذر إكمال تسجيل الدخول عبر Google. حاول مرة أخرى." : "Google sign-in could not be completed. Try again.")}
            </p>
          )}
          {signedOut ? (
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-healthy-text)]">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{dict.auth.signedOutBanner}</span>
            </div>
          ) : null}

          {consumerReasonBanner ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-warning-text)]"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{consumerReasonBanner}</span>
            </div>
          ) : null}

          {auth &&
          (auth.user.role === "driver" || auth.user.role === "provider") ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-4 py-3 text-xs">
              <div>
                <p className="font-bold text-[var(--brand-soft-text)]">
                  {auth.user.displayName[locale]} ·{" "}
                  {dict.roles[auth.user.role].label}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => enterApp(auth.user.role, rawNextParam)}
                  className="h-8 rounded-xl px-3 text-xs"
                >
                  {isAr ? "فتح التطبيق" : "Open App"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void signOut(locale)}
                  className="h-8 rounded-xl px-3 text-xs"
                >
                  {isAr ? "خروج" : "Sign out"}
                </Button>
              </div>
            </div>
          ) : null}

          {/* SIGN IN VIEW */}
          {mode === "sign_in" ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold tracking-tight">
                  {isAr ? "أهلاً بعودتك!" : "Welcome Back!"}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  {isAr
                    ? "سجل الدخول للمتابعة إلى حسابك في VEYRO"
                    : "Sign in to continue to your VEYRO workspace"}
                </p>
              </div>

              {formError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-critical-text)]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              ) : null}

              <form
                onSubmit={(e) => void handleSignInSubmit(e)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label htmlFor="sign-in-email" className="text-xs font-semibold text-[var(--text-secondary)]">
                    {isAr ? "البريد الإلكتروني أو المعرف" : "Email or handle"}
                  </label>
                  <Input id="sign-in-email" autoComplete="username"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="name@example.com"
                    dir="ltr"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="sign-in-password" className="text-xs font-semibold text-[var(--text-secondary)]">
                      {isAr ? "كلمة المرور" : "Password"}
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                    >
                      {isAr ? "نسيت كلمة المرور؟" : "Forgot Password?"}
                    </button>
                  </div>
                  <Input id="sign-in-password" autoComplete="current-password"
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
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
                      ? "جاري الدخول..."
                      : "Signing in..."
                    : isAr
                      ? "تسجيل الدخول"
                      : "Sign In"}
                </Button>
              </form>

              <p className="text-center text-sm text-[var(--text-secondary)]">
                {isAr ? "ليس لديك حساب؟ " : "Don’t have an account? "}
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className="font-bold text-[var(--brand-primary)] hover:underline"
                >
                  {isAr ? "إنشاء حساب" : "Sign Up"}
                </button>
              </p>

              <div className="text-center">
                <Link
                  href={`/${locale}`}
                  onClick={() => {
                    try {
                      window.localStorage.removeItem("veyro:onboarding_seen");
                    } catch {
                      // Ignore storage restrictions.
                    }
                  }}
                  className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--brand-primary)] hover:underline"
                >
                  {isAr ? "عرض الشاشات التعريفية" : "Replay welcome intro"}
                </Link>
              </div>

              {/* Quick Demo Profiles — explicitly hidden in HTTP API mode */}
              {!apiMode ? (
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-[var(--text-muted)]">
                      <UserCheck className="size-3.5 text-[var(--brand-primary)]" />
                      <span>
                        {isAr
                          ? "دخول سريع (حسابات تجريبية)"
                          : "Quick Demo Login"}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleResetDemo()}
                      className="font-semibold text-[var(--brand-primary)] hover:underline"
                    >
                      {isAr ? "إعادة ضبط" : "Reset"}
                    </button>
                  </div>

                  <div className="grid gap-2">
                    {users.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        disabled={!user.active || busy}
                        onClick={() => void handleDemoUserSignIn(user.id)}
                        className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-start transition-colors hover:border-[var(--brand-primary)]"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold">
                            {user.displayName[locale]}
                          </p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            {user.summaryHint[locale]}
                          </p>
                        </div>
                        <ArrowIcon className="size-4 shrink-0 text-[var(--brand-primary)]" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* CREATE ACCOUNT VIEW */}
          {mode === "register" ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold tracking-tight">
                  {isAr ? "إنشاء حساب جديد" : "Create Account"}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  {isAr
                    ? "سجل كسائق مالك مركبة أو كمركز خدمة"
                    : "Register as a Vehicle Owner (Driver) or Service Center (Provider)"}
                </p>
              </div>

              {formError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-critical-text)]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setRegisterRole("driver")}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    registerRole === "driver"
                      ? "bg-[var(--brand-primary)] text-white shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {isAr ? "سائق / مالك سيارة" : "Driver"}
                </button>
                <button
                  type="button"
                  onClick={() => setRegisterRole("provider")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    registerRole === "provider"
                      ? "bg-[var(--brand-primary)] text-white shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Wrench className="size-3.5" />
                  <span>{isAr ? "مركز خدمة" : "Provider"}</span>
                </button>
              </div>

              <form
                onSubmit={(e) => void handleRegisterSubmit(e)}
                className="space-y-3.5"
              >
                <label htmlFor="sign-up-name" className="sr-only">{isAr ? "الاسم الكامل" : "Full Name"}</label>
                <Input id="sign-up-name" autoComplete="name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder={isAr ? "الاسم الكامل" : "Full Name"}
                  required
                />
                <label htmlFor="sign-up-email" className="sr-only">{isAr ? "البريد الإلكتروني" : "Email"}</label>
                <Input id="sign-up-email" autoComplete="email"
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder={isAr ? "البريد الإلكتروني" : "Email"}
                  dir="ltr"
                  required
                />
                <label htmlFor="sign-up-phone" className="sr-only">{isAr ? "رقم الهاتف" : "Phone"}</label>
                <Input id="sign-up-phone" autoComplete="tel"
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value
                    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
                    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
                    .replace(/[^0-9]/g, ""))}
                  placeholder={isAr ? "رقم الهاتف" : "Phone"}
                  dir="ltr"
                />
                <label htmlFor="sign-up-password" className="sr-only">{isAr ? "كلمة المرور" : "Password"}</label>
                <Input id="sign-up-password" autoComplete="new-password"
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={
                    apiMode
                      ? isAr
                        ? "كلمة المرور (٨ أحرف على الأقل)"
                        : "Password (min 8 chars)"
                      : isAr
                        ? "كلمة المرور"
                        : "Password"
                  }
                  minLength={apiMode ? 8 : undefined}
                  required
                />

                {registerRole === "provider" ? (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                    <p className="text-xs font-bold text-[var(--text-secondary)]">
                      {isAr
                        ? "بيانات المركز الأولية (يمكن استكمالها لاحقاً)"
                        : "Initial Workshop Onboarding (optional or submit now)"}
                    </p>
                    <Input
                      value={workshopNameEn}
                      required={!apiMode}
                      onChange={(e) => setWorkshopNameEn(e.target.value)}
                      placeholder={
                        isAr ? "اسم المركز (بالإنجليزية)" : "Workshop Name (English)"
                      }
                    />
                    <Input
                      value={workshopNameAr}
                      onChange={(e) => setWorkshopNameAr(e.target.value)}
                      placeholder={
                        isAr ? "اسم المركز (بالعربية)" : "Workshop Name (Arabic)"
                      }
                    />
                    {workshopNameEn.trim() ? (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            value={govEn}
                            onChange={(e) => setGovEn(e.target.value)}
                            placeholder="Governorate (EN)"
                          />
                          <Input
                            value={govAr}
                            onChange={(e) => setGovAr(e.target.value)}
                            placeholder="المحافظة"
                          />
                        </div>
                        <Input
                          value={addressSummary}
                          onChange={(e) => setAddressSummary(e.target.value)}
                          placeholder={
                            isAr ? "عنوان المركز" : "Workshop Address"
                          }
                          required
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            type="number"
                            min={1}
                            max={40}
                            value={baysCount}
                            onChange={(e) => setBaysCount(e.target.value)}
                            placeholder="Bays count"
                            required
                          />
                          <Input
                            value={commercialRegRef}
                            onChange={(e) => setCommercialRegRef(e.target.value)}
                            placeholder="Commercial Reg (e.g. CR-CAI-9001)"
                            required
                          />
                        </div>
                        <Input
                          value={diagnosticCapabilities}
                          onChange={(e) =>
                            setDiagnosticCapabilities(e.target.value)
                          }
                          placeholder={
                            isAr
                              ? "إمكانات التشخيص (OBD-II)"
                              : "Diagnostic capabilities"
                          }
                          required
                        />
                      </>
                    ) : null}
                  </div>
                ) : null}

                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={regTerms}
                    onChange={(e) => setRegTerms(e.target.checked)}
                    className="size-4 rounded accent-[var(--brand-primary)]"
                  />
                  <span>
                    {isAr
                      ? "أوافق على شروط الخدمة وسياسة الخصوصية"
                      : "I agree to the Terms & Privacy Policy"}
                  </span>
                </label>

                <Button
                  type="submit"
                  disabled={busy}
                  className="h-12 w-full rounded-2xl text-base font-bold"
                >
                  {busy
                    ? isAr
                      ? "جاري التسجيل..."
                      : "Creating account..."
                    : isAr
                      ? "تسجيل الحساب"
                      : "Register"}
                </Button>
              </form>

              <p className="text-center text-sm text-[var(--text-secondary)]">
                {isAr ? "لديك حساب بالفعل؟ " : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => switchMode("sign_in")}
                  className="font-bold text-[var(--brand-primary)] hover:underline"
                >
                  {isAr ? "تسجيل الدخول" : "Sign In"}
                </button>
              </p>
            </div>
          ) : null}

          {mode === "reset" && apiMode && (
            <form onSubmit={(event) => void handleReset(event)} className="space-y-4">
              <h1 className="text-2xl font-extrabold">{isAr ? "تعيين كلمة مرور جديدة" : "Set a new password"}</h1>
              {formError && <p role="alert">{formError}</p>}
              {resetToken ? (
                <>
                  <label htmlFor="reset-password">{isAr ? "كلمة المرور الجديدة" : "New password"}</label>
                  <Input id="reset-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
                  <label htmlFor="confirm-password">{isAr ? "تأكيد كلمة المرور" : "Confirm password"}</label>
                  <Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
                  <Button type="submit" disabled={busy}>{isAr ? "حفظ كلمة المرور" : "Save password"}</Button>
                </>
              ) : (
                <Button type="button" onClick={() => switchMode("forgot")}>{isAr ? "اطلب رابطًا جديدًا" : "Request a new link"}</Button>
              )}
            </form>
          )}

          {/* FORGOT PASSWORD VIEW */}
          {mode === "forgot" ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold">
                  {isAr ? "نسيت كلمة المرور؟" : "Forgot Password?"}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  {recoveryAvailable
                    ? isAr
                      ? "أدخل بريدك الإلكتروني لطلب رابط إعادة التعيين."
                      : "Enter your email to receive verification instructions."
                    : recoveryReason}
                </p>
              </div>

              {formError && <p role="alert">{formError}</p>}
              {resetSent ? (
                <p role="status">{isAr ? "لو بيانات الحساب صحيحة، هيصلك رابط إعادة التعيين." : "If your account is eligible, you will receive a reset link."}</p>
              ) : !recoveryAvailable ? (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-3 text-xs font-semibold text-[var(--status-warning-text)]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{recoveryReason}</span>
                </div>
              ) : (
                <form
                  onSubmit={(event) => void handleRecovery(event)}
                  className="space-y-4"
                >
                  <label htmlFor="recovery-email">{isAr ? "البريد الإلكتروني" : "Email"}</label>
                  <Input
                    id="recovery-email"
                    type="email"
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="name@example.com"
                    dir="ltr"
                    required
                  />
                  <Button
                    type="submit"
                    className="h-12 w-full rounded-2xl text-base font-bold"
                  >
                    {isAr ? "إرسال الرابط" : "Send Reset Link"}
                  </Button>
                </form>
              )}

              <button
                type="button"
                onClick={() => switchMode("sign_in")}
                className="w-full text-center text-sm font-semibold text-[var(--brand-primary)]"
              >
                {isAr ? "العودة لتسجيل الدخول" : "Back to Sign In"}
              </button>
            </div>
          ) : null}

          {/* OTP VIEW (Demo mode only) */}
          {mode === "otp" && !apiMode ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold">
                  {isAr ? "رمز التحقق" : "Verification Code"}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  {isAr
                    ? "أدخل الرمز المكون من 6 أرقام (التجريبي: 123456)"
                    : "Enter the 6-digit code (Demo: 123456)"}
                </p>
              </div>
              <form onSubmit={handleOtpVerify} className="space-y-5">
                <div className="grid grid-cols-6 gap-2" dir="ltr">
                  {otpDigits.map((digit, idx) => (
                    <Input
                      key={idx}
                      value={digit}
                      maxLength={1}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "").slice(-1);
                        setOtpDigits((prev) => {
                          const copy = [...prev];
                          copy[idx] = val;
                          return copy;
                        });
                      }}
                      className="h-12 text-center text-lg font-bold"
                    />
                  ))}
                </div>
                <Button
                  type="submit"
                  className="h-12 w-full rounded-2xl text-base font-bold"
                >
                  {isAr ? "تأكيد والدخول للتطبيق" : "Verify & Continue"}
                </Button>
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>
                    {otpCountdown > 0
                      ? isAr
                        ? `إعادة الإرسال خلال ${otpCountdown}ث`
                        : `Resend in ${otpCountdown}s`
                      : isAr
                        ? "متاح إعادة الإرسال"
                        : "Ready to resend"}
                  </span>
                  <button
                    type="button"
                    disabled={otpCountdown > 0}
                    onClick={() => setOtpCountdown(45)}
                    className="font-semibold text-[var(--brand-primary)] disabled:opacity-40"
                  >
                    {isAr ? "إعادة الإرسال" : "Resend"}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
          {showGoogle && (
            <div className="flex flex-col items-center gap-3">
              <span className="flex w-full items-center gap-3 text-xs font-medium text-[var(--text-secondary)] before:h-px before:flex-1 before:bg-[var(--border-subtle)] after:h-px after:flex-1 after:bg-[var(--border-subtle)]">
                {googleIntent === "link" ? (isAr ? "اربط حسابك بجوجل" : "Link your Google account") :
                  isAr ? "أو بواسطة" : "Or continue with"}
              </span>
              <Button type="button" variant="outline" size="icon"
                className="size-12 rounded-xl border-[#747775] bg-white hover:bg-neutral-100 dark:border-[#8e918f] dark:bg-[#131314] dark:hover:bg-neutral-800"
                aria-label={googleIntent === "link" ? (isAr ? "ربط حساب Google" : "Link Google account") :
                  googleIntent === "register" ? (isAr ? "التسجيل باستخدام Google" : "Sign up with Google") :
                    (isAr ? "تسجيل الدخول باستخدام Google" : "Sign in with Google")}
                disabled={busy || (googleIntent === "register" && !regTerms)}
                onClick={() => window.location.assign(googleHref)}>
                <Image src="/icons/google.svg" alt="" width={20} height={20} />
              </Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
