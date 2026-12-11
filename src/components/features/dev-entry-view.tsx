"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  Loader2,
  MapPin,
  Moon,
  Star,
  Sun,
  Wrench,
} from "lucide-react";
import { DriverHeroCarScene } from "@/components/features/driver-hero-car-scene";
import { useAuth } from "@/components/shared/auth-provider";
import { useTheme } from "@/components/shared/theme-provider";
import { Button } from "@/components/ui/button";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { getDefaultRouteForRole } from "@/lib/auth/permissions";
import type { Locale } from "@/types/veyro";

interface DevEntryViewProps {
  locale: Locale;
  dict: AppDictionary;
}

const ONBOARDING_SEEN_KEY = "veyro:onboarding_seen";

export function DevEntryView({ locale }: DevEntryViewProps) {
  const { auth, isHydrated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isAr = locale === "ar";
  const ForwardArrow = isAr ? ArrowLeft : ArrowRight;
  const BackChevron = isAr ? ChevronRight : ChevronLeft;
  const targetLocale = isAr ? "en" : "ar";

  const [stage, setStage] = React.useState<"splash" | "slides">("splash");
  const [slideIndex, setSlideIndex] = React.useState(0);

  const finishIntro = React.useCallback(() => {
    try {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, "1");
    } catch {
      // Ignore storage access restrictions.
    }
    if (isHydrated && auth) {
      window.location.assign(getDefaultRouteForRole(locale, auth.user.role));
    } else {
      window.location.assign(`/${locale}/auth`);
    }
  }, [auth, isHydrated, locale]);

  // Show Splash + Loading cleanly, then transition to Slides (or signed-in Home on repeat visits)
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      let alreadySeen = false;
      try {
        alreadySeen = window.localStorage.getItem(ONBOARDING_SEEN_KEY) === "1";
      } catch {
        alreadySeen = false;
      }

      if (alreadySeen && isHydrated && auth) {
        window.location.assign(getDefaultRouteForRole(locale, auth.user.role));
        return;
      }
      setStage("slides");
    }, 1400);

    return () => window.clearTimeout(timer);
  }, [auth, isHydrated, locale]);

  const slides = [
    {
      id: "care" as const,
      image: "/images/onboarding/slide-car-care.png",
      badgeAr: "فحص ذكي ومتكامل",
      badgeEn: "Smart Diagnostics",
      kickerAr: "العناية بالسيارة",
      kickerEn: "Smart Car Care",
      title: isAr ? "عناية احترافية بسيارتك" : "Professional Car Care",
      subtitle: isAr
        ? "احصل على فحص أعطال دقيق بالكمبيوتر وتواصل مع ميكانيكية خبراء في أي وقت ومكان."
        : "Get accurate OBD-II insights and expert mechanics anywhere, anytime.",
      cta: isAr ? "التالي" : "Next",
    },
    {
      id: "mechanic" as const,
      image: "/images/onboarding/slide-find-mechanic.png",
      badgeAr: "مراكز قريبة ومعتمدة",
      badgeEn: "Trusted Nearby Workshops",
      kickerAr: "شبكة الميكانيكية",
      kickerEn: "Mechanic Network",
      title: isAr ? "ابحث عن ميكانيكي بالقرب منك" : "Find a Mechanic Near You",
      subtitle: isAr
        ? "استعرض الورش والمراكز المعتمدة الأقرب إليك مع التقييمات والأسعار الواضحة مسبقاً."
        : "Locate verified workshops near you with transparent upfront pricing.",
      cta: isAr ? "التالي" : "Next",
    },
    {
      id: "track" as const,
      image: null,
      badgeAr: "مسار الخدمة",
      badgeEn: "Service Route",
      kickerAr: "متابعة حية",
      kickerEn: "Live Tracking",
      title: isAr
        ? "تابع خدمتك لحظة بلحظة"
        : "Track Your Service in Real-Time",
      subtitle: isAr
        ? "اعرف حالة سيارتك وتفاصيل الصيانة والرحلة خطوة بخطوة حتى الاستلام."
        : "Know exactly what is happening at every stage of your vehicle service.",
      cta: isAr ? "ابدأ الآن" : "Get Started",
    },
  ];

  const currentSlide = slides[slideIndex] ?? slides[0]!;

  // STAGE 0: BRAND SPLASH + LOADING SCREEN (Animated VEYRO Car Showcase + Light/Dark support)
  if (stage === "splash") {
    return (
      <div className="relative flex min-h-dvh w-full flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-[#edf5ff] via-[#f8fbff] to-[#e4effe] text-[var(--text-primary)] dark:from-[#071122] dark:via-[#0c1a30] dark:to-[#0f213d]">
        {/* Ambient Decorative Aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 inset-x-0 mx-auto size-96 rounded-full bg-[#007bff]/15 blur-3xl dark:bg-[#007bff]/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 inset-x-0 mx-auto size-80 rounded-full bg-[#38bdf8]/15 blur-3xl"
        />

        {/* Top Bar inside Splash */}
        <header className="relative z-10 flex w-full max-w-6xl items-center justify-between px-4 pt-4 sm:px-6 sm:pt-5">
          <button
            type="button"
            onClick={() => setStage("slides")}
            className="inline-flex cursor-pointer items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-4 py-1.5 text-xs font-bold text-[var(--text-primary)] shadow-2xs backdrop-blur-md transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
          >
            {isAr ? "تخطي" : "Skip"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isAr ? "تبديل المظهر" : "Toggle theme"}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] shadow-2xs backdrop-blur-md transition-all hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              {theme === "dark" ? (
                <Sun className="size-4 text-amber-400" />
              ) : (
                <Moon className="size-4" />
              )}
            </button>

            <a
              href={`/${targetLocale}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-3.5 py-1.5 text-xs font-bold text-[var(--text-primary)] shadow-2xs backdrop-blur-md transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              <Globe className="size-3.5 text-[var(--brand-primary)]" />
              <span>{isAr ? "English" : "العربية"}</span>
            </a>
          </div>
        </header>

        {/* Center Brand Identity + Animated Driving Car Showcase */}
        <main className="relative z-10 flex w-full max-w-lg flex-1 flex-col items-center justify-center px-5 py-6 text-center">
          {/* App Logo Emblem */}
          <div className="flex items-center justify-center gap-3">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-[var(--shadow-md)]">
              <svg viewBox="0 0 24 24" className="size-8" fill="none">
                <path
                  d="M5 6.5L12 19L19 6.5"
                  stroke="white"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="7.5" r="2" fill="white" opacity="0.9" />
              </svg>
            </span>
          </div>

          <h1 className="mt-4 text-4xl font-black italic tracking-tight text-[var(--text-primary)] sm:text-5xl">
            <span className="text-[var(--brand-primary)]">V</span>EYRO
          </h1>
          <p className="mt-1.5 text-xs font-bold text-[var(--text-muted)] sm:text-sm">
            {isAr
              ? "منصة إدارة وتشخيص المركبات الذكية"
              : "Smart Vehicle Management Platform"}
          </p>

          {/* Animated Character Car Stage */}
          <div className="mt-6 w-full rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-3 shadow-[var(--shadow-md)] backdrop-blur-md sm:p-4">
            <DriverHeroCarScene showcase />
            <div className="mt-3 flex items-center justify-center gap-4 text-[11px] font-bold text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="size-3.5 text-[var(--brand-primary)]" />
                <span>{isAr ? "فحص OBD-II" : "OBD-II Scan"}</span>
              </span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">
                •
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5 text-[var(--brand-primary)]" />
                <span>{isAr ? "تتبع فوري" : "Live Tracking"}</span>
              </span>
            </div>
          </div>

          {/* Crisp Loading Indicator */}
          <div className="mt-6 flex flex-col items-center gap-2">
            <Loader2 className="size-7 animate-spin text-[var(--brand-primary)]" />
            <span className="text-xs font-bold text-[var(--text-secondary)] sm:text-sm">
              {isAr ? "جاري التحميل..." : "Loading..."}
            </span>
          </div>
        </main>

        {/* Bottom Quick Continue Action */}
        <footer className="relative z-10 pb-6">
          <Button
            type="button"
            variant="outline"
            onClick={() => setStage("slides")}
            className="h-10 rounded-full border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-6 text-xs font-bold text-[var(--brand-primary)] shadow-[var(--shadow-sm)] backdrop-blur hover:border-[var(--brand-primary)]"
          >
            <span>{isAr ? "متابعة" : "Continue"}</span>
            <ForwardArrow className="size-3.5" />
          </Button>
        </footer>
      </div>
    );
  }

  // STAGE 1: POLISHED 3-SLIDE ONBOARDING (Responsive Mobile + Desktop)
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-3.5 py-3 sm:px-6 md:py-6">
        {/* Top Utility Controls */}
        <header className="flex items-center justify-between gap-2 pb-3 md:pb-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (slideIndex > 0) setSlideIndex((i) => i - 1);
                else setStage("splash");
              }}
              aria-label={isAr ? "رجوع" : "Back"}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              <BackChevron className="size-5" />
            </button>
            <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-extrabold text-[var(--brand-soft-text)]">
              {isAr
                ? `${slideIndex + 1} من ${slides.length}`
                : `${slideIndex + 1} / ${slides.length}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isAr ? "تبديل المظهر" : "Toggle theme"}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              {theme === "dark" ? (
                <Sun className="size-4 text-amber-400" />
              ) : (
                <Moon className="size-4" />
              )}
            </button>

            <a
              href={`/${targetLocale}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--text-primary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              <Globe className="size-3.5 text-[var(--brand-primary)]" />
              <span>{isAr ? "English" : "العربية"}</span>
            </a>

            <button
              type="button"
              onClick={finishIntro}
              className="h-9 cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--brand-primary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-soft)]/50"
            >
              {isAr ? "تخطي" : "Skip"}
            </button>
          </div>
        </header>

        {/* Responsive Split Content */}
        <main className="flex flex-1 flex-col gap-4 md:my-auto md:grid md:grid-cols-12 md:items-center md:gap-8">
          {/* Visual Half */}
          <div className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-gradient-to-br from-[#eaf3ff] via-[#f7faff] to-[#e0edfe] shadow-[var(--shadow-sm)] dark:from-[#0f1d35] dark:via-[#142542] dark:to-[#0f172a] md:col-span-7">
            {currentSlide.id === "track" ? (
              <div className="flex min-h-[300px] flex-col justify-between gap-4 p-4 sm:min-h-[380px] sm:p-6">
                {/* Floating Header Pill */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft-border)] bg-[var(--bg-surface)]/95 px-3.5 py-1 text-xs font-bold text-[var(--brand-primary)] shadow-2xs">
                    <MapPin className="size-3.5" />
                    <span>
                      {isAr ? currentSlide.badgeAr : currentSlide.badgeEn}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                    <span>{isAr ? "تحديث مباشر" : "Live Sync"}</span>
                  </span>
                </div>

                {/* Animated Hero Car Scene Replacing Static Car Photo */}
                <div className="my-auto">
                  <DriverHeroCarScene showcase />
                </div>

                {/* Live Service Progress Pills */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { ar: "تم التأكيد", en: "Confirmed" },
                    { ar: "جاري الفحص", en: "Inspecting" },
                    { ar: "في الطريق", en: "On the Way" },
                  ].map((step, i) => (
                    <div
                      key={step.en}
                      className={`flex items-center justify-center gap-1 rounded-2xl border px-1.5 py-2 text-center text-[11px] font-bold ${
                        i === 2
                          ? "border-[var(--brand-primary)]/40 bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-2xs"
                          : "border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/75 text-[var(--text-secondary)]"
                      }`}
                    >
                      <CheckCircle2 className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                      <span className="whitespace-nowrap">
                        {isAr ? step.ar : step.en}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative h-[42dvh] min-h-[260px] w-full sm:h-[400px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentSlide.image}
                  alt={currentSlide.title}
                  className="size-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-slate-950/15" />

                {/* Floating Feature Pill Over Image */}
                <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-extrabold text-[#0A2540] shadow-md backdrop-blur">
                    {currentSlide.id === "care" ? (
                      <Wrench className="size-3.5 text-[#007bff]" />
                    ) : (
                      <MapPin className="size-3.5 text-[#007bff]" />
                    )}
                    <span>
                      {isAr ? currentSlide.badgeAr : currentSlide.badgeEn}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-white shadow-md backdrop-blur">
                    {currentSlide.id === "care" ? (
                      <>
                        <Cpu className="size-3.5 text-sky-400" />
                        <span>OBD-II</span>
                      </>
                    ) : (
                      <>
                        <Star className="size-3.5 fill-amber-400 text-amber-400" />
                        <span>4.9</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Copy + Dots + Primary CTA Card */}
          <div className="flex flex-1 flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:p-7 md:col-span-5 md:min-h-[380px]">
            <div className="space-y-3 text-center md:text-start">
              <span className="inline-flex items-center rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-extrabold text-[var(--brand-soft-text)]">
                {isAr ? currentSlide.kickerAr : currentSlide.kickerEn}
              </span>
              <h2 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {currentSlide.title}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                {currentSlide.subtitle}
              </p>
            </div>

            <div className="mt-6 space-y-5">
              {/* 3 Progress Dots */}
              <div className="flex items-center justify-center gap-2 md:justify-start">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => setSlideIndex(idx)}
                    className={`h-2.5 cursor-pointer rounded-full transition-all duration-200 ${
                      idx === slideIndex
                        ? "w-8 bg-[var(--brand-primary)]"
                        : "w-2.5 bg-[var(--border-strong)] hover:bg-[var(--brand-primary)]/40"
                    }`}
                  />
                ))}
              </div>

              <Button
                type="button"
                onClick={() => {
                  if (slideIndex < slides.length - 1) {
                    setSlideIndex((i) => i + 1);
                  } else {
                    finishIntro();
                  }
                }}
                className="h-12 w-full rounded-2xl text-base font-extrabold shadow-[var(--shadow-md)]"
              >
                <span>{currentSlide.cta}</span>
                {slideIndex < slides.length - 1 ? (
                  <ForwardArrow className="size-4" />
                ) : null}
              </Button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
