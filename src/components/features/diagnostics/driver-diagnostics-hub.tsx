"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BatteryWarning,
  Bluetooth,
  Cable,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Disc,
  Eye,
  FileUp,
  History,
  MessageCircle,
  Plus,
  Search,
  Snowflake,
  Sparkles,
  Volume2,
  Wifi,
  Wrench,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
import { EmptyState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { driverService, type DriverWorkspaceData } from "@/lib/data/services";
import type { Locale, VehicleScanSummary } from "@/types/veyro";
import { BlePanel } from "./ble-panel";
import { ManualUploadPanel } from "./manual-upload-panel";
import { SimulatorPanel } from "./simulator-panel";

interface DriverDiagnosticsHubProps {
  locale: Locale;
  dict: AppDictionary;
}

const SYMPTOMS = [
  {
    id: "cel",
    en: "Check engine light",
    ar: "لمبة تحذير المحرك (Check Engine)",
    hintEn: "Engine & sensor fault indicator",
    hintAr: "مؤشر أعطال المحرك والحساسات",
    adviceEn:
      "Run an OBD-II scan to identify cylinder misfires or sensor faults before long highway trips.",
    adviceAr:
      "قم بفحص كمبيوتر OBD-II لتحديد أكواد تقطيع الإشعال أو الحساسات قبل السفر الطويل.",
    urgency: "warning" as const,
    icon: AlertTriangle,
    iconTone:
      "bg-amber-50 text-amber-600 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  {
    id: "noise",
    en: "Unusual noise",
    ar: "صوت غير معتاد من المحرك أو العفشة",
    hintEn: "Belts, bearings or suspension rattle",
    hintAr: "السيور، الرولمان بلي أو العفشة",
    adviceEn:
      "Check belts, wheel bearings, and brake pads. Avoid high speed until inspected visually.",
    adviceAr:
      "راجع السيور، الرولمان بلي وتيل الفرامل وتجنب السرعة العالية قبل الفحص.",
    urgency: "warning" as const,
    icon: Volume2,
    iconTone:
      "bg-orange-50 text-orange-600 border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30",
  },
  {
    id: "nostart",
    en: "Car won't start",
    ar: "السيارة لا تدور",
    hintEn: "Battery voltage, starter or alternator",
    hintAr: "جهد البطارية، المارش أو الدينامو",
    adviceEn:
      "Likely battery charge below 12.0 V, starter relay, or alternator output issue.",
    adviceAr:
      "غالباً انخفاض جهد البطارية عن ١٢ فولت أو مشكلة في المارش أو الدينامو.",
    urgency: "critical" as const,
    icon: BatteryWarning,
    iconTone:
      "bg-rose-50 text-rose-600 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  },
  {
    id: "brakes",
    en: "Braking issue",
    ar: "ضعف أو صوت في الفرامل",
    hintEn: "Pads, rotors or brake fluid level",
    hintAr: "تيل الفرامل، الطنابير وزيت الباكم",
    adviceEn:
      "Book a certified brake technician immediately to inspect pad thickness and DOT fluid.",
    adviceAr:
      "احجز فحص فرامل فوري لمراجعة التيل والطنابير وزيت الفرامل.",
    urgency: "critical" as const,
    icon: Disc,
    iconTone:
      "bg-rose-50 text-rose-600 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  },
  {
    id: "ac",
    en: "AC not cooling",
    ar: "التكييف لا يبرد",
    hintEn: "Refrigerant pressure, compressor or filter",
    hintAr: "الفريون، الكمبريسور أو فلتر المقصورة",
    adviceEn:
      "Freon pressure drop, compressor clutch wear, or clogged cabin filter.",
    adviceAr: "نقص شحنة الفريون، ضعف الكمبريسور أو انسداد فلتر المقصورة.",
    urgency: "info" as const,
    icon: Snowflake,
    iconTone:
      "bg-cyan-50 text-cyan-600 border-cyan-200/80 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30",
  },
];

export function DriverDiagnosticsHub({
  locale,
  dict,
}: DriverDiagnosticsHubProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useFeedback();
  const isAr = locale === "ar";
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  const initialMode = searchParams.get("mode");

  const [loading, setLoading] = React.useState(true);
  const [workspace, setWorkspace] = React.useState<DriverWorkspaceData | null>(
    null,
  );
  const [selectedVehicleId, setSelectedVehicleId] = React.useState("");
  const [hubTab, setHubTab] = React.useState<
    "obd" | "symptom" | "advanced"
  >(initialMode === "symptom" ? "symptom" : "obd");

  // Figma OBD Connection Flow state
  const [adapterMode, setAdapterMode] = React.useState<
    "bluetooth" | "wifi" | "usb"
  >("bluetooth");
  const [scanStage, setScanStage] = React.useState<
    "select" | "guide" | "scanning" | "result"
  >("select");
  const [lastResultScan, setLastResultScan] =
    React.useState<VehicleScanSummary | null>(null);
  const scanTimerRef = React.useRef<number | null>(null);

  // Symptom Checker state
  const [selectedSymptoms, setSelectedSymptoms] = React.useState<string[]>([
    "cel",
  ]);
  const [symptomNote, setSymptomNote] = React.useState("");
  const [showGuidance, setShowGuidance] = React.useState(false);

  // Advanced Sub-tools (Stage 8-9 preserved: BLE, Simulator, Manual/Upload)
  const [advancedMode, setAdvancedMode] = React.useState<
    "simulator" | "ble" | "manual"
  >("simulator");

  const loadWorkspace = React.useCallback(async () => {
    const data = await driverService.getWorkspace();
    setWorkspace(data);
    setSelectedVehicleId(
      data.activeVehicleId ?? data.vehicles[0]?.id ?? "",
    );
  }, []);

  React.useEffect(() => {
    let active = true;
    void loadWorkspace()
      .catch((err) => {
        if (!active) return;
        notify({
          tone: "error",
          title: dict.states.errorTitle,
          description:
            err instanceof DataLayerError ? err.localizedMessage[locale] : undefined,
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (scanTimerRef.current) {
        window.clearTimeout(scanTimerRef.current);
      }
    };
  }, [dict.states.errorTitle, loadWorkspace, locale, notify]);

  const handleStartGuidedScan = () => {
    if (!selectedVehicleId) return;
    setScanStage("scanning");
    scanTimerRef.current = window.setTimeout(async () => {
      try {
        const adapterLabel =
          adapterMode === "bluetooth"
            ? "OBD-II Bluetooth (Demo)"
            : adapterMode === "wifi"
              ? "OBD-II Wi-Fi (Demo)"
              : "OBD-II USB Cable (Demo)";
        const saved = await driverService.saveDiagnosticScan({
          vehicleId: selectedVehicleId,
          sourceType:
            adapterMode === "bluetooth" ? "ble_simulated" : "simulator",
          isSimulated: true,
          adapterName: adapterLabel,
          clientRequestId: `req_guided_${Date.now()}`,
          scenarioId: "misfire",
          rpm: 720,
          batteryVoltage: "12.6 V",
          coolantTempC: 90,
          codes: [{ code: "P0301", severity: "warning" }],
        });
        await loadWorkspace();
        setLastResultScan(saved);
        setScanStage("result");
        notify({
          tone: "success",
          title: isAr ? "اكتمل الفحص بنجاح" : "Vehicle scan complete",
        });
      } catch (err) {
        setScanStage("select");
        notify({
          tone: "error",
          title: dict.states.errorTitle,
          description:
            err instanceof DataLayerError ? err.localizedMessage[locale] : undefined,
        });
      }
    }, 1200);
  };

  const handleCancelGuidedScan = () => {
    if (scanTimerRef.current) {
      window.clearTimeout(scanTimerRef.current);
    }
    setScanStage("select");
    notify({
      tone: "info",
      title: isAr ? "تم إلغاء الفحص" : "Scan cancelled",
    });
  };

  if (loading || !workspace) {
    return <LoadingState rows={5} />;
  }

  if (workspace.vehicles.length === 0) {
    return (
      <EmptyState
        title={isAr ? "أضف سيارة أولاً لبدء الفحص" : "Add a vehicle to start"}
        description={
          isAr
            ? "يلزم حفظ مركبة واحدة على الأقل لتشغيل الفحص وحفظ النتائج."
            : "Add a vehicle to run diagnostics and save scan reports."
        }
        action={
          <Button
            type="button"
            onClick={() => router.push(`/${locale}/driver/vehicles/new`)}
          >
            {isAr ? "إضافة سيارة" : "Add a vehicle"}
          </Button>
        }
      />
    );
  }

  const matchedGuidance = SYMPTOMS.filter((s) =>
    selectedSymptoms.includes(s.id),
  );

  return (
    <div className="space-y-4">
      {/* Compact Unified Header + Active Vehicle Picker */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:p-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs">
            <Cpu className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-base font-extrabold tracking-tight text-[var(--text-primary)] sm:text-xl">
              {isAr ? "فحص الأعطال و OBD-II" : "Scanning & Diagnostic"}
            </h1>
            <p className="truncate text-[11px] text-[var(--text-muted)] sm:text-xs">
              {isAr
                ? "فحص الأعطال بالبلوتوث، الواي فاي، الكابل، أو تحليل الأعراض"
                : "Scan via Bluetooth/Wi-Fi/USB, check symptoms, or import DTC logs"}
            </p>
          </div>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Select
            value={selectedVehicleId}
            onValueChange={async (val) => {
              setSelectedVehicleId(val);
              await driverService.setActiveVehicle(val);
            }}
          >
            <SelectTrigger className="h-9 w-full rounded-xl border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-xs font-bold sm:h-10 sm:w-64">
              <div className="flex min-w-0 items-center gap-1.5">
                <Car className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent>
              {workspace.vehicles.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.makeModel} ({v.year})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-xs)]">
        <button
          type="button"
          onClick={() => setHubTab("obd")}
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-[11px] font-bold transition-all duration-150 sm:text-xs ${
            hubTab === "obd"
              ? "bg-[var(--brand-primary)] text-white shadow-[var(--shadow-sm)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Bluetooth className="size-3.5 shrink-0" />
          <span>{isAr ? "فحص OBD-II" : "OBD Scanning"}</span>
        </button>
        <button
          type="button"
          onClick={() => setHubTab("symptom")}
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-[11px] font-bold transition-all duration-150 sm:text-xs ${
            hubTab === "symptom"
              ? "bg-[var(--brand-primary)] text-white shadow-[var(--shadow-sm)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Sparkles className="size-3.5 shrink-0" />
          <span>{isAr ? "تشخيص الأعراض" : "Car diagnostic"}</span>
        </button>
        <button
          type="button"
          onClick={() => setHubTab("advanced")}
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-[11px] font-bold transition-all duration-150 sm:text-xs ${
            hubTab === "advanced"
              ? "bg-[var(--brand-primary)] text-white shadow-[var(--shadow-sm)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          <FileUp className="size-3.5 shrink-0" />
          <span>{isAr ? "استيراد ومحاكي" : "Tools & Upload"}</span>
        </button>
      </div>

      {/* TAB 1: FIGMA SCANNING FLOW */}
      {hubTab === "obd" ? (
        <div className="space-y-4">
          {/* Sleek 3-Step Visual Progress Stepper */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 shadow-[var(--shadow-xs)]">
            {[
              {
                num: 1,
                label: isAr ? "طريقة الاتصال" : "Connection",
                active: scanStage === "select",
                done: scanStage !== "select",
              },
              {
                num: 2,
                label: isAr ? "تجهيز الفحص" : "Prepare",
                active: scanStage === "guide" || scanStage === "scanning",
                done: scanStage === "result",
              },
              {
                num: 3,
                label: isAr ? "النتائج" : "Results",
                active: scanStage === "result",
                done: false,
              },
            ].map((step, idx, arr) => (
              <React.Fragment key={step.num}>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold transition-colors ${
                      step.active
                        ? "bg-[var(--brand-primary)] text-white shadow-xs"
                        : step.done
                          ? "bg-emerald-500 text-white"
                          : "bg-[var(--bg-surface-muted)] text-[var(--text-muted)]"
                    }`}
                  >
                    {step.done ? <CheckCircle2 className="size-3.5" /> : step.num}
                  </span>
                  <span
                    className={`whitespace-nowrap text-[11px] font-bold sm:text-xs ${
                      step.active
                        ? "text-[var(--text-primary)]"
                        : step.done
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-[var(--text-muted)]"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {idx < arr.length - 1 ? (
                  <div
                    aria-hidden="true"
                    className={`h-0.5 flex-1 rounded-full ${
                      step.done
                        ? "bg-emerald-400/70"
                        : "bg-[var(--border-subtle)]"
                    }`}
                  />
                ) : null}
              </React.Fragment>
            ))}
          </div>

          {scanStage === "select" ? (
            <div className="space-y-3.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
                    {isAr ? "اختر طريقة الاتصال" : "Choose connection method"}
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isAr
                      ? "حدد منفذ القارئ المتصل بالسيارة للمتابعة"
                      : "Select your OBD-II scanner connection interface"}
                  </p>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                {[
                  {
                    id: "bluetooth" as const,
                    title: isAr ? "بلوتوث (Bluetooth)" : "Bluetooth",
                    desc: isAr
                      ? "الأكثر شيوعاً لأجهزة ELM327"
                      : "Wireless OBD-II adapter",
                    tag: "ELM327",
                    recommended: true,
                    icon: Bluetooth,
                  },
                  {
                    id: "wifi" as const,
                    title: isAr ? "واي فاي (Wi-Fi)" : "Wi-Fi",
                    desc: isAr
                      ? "اتصال سريع بشبكة الجهاز"
                      : "Local adapter Wi-Fi hotspot",
                    tag: "802.11",
                    recommended: false,
                    icon: Wifi,
                  },
                  {
                    id: "usb" as const,
                    title: isAr ? "كابل / USB" : "Cable / USB",
                    desc: isAr
                      ? "اتصال مباشر مستقر"
                      : "Direct wired connection",
                    tag: "USB-OBD",
                    recommended: false,
                    icon: Cable,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = adapterMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAdapterMode(opt.id)}
                      className={`group flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-3 text-start transition-all duration-150 active:scale-[0.99] sm:flex-col sm:items-start sm:p-4 ${
                        active
                          ? "border-[var(--brand-primary)] bg-gradient-to-br from-[#f0f7ff] via-[var(--bg-surface)] to-[#e5f1ff] shadow-[var(--shadow-sm)] dark:from-blue-500/15 dark:via-slate-900 dark:to-blue-950/30"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:border-[var(--brand-soft-border)] hover:bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3 sm:w-full sm:flex-col sm:items-start sm:gap-2.5">
                        <div className="flex items-center justify-between sm:w-full">
                          <span
                            className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-all ${
                              active
                                ? "bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-[0_4px_12px_rgba(0,123,255,0.28)]"
                                : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--brand-primary)]"
                            }`}
                          >
                            <Icon className="size-5" />
                          </span>

                          {/* Clean desktop radio + tag */}
                          <div className="hidden items-center gap-1.5 sm:flex">
                            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--text-muted)]">
                              {opt.tag}
                            </span>
                            <span
                              className={`flex size-4.5 items-center justify-center rounded-full border-2 transition-colors ${
                                active
                                  ? "border-[var(--brand-primary)] bg-[var(--bg-surface)]"
                                  : "border-[var(--border-strong)]"
                              }`}
                            >
                              {active ? (
                                <span className="size-2 rounded-full bg-[var(--brand-primary)]" />
                              ) : null}
                            </span>
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                              {opt.title}
                            </p>
                            {opt.recommended ? (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-extrabold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                {isAr ? "الافتراضي" : "Popular"}
                              </span>
                            ) : null}
                            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--text-muted)] sm:hidden">
                              {opt.tag}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] sm:text-xs">
                            {opt.desc}
                          </p>
                        </div>
                      </div>

                      {/* Sleek Mobile Dot-in-Ring Radio */}
                      <span
                        className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors sm:hidden ${
                          active
                            ? "border-[var(--brand-primary)] bg-[var(--bg-surface)]"
                            : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                        }`}
                      >
                        {active ? (
                          <span className="size-2.5 rounded-full bg-[var(--brand-primary)]" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>

              <Button
                type="button"
                onClick={() => setScanStage("guide")}
                className="h-11 w-full rounded-2xl text-sm font-bold shadow-[var(--shadow-sm)] sm:h-12 sm:text-base"
              >
                <span>{isAr ? "متابعة الاتصال" : "Continue"}</span>
                <Chevron className="size-4" />
              </Button>
            </div>
          ) : null}

          {scanStage === "guide" ? (
            <div className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-[var(--brand-primary)]">
                    {isAr ? "الخطوة 2 من 3" : "Step 2 of 3"}
                  </span>
                  <h2 className="text-base font-extrabold sm:text-lg">
                    {isAr ? "تجهيز الاتصال" : "Prepare adapter connection"}
                  </h2>
                </div>
                <StatusChip tone="info" withDot={false}>
                  {adapterMode.toUpperCase()}
                </StatusChip>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)]/70 bg-[var(--bg-surface-subtle)] p-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-xs font-extrabold text-white">
                    1
                  </span>
                  <div>
                    <p className="text-xs font-extrabold sm:text-sm">
                      {isAr ? "جهز سيارتك" : "Prepare your vehicle"}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {isAr
                        ? "اركن السيارة بأمان وأدر المفتاح إلى وضع التشغيل (Ignition ON)."
                        : "Park safely and turn ignition to ON without starting or at idle."}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)]/70 bg-[var(--bg-surface-subtle)] p-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-xs font-extrabold text-white">
                    2
                  </span>
                  <div>
                    <p className="text-xs font-extrabold sm:text-sm">
                      {isAr ? "ركّب قارئ الأعطال" : "Connect your adapter"}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {isAr
                        ? "صل جهاز OBD-II بمنفذ الفحص أسفل عجلة القيادة."
                        : "Plug your OBD-II scanner firmly into the port under the steering column."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-warning-text)]">
                {isAr
                  ? "عرض تجريبي: لا يتم إنشاء اتصال حقيقي بجهاز OBD-II في هذا الوضع."
                  : "Prototype demonstration. No real device connection is made."}
              </div>

              <div className="flex gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setScanStage("select")}
                  className="h-11 rounded-2xl px-5"
                >
                  {isAr ? "رجوع" : "Back"}
                </Button>
                <Button
                  type="button"
                  onClick={handleStartGuidedScan}
                  className="h-11 flex-1 rounded-2xl text-sm font-bold shadow-[var(--shadow-sm)] sm:text-base"
                >
                  {isAr ? "اتصال وبدء الفحص" : "Connect & start scan"}
                </Button>
              </div>
            </div>
          ) : null}

          {scanStage === "scanning" ? (
            <div className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-xs)]">
              <div className="mx-auto flex size-16 animate-pulse items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                <Search className="size-8" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-extrabold">
                  {isAr ? "جاري فحص سيارتك..." : "Scanning your vehicle"}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {isAr
                    ? "يتم الآن قراءة وحدات المحرك والكهرباء"
                    : "Reading live ECU & sensor telemetry"}
                </p>
              </div>
              <div className="mx-auto max-w-sm space-y-2 text-start text-xs font-semibold">
                <div className="flex items-center justify-between rounded-xl bg-[var(--bg-surface-subtle)] px-3.5 py-2.5">
                  <span>
                    {isAr
                      ? "المحرك وناقل الحركة"
                      : "Engine & transmission"}
                  </span>
                  <CheckCircle2 className="size-4 text-[var(--brand-primary)]" />
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[var(--bg-surface-subtle)] px-3.5 py-2.5">
                  <span>
                    {isAr ? "الأنظمة الكهربائية" : "Electrical systems"}
                  </span>
                  <Activity className="size-4 animate-spin text-[var(--brand-primary)]" />
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleCancelGuidedScan}
                className="rounded-2xl"
              >
                {isAr ? "إلغاء الفحص" : "Cancel scan"}
              </Button>
            </div>
          ) : null}

          {scanStage === "result" && lastResultScan ? (
            <div className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-xs)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase text-[var(--brand-primary)]">
                    {isAr ? "نتائج الفحص" : "Scan results"}
                  </span>
                  <h2 className="text-xl font-extrabold">
                    {lastResultScan.codes[0]?.code ?? "P0301"} —{" "}
                    {lastResultScan.codes[0]?.description[locale] ??
                      (isAr
                        ? "رصد تقطيع في الأسطوانة 1"
                        : "Cylinder 1 misfire detected")}
                  </h2>
                </div>
                <StatusChip tone={lastResultScan.status}>
                  {lastResultScan.statusLabel[locale]}
                </StatusChip>
              </div>

              <div className="space-y-2 rounded-2xl bg-[var(--bg-surface-subtle)] p-4 text-sm">
                <p className="font-bold">
                  {isAr ? "الخطوة الموصى بها" : "Recommended next step"}
                </p>
                <p className="text-[var(--text-secondary)]">
                  {lastResultScan.recommendation[locale]}
                </p>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <Button asChild className="h-11 rounded-2xl font-bold">
                  <Link href={`/${locale}/driver/workshops`}>
                    <Wrench className="size-4" />
                    <span>{isAr ? "ابحث عن ميكانيكي" : "Find a mechanic"}</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 rounded-2xl font-bold"
                >
                  <Link
                    href={`/${locale}/driver/assistant?scanId=${lastResultScan.id}`}
                  >
                    <MessageCircle className="size-4 text-[var(--brand-primary)]" />
                    <span>{isAr ? "اسأل المساعد الذكي" : "Ask AI Chat"}</span>
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setScanStage("select")}
                  className="h-11 rounded-2xl font-bold"
                >
                  {isAr ? "إعادة الفحص" : "Scan again"}
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 rounded-2xl font-bold"
                >
                  <Link href={`/${locale}/driver/scans/${lastResultScan.id}`}>
                    <Eye className="size-4" />
                    <span>{isAr ? "التقرير الكامل" : "Full scan detail"}</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: CAR DIAGNOSTIC SYMPTOM CHECKER */}
      {hubTab === "symptom" ? (
        <div className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-sm)] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
                {isAr ? "ما المشكلة التي تلاحظها؟" : "Car diagnostic"}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] sm:text-xs">
                {isAr
                  ? "حدد عرضاً أو أكثر للحصول على تحليل وتوجيه فوري"
                  : "Select one or more symptoms to view instant guidance"}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)]/80 px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand-soft-text)]">
              <span>
                {isAr
                  ? `${selectedSymptoms.length} محدد`
                  : `${selectedSymptoms.length} selected`}
              </span>
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {SYMPTOMS.map((sym) => {
              const checked = selectedSymptoms.includes(sym.id);
              const SymIcon = sym.icon;
              return (
                <button
                  key={sym.id}
                  type="button"
                  onClick={() =>
                    setSelectedSymptoms((prev) =>
                      prev.includes(sym.id)
                        ? prev.filter((i) => i !== sym.id)
                        : [...prev, sym.id],
                    )
                  }
                  className={`group flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-3 text-start transition-all duration-150 active:scale-[0.99] ${
                    checked
                      ? "border-[var(--brand-primary)] bg-gradient-to-br from-[#f0f7ff] via-[var(--bg-surface)] to-[#e5f1ff] shadow-[var(--shadow-xs)] dark:from-blue-500/15 dark:via-slate-900 dark:to-blue-950/30"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:border-[var(--brand-soft-border)] hover:bg-[var(--bg-surface)]"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-xl border transition-transform group-hover:scale-105 ${sym.iconTone}`}
                    >
                      <SymIcon className="size-4.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                        {isAr ? sym.ar : sym.en}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--text-muted)]">
                        {isAr ? sym.hintAr : sym.hintEn}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                      checked
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-2xs"
                        : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="symptom-notes-input"
              className="block text-[11px] font-bold text-[var(--text-secondary)]"
            >
              {isAr
                ? "ملاحظات إضافية (اختياري)"
                : "Additional notes (optional)"}
            </label>
            <textarea
              id="symptom-notes-input"
              value={symptomNote}
              onChange={(e) => setSymptomNote(e.target.value)}
              rows={2}
              placeholder={
                isAr
                  ? "مثال: الصوت يظهر عند الضغط على الفرامل بعد سرعة 60..."
                  : "Optional description (e.g. happens when braking above 60 km/h)"
              }
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 sm:text-sm"
            />
          </div>

          <Button
            type="button"
            disabled={selectedSymptoms.length === 0}
            onClick={() => setShowGuidance(true)}
            className="h-11 w-full rounded-2xl text-sm font-bold shadow-[var(--shadow-sm)] sm:h-12 sm:text-base"
          >
            <Sparkles className="size-4" />
            <span>
              {isAr ? "عرض التوجيه التشخيصي" : "Get diagnostic guidance"}
            </span>
          </Button>

          {showGuidance && matchedGuidance.length > 0 ? (
            <div className="space-y-3 rounded-2xl border border-[var(--brand-soft-border)] bg-gradient-to-br from-[#eef6ff] to-[var(--bg-surface)] p-4 dark:from-blue-500/12 dark:to-slate-900 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                  <AlertTriangle className="size-4 text-[var(--brand-primary)]" />
                  <span>
                    {isAr ? "التوجيه المبدئي" : "Diagnostic guidance"}
                  </span>
                </h3>
                <span className="text-[11px] font-bold text-[var(--text-muted)]">
                  {matchedGuidance.length}{" "}
                  {isAr ? "نتائج" : "item(s)"}
                </span>
              </div>

              <div className="space-y-2.5">
                {matchedGuidance.map((item) => {
                  const SymIcon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-sm shadow-[var(--shadow-xs)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex size-7 shrink-0 items-center justify-center rounded-lg border ${item.iconTone}`}
                          >
                            <SymIcon className="size-3.5" />
                          </span>
                          <p className="text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                            {isAr ? item.ar : item.en}
                          </p>
                        </div>
                        <StatusChip tone={item.urgency}>
                          {item.urgency === "critical"
                            ? isAr
                              ? "عاجل"
                              : "Urgent"
                            : item.urgency === "warning"
                              ? isAr
                                ? "تنبيه"
                                : "Caution"
                              : isAr
                                ? "فحص"
                                : "Advisory"}
                        </StatusChip>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {isAr ? item.adviceAr : item.adviceEn}
                      </p>
                    </div>
                  );
                })}
              </div>

              {symptomNote.trim() ? (
                <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
                  <span className="font-bold text-[var(--text-primary)]">
                    {isAr ? "ملاحظتك:" : "Your note:"}{" "}
                  </span>
                  {symptomNote.trim()}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button asChild size="sm" className="rounded-xl font-bold">
                  <Link href={`/${locale}/driver/workshops`}>
                    <Wrench className="size-3.5" />
                    <span>{isAr ? "ابحث عن ميكانيكي" : "Find a mechanic"}</span>
                  </Link>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setHubTab("obd")}
                  className="rounded-xl font-bold"
                >
                  <Bluetooth className="size-3.5" />
                  <span>{isAr ? "تشغيل فحص OBD-II" : "Run OBD scan"}</span>
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant="secondary"
                  className="rounded-xl font-bold"
                >
                  <Link href={`/${locale}/driver/assistant`}>
                    <MessageCircle className="size-3.5" />
                    <span>{isAr ? "اسأل المساعد" : "Ask AI"}</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: PRESERVED ADVANCED TOOLS (Simulator, Web Bluetooth BLE, Manual/JSON/CSV Upload) */}
      {hubTab === "advanced" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              {
                id: "simulator" as const,
                label: isAr ? "محاكي الأعطال" : "OBD Simulator",
                icon: Plus,
              },
              {
                id: "ble" as const,
                label: "Web Bluetooth (BLE)",
                icon: Bluetooth,
              },
              {
                id: "manual" as const,
                label: isAr ? "إدخال يدوي / JSON / CSV" : "Manual & File Import",
                icon: FileUp,
              },
            ].map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setAdvancedMode(tool.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold ${
                    advancedMode === tool.id
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </div>

          {advancedMode === "simulator" ? (
            <SimulatorPanel
              locale={locale}
              dict={dict}
              vehicleId={selectedVehicleId}
              onBusyChange={() => {}}
              onScanSaved={() => void loadWorkspace()}
            />
          ) : null}
          {advancedMode === "ble" ? (
            <BlePanel
              locale={locale}
              dict={dict}
              vehicleId={selectedVehicleId}
              onBusyChange={() => {}}
              onScanSaved={() => void loadWorkspace()}
              onSwitchMethod={(method) => setAdvancedMode(method)}
            />
          ) : null}
          {advancedMode === "manual" ? (
            <ManualUploadPanel
              locale={locale}
              dict={dict}
              vehicleId={selectedVehicleId}
              onScanSaved={() => void loadWorkspace()}
            />
          ) : null}
        </div>
      ) : null}

      {/* RECENT SCAN HISTORY (Always visible below) */}
      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-extrabold sm:text-base">
            <History className="size-4 text-[var(--brand-primary)]" />
            <span>{isAr ? "سجل الفحوصات المحفوظة" : "Saved scan history"}</span>
          </h2>
          <Link
            href={`/${locale}/driver/reports`}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)]/70 px-2.5 py-1 text-[11px] font-bold text-[var(--brand-soft-text)] transition-colors hover:bg-[var(--brand-soft)]"
          >
            <span>{isAr ? "كل التقارير" : "All reports"}</span>
          </Link>
        </div>

        {workspace.scanHistory.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            {isAr
              ? "لا توجد فحوصات محفوظة بعد."
              : "No scans recorded yet."}
          </p>
        ) : (
          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            {workspace.scanHistory.slice(0, 6).map((scan) => (
              <Link
                key={scan.id}
                href={`/${locale}/driver/scans/${scan.id}`}
                className="group flex min-w-0 items-center justify-between gap-2.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 transition-all hover:border-[var(--brand-primary)] hover:bg-[var(--bg-surface)] hover:shadow-xs"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--brand-primary)]">
                    <Activity className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                      {scan.adapterName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <Clock className="size-3 shrink-0" />
                      <span className="truncate">
                        {scan.scannedAt[locale]} · {scan.dtcCount}{" "}
                        {dict.common.dtcUnit}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <StatusChip tone={scan.status}>
                    {scan.statusLabel[locale]}
                  </StatusChip>
                  <Chevron className="size-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
