"use client";

import * as React from "react";
import { getDirection } from "@/i18n/config";
import type { Locale } from "@/types/veyro";

/**
 * Keeps <html> lang and dir attributes synchronized across soft App Router locale transitions.
 */
export function LocaleSync({ locale }: { locale: Locale }) {
  React.useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = getDirection(locale);
    try {
      window.localStorage.setItem("veyro:locale", locale);
    } catch {
      // Ignore storage access restrictions.
    }
  }, [locale]);

  return null;
}
