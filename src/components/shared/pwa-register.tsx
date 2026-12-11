"use client";

import * as React from "react";
import { Wifi, WifiOff, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Locale } from "@/types/veyro";

export interface PwaRegisterLabels {
  offlineBannerTitle: string;
  offlineBannerDesc: string;
  onlineRestoredTitle: string;
  onlineRestoredDesc: string;
  installButtonLabel: string;
  installBannerTitle: string;
  installBannerDesc: string;
  installedLabel: string;
  dismissLabel: string;
}

const DEFAULT_LABELS: Record<Locale, PwaRegisterLabels> = {
  en: {
    offlineBannerTitle: "You Are Currently Offline",
    offlineBannerDesc:
      "Cached app screens and local browser demo data remain available, while external APIs (AI Mechanic API and live map services) require an internet connection.",
    onlineRestoredTitle: "Connection Restored",
    onlineRestoredDesc: "Your browser is back online.",
    installButtonLabel: "Install VEYRO App",
    installBannerTitle: "Install VEYRO as an App",
    installBannerDesc:
      "Add VEYRO to your home screen or desktop for faster standalone access.",
    installedLabel: "App Installed",
    dismissLabel: "Dismiss",
  },
  ar: {
    offlineBannerTitle: "أنت غير متصل بالإنترنت حالياً",
    offlineBannerDesc:
      "تظل شاشات التطبيق المخزنة وبيانات العرض المحلية متاحة، بينما تتطلب الواجهات الخارجية (واجهة الميكانيكي الذكي وخدمات الخرائط الحية) اتصالاً بالإنترنت.",
    onlineRestoredTitle: "تمت استعادة الاتصال",
    onlineRestoredDesc: "عاد المتصفح للاتصال بالإنترنت.",
    installButtonLabel: "تثبيت تطبيق VEYRO",
    installBannerTitle: "تثبيت VEYRO كتطبيق",
    installBannerDesc:
      "أضف VEYRO إلى الشاشة الرئيسية أو سطح المكتب لوصول أسرع في وضع التطبيق المستقل.",
    installedLabel: "التطبيق مثبّت",
    dismissLabel: "إخفاء",
  },
};

export interface PwaRegisterProps {
  locale?: Locale;
  labels?: Partial<PwaRegisterLabels>;
  showInstallBanner?: boolean;
  className?: string;
}

/**
 * Registers /sw.js silently and displays an offline/online recovery banner when disconnected.
 */
export function PwaRegister({
  locale = "en",
  labels,
  className,
}: PwaRegisterProps) {
  const copy = React.useMemo<PwaRegisterLabels>(
    () => ({
      ...DEFAULT_LABELS[locale],
      ...labels,
    }),
    [locale, labels],
  );

  const [isOnline, setIsOnline] = React.useState(true);
  const wasOfflineRef = React.useRef(false);
  const [showRestoredBanner, setShowRestoredBanner] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const initialOnline = window.navigator.onLine;
    setIsOnline(initialOnline);
    if (!initialOnline) {
      wasOfflineRef.current = true;
    }

    if ("serviceWorker" in window.navigator) {
      window.navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Service worker registration may fail in restricted contexts; fail silently.
        });
    }

    const handleOnline = () => {
      setIsOnline(true);
      if (wasOfflineRef.current) {
        setShowRestoredBanner(true);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      wasOfflineRef.current = true;
      setShowRestoredBanner(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  React.useEffect(() => {
    if (!showRestoredBanner) {
      return;
    }
    const timer = window.setTimeout(() => {
      setShowRestoredBanner(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [showRestoredBanner]);

  const showOffline = !isOnline;

  if (!showOffline && !showRestoredBanner) {
    return null;
  }

  return (
    <div className={cn("print-hidden space-y-2", className)}>
      {showOffline ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-[var(--status-warning-text)]"
        >
          <WifiOff className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 flex-1 text-start">
            <p className="text-sm font-semibold">{copy.offlineBannerTitle}</p>
            <p className="mt-0.5 text-xs leading-relaxed opacity-90">
              {copy.offlineBannerDesc}
            </p>
          </div>
        </div>
      ) : null}

      {showRestoredBanner && isOnline ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] px-4 py-2.5 text-[var(--status-healthy-text)]"
        >
          <div className="flex items-center gap-2.5 text-start">
            <Wifi className="size-4 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-semibold">{copy.onlineRestoredTitle}</span>
              <span className="mx-1.5 opacity-60">·</span>
              <span>{copy.onlineRestoredDesc}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRestoredBanner(false)}
            aria-label={copy.dismissLabel}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] hover:bg-black/5 cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
