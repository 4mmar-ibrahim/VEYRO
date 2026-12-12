"use client";

import * as React from "react";
import Image from "next/image";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/types/veyro";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallState = {
  installed: boolean;
  canInstall: boolean;
  ios: boolean;
  busy: boolean;
  outcome: "idle" | "accepted" | "dismissed" | "error";
  install: () => Promise<void>;
};

const InstallContext = React.createContext<InstallState | null>(null);

export function PwaInstallProvider({ children }: { children: React.ReactNode }) {
  const prompt = React.useRef<InstallPrompt | null>(null);
  const inFlight = React.useRef(false);
  const [installed, setInstalled] = React.useState(false);
  const [canInstall, setCanInstall] = React.useState(false);
  const [ios, setIos] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [outcome, setOutcome] = React.useState<InstallState["outcome"]>("idle");

  React.useEffect(() => {
    const modes = ["standalone", "fullscreen", "minimal-ui"].map((mode) => matchMedia(`(display-mode: ${mode})`));
    const nav = navigator as Navigator & {
      standalone?: boolean;
      getInstalledRelatedApps?: () => Promise<{ platform: string }[]>;
    };
    let active = true;
    const update = () => setInstalled(nav.standalone === true || modes.some((mode) => mode.matches));
    update();
    setIos(/iPad|iPhone|iPod/i.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1));
    void nav.getInstalledRelatedApps?.().then((apps) => {
      if (active && apps.some((app) => app.platform === "webapp")) setInstalled(true);
    }).catch(() => {});
    const capture = (event: Event) => {
      event.preventDefault();
      prompt.current = event as InstallPrompt;
      setCanInstall(true);
      setOutcome("idle");
    };
    const onInstalled = () => {
      prompt.current = null;
      setCanInstall(false);
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", onInstalled);
    modes.forEach((mode) => mode.addEventListener("change", update));
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", onInstalled);
      modes.forEach((mode) => mode.removeEventListener("change", update));
    };
  }, []);

  async function install() {
    const pending = prompt.current;
    if (!pending || inFlight.current) return;
    inFlight.current = true;
    prompt.current = null;
    setCanInstall(false);
    setBusy(true);
    try {
      await pending.prompt();
      const choice = await pending.userChoice;
      setOutcome(choice.outcome);
    } catch {
      setOutcome("error");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <InstallContext.Provider value={{ installed, canInstall, ios, busy, outcome, install }}>{children}</InstallContext.Provider>;
}

export function PwaInstallSection({ locale }: { locale: Locale }) {
  const state = React.useContext(InstallContext);
  const heading = React.useId();
  const ar = locale === "ar";
  if (!state || state.installed) return null;
  return (
    <section aria-labelledby={heading} className="w-full space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-start sm:p-6">
      <div className="flex items-center gap-3">
        <Image src="/icons/icon-192.png" alt="" width={48} height={48} />
        <div>
          <h2 id={heading} className="font-extrabold">{ar ? "ثبّت تطبيق VEYRO" : "Install the VEYRO app"}</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{ar ? "افتح الفحوصات والحجوزات من الشاشة الرئيسية." : "Open diagnostics and bookings from your home screen."}</p>
        </div>
      </div>
      {state.canInstall || state.busy ? <Button type="button" disabled={state.busy} onClick={() => void state.install()}>
        <Download aria-hidden className="size-4" />{ar ? "تثبيت التطبيق" : "Install app"}
      </Button> : null}
      {state.ios && !state.canInstall && (
        <p className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
          <Share2 aria-hidden className="mt-0.5 size-4 shrink-0" />
          {ar ? "افتح VEYRO في Safari، اضغط مشاركة، وبعدها اختر «إضافة إلى الشاشة الرئيسية»."
            : "In Safari, tap Share, then choose Add to Home Screen."}
        </p>
      )}
      {!state.ios && !state.canInstall && !state.busy && state.outcome === "idle" && (
        <p className="text-sm text-[var(--text-secondary)]">
          {ar ? "لو متصفحك يدعم التثبيت، دور على «تثبيت التطبيق» في قائمة المتصفح." : "Look for Install app in your browser menu if installation is supported."}
        </p>
      )}
      {state.outcome !== "idle" && <p role="status" className="text-sm text-[var(--text-secondary)]">
        {state.outcome === "accepted" ? (ar ? "تم قبول طلب التثبيت." : "Installation accepted.") :
          state.outcome === "dismissed" ? (ar ? "تم إغلاق طلب التثبيت. تقدر تثبّت من قائمة المتصفح لاحقًا." : "Installation dismissed. You can install later from the browser menu.") :
            (ar ? "تعذر فتح طلب التثبيت. جرّب من قائمة المتصفح." : "The install prompt could not open. Try the browser menu.")}
      </p>}
    </section>
  );
}
