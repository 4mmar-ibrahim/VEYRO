"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { persistLocalePreference } from "@/lib/data/store";
import type { Locale } from "@/types/veyro";

interface LanguageSwitcherProps {
  locale: Locale;
  label: string;
}

/**
 * Switches between /en/... and /ar/... while preserving the exact sub-route
 * and query parameters, and persists the user's locale choice.
 */
export function LanguageSwitcher({ locale, label }: LanguageSwitcherProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const targetLocale: Locale = locale === "en" ? "ar" : "en";

  const handleSwitch = () => {
    persistLocalePreference(targetLocale);
    if (typeof document !== "undefined") {
      document.documentElement.lang = targetLocale;
      document.documentElement.dir = targetLocale === "ar" ? "rtl" : "ltr";
    }

    const segments = pathname.split("/");
    if (segments[1] === "en" || segments[1] === "ar") {
      segments[1] = targetLocale;
    } else {
      segments.splice(1, 0, targetLocale);
    }

    const nextPath = segments.join("/") || `/${targetLocale}`;
    const nextParam = searchParams.get("next");
    const params = new URLSearchParams(searchParams.toString());

    // Also update ?next=/en/... -> ?next=/ar/... when switching language on /auth.
    if (nextParam && (nextParam.startsWith("/en") || nextParam.startsWith("/ar"))) {
      const nextSegments = nextParam.split("/");
      nextSegments[1] = targetLocale;
      params.set("next", nextSegments.join("/"));
    }

    const query = params.toString();
    router.push(query ? `${nextPath}?${query}` : nextPath);
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleSwitch}
      aria-label={`${label}: ${targetLocale === "ar" ? "العربية" : "English"}`}
      className="h-8 gap-1.5 rounded-full border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold shadow-2xs hover:border-[var(--brand-primary)] sm:h-9 sm:px-3"
    >
      <Languages className="size-3.5 text-[var(--brand-primary)] sm:size-4" />
      <span>{targetLocale === "ar" ? "العربية" : "English"}</span>
    </Button>
  );
}
