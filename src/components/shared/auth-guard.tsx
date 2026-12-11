"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LockKeyhole, LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/shared/auth-provider";
import { LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { getDictionary } from "@/i18n/get-dictionary";
import {
  canAccessRouteFamily,
  getDefaultRouteForRole,
  getRequiredRolesForFamily,
} from "@/lib/auth/permissions";
import { veyroHttpRequest } from "@/lib/data/http-client";
import { DataLayerError } from "@/lib/data/rules";
import type { Locale, RouteFamily } from "@/types/veyro";

interface AuthGuardProps {
  locale: Locale;
  family: RouteFamily;
  children: React.ReactNode;
}

function getWorkspaceAccessEndpoint(family: RouteFamily): string {
  switch (family) {
    case "driver":
      return "/driver/me/access";
    case "provider":
      return "/provider/me/access";
    case "admin":
      return "/admin/me/access";
    case "owner_governance":
      return "/admin/owner/access";
  }
}

export function AuthGuard({ locale, family, children }: AuthGuardProps) {
  const {
    auth,
    apiMode,
    isHydrated,
    isSigningOut,
    sessionStatus,
    refreshAuth,
    signOut,
  } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const dict = getDictionary(locale);

  const [serverChecked, setServerChecked] = React.useState(!apiMode);
  const [serverDenied, setServerDenied] = React.useState(false);

  const currentFullPath = React.useMemo(() => {
    const query = searchParams.toString();
    return query ? `${pathname}?${query}` : pathname;
  }, [pathname, searchParams]);

  const buildLoginRedirect = React.useCallback(
    (reasonOverride?: "expired" | "suspended") => {
      const nextParam = encodeURIComponent(currentFullPath);
      const isAdminFamily =
        family === "admin" || family === "owner_governance";
      const reason =
        reasonOverride ??
        (sessionStatus === "suspended"
          ? "suspended"
          : sessionStatus === "session_expired"
            ? "expired"
            : null);
      const base = isAdminFamily
        ? `/${locale}/admin/login`
        : `/${locale}/auth`;
      return reason
        ? `${base}?next=${nextParam}&reason=${reason}`
        : `${base}?next=${nextParam}`;
    },
    [currentFullPath, family, locale, sessionStatus],
  );

  React.useEffect(() => {
    if (!isHydrated || isSigningOut) return;
    if (!auth) {
      router.replace(buildLoginRedirect());
    }
  }, [auth, buildLoginRedirect, isHydrated, isSigningOut, router]);

  React.useEffect(() => {
    if (!apiMode || !isHydrated || isSigningOut || !auth) {
      setServerChecked(!apiMode);
      setServerDenied(false);
      return;
    }

    if (!canAccessRouteFamily(auth.user.role, family)) {
      setServerChecked(true);
      setServerDenied(true);
      return;
    }

    let active = true;
    setServerChecked(false);
    setServerDenied(false);

    void veyroHttpRequest(getWorkspaceAccessEndpoint(family), {
      method: "GET",
      cache: "no-store",
    })
      .then(() => {
        if (active) {
          setServerChecked(true);
          setServerDenied(false);
        }
      })
      .catch(async (err) => {
        if (!active) return;
        if (err instanceof DataLayerError) {
          if (err.apiError === "ACCOUNT_SUSPENDED") {
            await refreshAuth();
            router.replace(buildLoginRedirect("suspended"));
            return;
          }
          if (err.code === "UNAUTHORIZED") {
            await refreshAuth();
            router.replace(buildLoginRedirect("expired"));
            return;
          }
          if (err.code === "FORBIDDEN") {
            setServerDenied(true);
            setServerChecked(true);
            return;
          }
        }
        setServerChecked(true);
      });

    return () => {
      active = false;
    };
  }, [
    apiMode,
    auth,
    buildLoginRedirect,
    family,
    isHydrated,
    isSigningOut,
    pathname,
    refreshAuth,
    router,
  ]);

  if (!isHydrated || isSigningOut || !auth || (apiMode && !serverChecked)) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <LoadingState rows={4} />
      </div>
    );
  }

  const allowed = canAccessRouteFamily(auth.user.role, family) && !serverDenied;

  if (!allowed) {
    const requiredRoles = getRequiredRolesForFamily(family)
      .map((r) => dict.roles[r].label)
      .join(" / ");
    const homeHref = getDefaultRouteForRole(locale, auth.user.role);
    const isAdminFamily =
      family === "admin" || family === "owner_governance";
    const switchHref = isAdminFamily
      ? `/${locale}/admin/login?next=${encodeURIComponent(currentFullPath)}`
      : `/${locale}/auth?next=${encodeURIComponent(currentFullPath)}`;

    return (
      <div className="mx-auto max-w-xl py-10">
        <Card className="border-[var(--status-warning-border)]">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-10 items-center justify-center rounded-full bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]">
                  <ShieldAlert className="size-5" />
                </div>
                <div>
                  <CardTitle>
                    {locale === "ar"
                      ? "تم رفض الوصول لهذا المسار"
                      : "Access Denied for This Route"}
                  </CardTitle>
                  <CardDescription>
                    {apiMode
                      ? locale === "ar"
                        ? "تم التحقق من الصلاحية على مستوى الخادم."
                        : "Enforced by server role guard."
                      : locale === "ar"
                        ? "فحص الصلاحية على مستوى العرض التوضيحي."
                        : "Presentation-layer demo guard."}
                  </CardDescription>
                </div>
              </div>
              <StatusChip tone="warning">
                {dict.roles[auth.user.role].label}
              </StatusChip>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-[var(--text-secondary)]">
            <p>
              {locale === "ar"
                ? `أنت مسجل حالياً باسم "${auth.user.displayName.ar}" (${dict.roles[auth.user.role].label}). يتطلب هذا المسار دور: ${requiredRoles}.`
                : `You are currently signed in as "${auth.user.displayName.en}" (${dict.roles[auth.user.role].label}). This route requires: ${requiredRoles}.`}
            </p>
            <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-muted)]">
              <LockKeyhole className="size-3.5 shrink-0" />
              <span className="truncate">{currentFullPath}</span>
            </div>
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={homeHref}>
                {locale === "ar"
                  ? "الانتقال إلى مساحتك المسموحة"
                  : "Go to Your Workspace"}
              </Link>
            </Button>
            {!apiMode ? (
              <Button asChild variant="outline">
                <Link href={switchHref}>
                  {locale === "ar"
                    ? "تبديل الحساب التجريبي"
                    : "Switch Demo Account"}
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              onClick={() => void signOut(locale)}
            >
              <LogOut className="size-4" />
              <span>{locale === "ar" ? "تسجيل الخروج" : "Sign Out"}</span>
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
