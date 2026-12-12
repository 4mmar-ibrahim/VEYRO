"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  CalendarCheck,
  ChevronDown,
  Cpu,
  FileSearch,
  Headset,
  HelpCircle,
  Loader2,
  Lock,
  Receipt,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
import { SupportConversation } from "@/components/features/support-conversation";
import { LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { consumerChatService } from "@/lib/data/consumer-services";
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import { driverService } from "@/lib/data/services";
import type {
  AssistantChatResponse,
  AssistantHistoryMessage,
  AssistantStatusPayload,
  ChatThreadRecord,
  Locale,
  VehicleRecord,
  VehicleScanSummary,
} from "@/types/veyro";

interface DriverChatViewProps {
  locale: Locale;
  dict: AppDictionary;
}

interface ApiChatBubble {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  structured?: AssistantChatResponse;
}

interface FailedAiAttempt {
  message: string;
  scanId?: string;
  history: AssistantHistoryMessage[];
  errorTitle: string;
  errorDesc: string;
  apiError?: string;
}

const FAQS = [
  {
    id: "obd",
    iconKey: "cpu" as const,
    tagAr: "الفحص الذكي",
    tagEn: "OBD-II Scan",
    qEn: "How does OBD-II scanning work?",
    qAr: "كيف يعمل فحص OBD-II للسيارة؟",
    aEn: "Connect an adapter via Bluetooth, Wi-Fi, or USB, or use the Symptom Checker & Simulator directly from the Scan tab.",
    aAr: "صل قطعة الفحص عبر البلوتوث أو الواي فاي أو الكابل، أو استخدم تشخيص الأعراض والمحاكي مباشرة من تبويب الفحص.",
  },
  {
    id: "booking",
    iconKey: "calendar" as const,
    tagAr: "الحجوزات",
    tagEn: "Bookings",
    qEn: "Can I cancel or reschedule a booking?",
    qAr: "هل يمكنني تعديل أو إلغاء الحجز؟",
    aEn: "Yes. Open Bookings > Upcoming to reschedule or cancel any active booking before work starts.",
    aAr: "نعم، افتح تبويب الحجوزات > القادمة لتعديل الموعد أو الإلغاء في أي وقت قبل بدء التنفيذ.",
  },
  {
    id: "pricing",
    iconKey: "receipt" as const,
    tagAr: "الأسعار",
    tagEn: "Pricing",
    qEn: "Are prices guaranteed?",
    qAr: "هل الأسعار شاملة وواضحة؟",
    aEn: "Starting prices include initial inspection plus a transparent 50 EGP platform service fee shown before confirmation.",
    aAr: "تشمل الأسعار المبدئية الفحص الأساسي مع رسوم خدمة واضحة بقيمة ٥٠ ج.م تظهر لك بالكامل قبل تأكيد الحجز.",
  },
  {
    id: "privacy",
    iconKey: "lock" as const,
    tagAr: "الخصوصية",
    tagEn: "Privacy",
    qEn: "Is my vehicle data and scan history private?",
    qAr: "هل بيانات سيارتي وفحوصات الأعطال آمنة؟",
    aEn: "Yes. Your vehicle profile, VIN details, and diagnostic history stay scoped to your account and are never shared without permission.",
    aAr: "نعم، تظل بيانات مركبتك وسجل الفحوصات محمية ومقصورة على حسابك فقط ولا تتم مشاركتها إلا بموافقتك.",
  },
];

const QUICK_CHAT_PROMPTS = [
  {
    shortEn: "Code P0420 meaning",
    shortAr: "تفسير كود P0420",
    en: "Explain check-engine code P0420",
    ar: "تفسير كود عطل المحرك P0420",
  },
  {
    shortEn: "Engine idle shake",
    shortAr: "اهتزاز المحرك",
    en: "Engine shakes slightly at idle",
    ar: "اهتزاز المحرك عند الوقوف",
  },
  {
    shortEn: "Brake squeaking",
    shortAr: "صفير الفرامل",
    en: "Brake squeaking noise advice",
    ar: "صوت صفير مع ضغط الفرامل",
  },
  {
    shortEn: "Oil change timing",
    shortAr: "موعد تغيير الزيت",
    en: "Recommended oil change interval",
    ar: "متى أغيّر زيت المحرك؟",
  },
];

interface PromptGridProps {
  isAr: boolean;
  disabled?: boolean;
  onSelect: (fullText: string) => void;
}

function SuggestedPromptGrid({
  isAr,
  disabled = false,
  onSelect,
}: PromptGridProps) {
  return (
    <div className="grid grid-cols-2 gap-2 pt-1">
      {QUICK_CHAT_PROMPTS.map((chip) => {
        const shortLabel = isAr ? chip.shortAr : chip.shortEn;
        const fullPrompt = isAr ? chip.ar : chip.en;
        return (
          <button
            key={chip.en}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(fullPrompt)}
            className="flex cursor-pointer items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-start text-[11px] font-bold text-[var(--text-secondary)] shadow-2xs transition-all hover:border-[var(--brand-primary)] hover:bg-[var(--brand-soft)]/45 hover:text-[var(--brand-soft-text)] active:scale-[0.98]"
          >
            <Sparkles className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
            <span className="truncate">{shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

function localizeDemoMessageText(
  msgId: string,
  rawText: string,
  isAr: boolean,
): string {
  if (!isAr) return rawText;
  if (
    msgId === "msg_3" ||
    rawText.startsWith("Hello! Share any fault code")
  ) {
    return "اسألني عن أكواد أعطال OBD-II، لمبات تحذير التابلوه، أو النصائح الأولية قبل زيارة الورشة.";
  }
  if (msgId === "msg_4" || rawText.startsWith("Welcome to VEYRO Support!")) {
    return "أهلاً بك في دعم VEYRO! كيف يمكننا مساعدتك بخصوص مركبتك أو خدمات المنصة؟";
  }
  return rawText;
}

export function DriverChatView({ locale }: DriverChatViewProps) {
  const searchParams = useSearchParams();
  const { notify } = useFeedback();
  const isAr = locale === "ar";
  const apiMode = isApiMode();
  const scanParam = searchParams.get("scanId");

  const [loading, setLoading] = React.useState(true);
  const [chatMode, setChatMode] = React.useState<"assistant" | "support">("assistant");
  const [threads, setThreads] = React.useState<ChatThreadRecord[]>([]);
  const [activeThreadId, setActiveThreadId] = React.useState<string>("");
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [viewTab, setViewTab] = React.useState<"messages" | "faq">(
    "messages",
  );
  const [openFaqIndex, setOpenFaqIndex] = React.useState<number>(0);
  const [scanSummaryHint, setScanSummaryHint] = React.useState<string | null>(
    null,
  );

  // Stage 6 Live AI Gateway State (`NEXT_PUBLIC_VEYRO_DATA_SOURCE=api`)
  const [assistantStatus, setAssistantStatus] =
    React.useState<AssistantStatusPayload | null>(null);
  const [apiMessages, setApiMessages] = React.useState<ApiChatBubble[]>([]);
  const apiConversationRef = React.useRef<HTMLDivElement>(null);
  const [availableScans, setAvailableScans] = React.useState<
    VehicleScanSummary[]
  >([]);
  const [availableVehicles, setAvailableVehicles] = React.useState<
    VehicleRecord[]
  >([]);
  const [selectedScanId, setSelectedScanId] = React.useState<string>("");
  const [scanContextError, setScanContextError] = React.useState<string | null>(
    null,
  );
  const [failedAttempt, setFailedAttempt] =
    React.useState<FailedAiAttempt | null>(null);

  React.useEffect(() => {
    let active = true;

    if (apiMode) {
      void (async () => {
        setLoading(true);
        setScanContextError(null);
        try {
          const [statusPayload, workspace] = await Promise.all([
            driverService.getAssistantStatus(),
            driverService.getWorkspace(),
          ]);
          if (!active) return;
          setAssistantStatus(statusPayload);
          setAvailableScans(workspace.scanHistory);
          setAvailableVehicles(workspace.vehicles);

          setApiMessages([
            {
              id: "ai_welcome",
              role: "assistant",
              text: isAr
                ? "مرحباً بك في مساعد VEYRO الذكي للتشخيص. اسألني عن أي كود عطل OBD-II أو عرض تشخيصي، أو أرفق فحصاً محفوظاً للحصول على توجيه آمن."
                : "Welcome to VEYRO AI Diagnostic Assistant. Ask about any OBD-II code or vehicle symptom, or attach a saved scan snapshot for grounded safety guidance.",
              createdAt: new Date().toISOString(),
            },
          ]);

          if (scanParam) {
            try {
              const detail = await driverService.getScanById(scanParam);
              if (!active) return;
              const codeList =
                detail.scan.codes.map((c) => c.code).join(", ") || "0 DTCs";
              setSelectedScanId(detail.scan.id);
              setScanSummaryHint(
                `${detail.vehicle?.makeModel ?? ""} · ${codeList}`,
              );
              setDraft(
                isAr
                  ? `لدي نتيجة فحص (${codeList}) لسيارتي ${detail.vehicle?.makeModel ?? ""} — ما الخطوة الموصى بها؟`
                  : `My scan showed (${codeList}) on ${detail.vehicle?.makeModel ?? ""} — what should I check next?`,
              );
            } catch (err) {
              if (!active) return;
              setSelectedScanId("");
              setScanSummaryHint(null);
              setScanContextError(
                err instanceof DataLayerError
                  ? err.localizedMessage[locale]
                  : isAr
                    ? "تعذر إرفاق الفحص المحدد أو أنه لا يخص حسابك."
                    : "Selected diagnostic scan could not be attached to this chat.",
              );
            }
          }
        } catch (err) {
          if (!active) return;
          setFailedAttempt({
            message: "",
            history: [],
            errorTitle: isAr
              ? "تعذر تحميل حالة المساعد الذكي"
              : "Could not load AI Assistant workspace",
            errorDesc:
              err instanceof DataLayerError
                ? err.localizedMessage[locale]
                : isAr
                  ? "يرجى التحقق من اتصالك والمحاولة مجدداً."
                  : "Please check your session and try again.",
          });
        } finally {
          if (active) setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }

    // Demo Mode: dedicated AI Chatbot & Support only (no person/customer names)
    void (async () => {
      const allThreads = await consumerChatService.listThreads();
      if (!active) return;
      const assistantThreads = allThreads.filter(
        (t) => t.peerType === "ai" || t.peerType === "support",
      );
      setThreads(assistantThreads);
      const aiThread =
        assistantThreads.find((t) => t.peerType === "ai") ??
        assistantThreads[0];
      if (aiThread) setActiveThreadId(aiThread.id);

      if (scanParam) {
        try {
          const detail = await driverService.getScanById(scanParam);
          if (active) {
            const codeList =
              detail.scan.codes.map((c) => c.code).join(", ") || "0 DTCs";
            setScanSummaryHint(
              `${detail.vehicle?.makeModel ?? ""} · ${codeList}`,
            );
            setDraft(
              isAr
                ? `لدي نتيجة فحص (${codeList}) لسيارتي ${detail.vehicle?.makeModel ?? ""} — ما الخطوة الموصى بها؟`
                : `My scan showed (${codeList}) on ${detail.vehicle?.makeModel ?? ""} — what should I check next?`,
            );
          }
        } catch {
          // Ignore missing scan reference safely in demo mode.
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [apiMode, isAr, locale, scanParam]);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) ?? threads[0] ?? null;

  const executeApiAsk = async (
    textToSend: string,
    scanIdForRequest: string | undefined,
    historyPayload: AssistantHistoryMessage[],
    appendUserBubble: boolean,
  ) => {
    setSending(true);
    setFailedAttempt(null);

    if (appendUserBubble) {
      setApiMessages((prev) => [
        ...prev,
        {
          id: `usr_${Date.now().toString(36)}`,
          role: "user",
          text: textToSend,
          createdAt: new Date().toISOString(),
        },
      ]);
      setDraft("");
    }

    try {
      const result = await driverService.askAssistant({
        message: textToSend,
        locale,
        ...(scanIdForRequest ? { scanId: scanIdForRequest } : {}),
        history: historyPayload,
      });

      setApiMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now().toString(36)}`,
          role: "assistant",
          text: result.reply,
          createdAt: new Date().toISOString(),
          structured: result,
        },
      ]);
    } catch (err) {
      const errorDesc =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : isAr
            ? "تعذر الوصول إلى خدمة المساعد الذكي. يرجى إعادة المحاولة."
            : "Failed to get a valid response from the AI chatbot service. Please retry.";

      setFailedAttempt({
        message: textToSend,
        scanId: scanIdForRequest,
        history: historyPayload,
        errorTitle: isAr
          ? "فشل الاتصال بالمساعد الذكي (خطأ خادم/مزوّد)"
          : "AI Chatbot Service Error",
        errorDesc,
        apiError: err instanceof DataLayerError ? err.apiError : undefined,
      });
    } finally {
      setSending(false);
    }
  };

  const handleApiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    const historyPayload: AssistantHistoryMessage[] = apiMessages
      .filter((m) => m.id !== "ai_welcome")
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    await executeApiAsk(
      trimmed,
      selectedScanId || undefined,
      historyPayload,
      true,
    );
  };

  const handleRetryFailedAttempt = async () => {
    if (!failedAttempt || !failedAttempt.message || sending) return;
    await executeApiAsk(
      failedAttempt.message,
      failedAttempt.scanId,
      failedAttempt.history,
      false,
    );
  };

  const handleDemoSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim()) return;
    setSending(true);
    try {
      const updated = await consumerChatService.sendMessage(
        activeThread.id,
        draft,
        locale,
      );
      setThreads((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t)),
      );
      setDraft("");
    } catch {
      notify({
        tone: "error",
        title: isAr ? "تعذر إرسال الرسالة" : "Could not send message",
      });
    } finally {
      setSending(false);
    }
  };

  const handleSelectScanAttachment = (val: string) => {
    setScanContextError(null);
    if (val === "none") {
      setSelectedScanId("");
      setScanSummaryHint(null);
      return;
    }
    const found = availableScans.find((s) => s.id === val);
    if (!found) return;
    const veh = availableVehicles.find((v) => v.id === found.vehicleId);
    const codeList = found.codes.map((c) => c.code).join(", ") || "0 DTCs";
    setSelectedScanId(found.id);
    setScanSummaryHint(`${veh?.makeModel ?? ""} · ${codeList}`);
  };

  React.useEffect(() => {
    const conversation = apiConversationRef.current;
    if (conversation && (apiMessages.length > 1 || sending || failedAttempt)) {
      conversation.scrollTop = conversation.scrollHeight;
    }
  }, [apiMessages.length, sending, failedAttempt]);

  const chatSelector = apiMode && (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="chat-mode" className="text-sm font-bold">{isAr ? "نوع المحادثة" : "Chat with"}</label>
      <Select value={chatMode} onValueChange={(value) => setChatMode(value === "support" ? "support" : "assistant")}>
        <SelectTrigger id="chat-mode" className="w-auto min-w-40"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="assistant">{isAr ? "المساعد الذكي" : "AI assistant"}</SelectItem>
          <SelectItem value="support">{isAr ? "الدعم البشري" : "Human support"}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );

  if (apiMode && chatMode === "support") {
    return <div className="space-y-3">
      {chatSelector}
      <h1 className="flex items-center gap-2 text-lg font-extrabold"><Headset className="size-5" aria-hidden />{isAr ? "فريق دعم VEYRO" : "VEYRO support team"}</h1>
      <SupportConversation path="/driver/support/messages" locale={locale} />
    </div>;
  }

  if (loading) {
    return <div className="space-y-3">{chatSelector}<LoadingState rows={5} /></div>;
  }

  // API Mode View: Direct Authenticated AI Assistant Gateway + Verified Scan Context
  if (apiMode) {
    const governanceBlocked =
      assistantStatus !== null && !assistantStatus.allowAiDiagnosticHandoff;
    const upstreamUnconfigured =
      assistantStatus !== null && !assistantStatus.configured;

    return (
      <div className="space-y-3 sm:space-y-5">
        {chatSelector}
        {/* Governance or Upstream Configuration Notices */}
        {governanceBlocked ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-sm text-[var(--status-critical-text)]"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              {isAr
                ? "تم إيقاف المساعد الذكي للتشخيص مؤقتاً من إعدادات حوكمة المنصة."
                : "AI diagnostic handoff is temporarily paused in platform governance settings."}
            </span>
          </div>
        ) : null}

        {upstreamUnconfigured ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 text-sm text-[var(--status-warning-text)]"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              {isAr
                ? "تنبيه الخادم: رابط مزود الشات بوت (CHATBOT_API_URL) غير مضبوط في بيئة الخادم حالياً."
                : "Server Notice: Upstream trained chatbot endpoint (CHATBOT_API_URL) is not configured in server env yet."}
            </span>
          </div>
        ) : null}

        {scanContextError ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-2.5 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3.5 text-sm text-[var(--status-critical-text)]"
          >
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <span>{scanContextError}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanContextError(null)}
              aria-label={isAr ? "إغلاق" : "Dismiss"}
            >
              <X className="size-4" />
            </button>
          </div>
        ) : null}

        <section aria-labelledby="veyro-assistant-heading" className="flex h-[calc(100dvh-var(--veyro-dock-offset)-13.25rem)] min-h-[19rem] max-h-[780px] min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)] sm:rounded-3xl lg:h-[calc(100dvh-12rem)]">
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--border-subtle)] px-3 py-2.5 sm:px-5 sm:py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white">
                <Bot className="size-5" aria-hidden />
              </div>
              <h1 id="veyro-assistant-heading" className="text-base font-extrabold leading-tight text-[var(--text-primary)] sm:text-lg">
                {isAr ? "مساعد VEYRO الذكي" : "AI Mechanic Assistant"}
              </h1>
            </div>
              <StatusChip
                tone={
                  governanceBlocked
                    ? "critical"
                    : upstreamUnconfigured
                      ? "warning"
                      : "healthy"
                }
              >
                {governanceBlocked
                  ? isAr
                    ? "متوقف بالإدارة"
                    : "Governance Paused"
                  : upstreamUnconfigured
                    ? isAr
                      ? "غير مُعد بالخادم"
                      : "Gateway Unconfigured"
                    : isAr
                      ? "متصل عبر الخادم"
                      : "Server Gateway Ready"}
              </StatusChip>
          </header>
          <div className="min-w-0 shrink-0 space-y-1 border-b border-[var(--border-subtle)] px-3 py-2 sm:px-5">
            <label
              htmlFor="assistant-scan-selector"
              className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)]"
            >
              <FileSearch className="size-3.5 text-[var(--brand-primary)]" />
              <span>
                {isAr
                  ? "إرفاق تقرير فحص (اختياري)"
                  : "Attach a scan (optional)"}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <Select
                value={selectedScanId || "none"}
                onValueChange={handleSelectScanAttachment}
              >
                <SelectTrigger id="assistant-scan-selector" className="min-h-10 min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {isAr
                      ? "محادثة عامة"
                      : "General chat"}
                  </SelectItem>
                  {availableScans.map((scn) => {
                    const veh = availableVehicles.find(
                      (v) => v.id === scn.vehicleId,
                    );
                    return (
                      <SelectItem key={scn.id} value={scn.id}>
                        {`${veh?.makeModel ?? scn.vehicleId} · ${scn.dtcCount} DTCs (${scn.adapterName})`}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {selectedScanId ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleSelectScanAttachment("none")}
                >
                  {isAr ? "إزالة" : "Clear"}
                </Button>
              ) : null}
            </div>
            {scanSummaryHint ? (
              <p className="text-xs font-semibold text-[var(--brand-primary)]">
                {scanSummaryHint}
              </p>
            ) : null}
          </div>


          <div ref={apiConversationRef} tabIndex={0} aria-label={isAr ? "رسائل المحادثة" : "Chat messages"}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[var(--bg-canvas)] p-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand-primary)] sm:space-y-5 sm:p-6">
            <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm text-[var(--text-secondary)]">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 py-2 font-semibold [&::-webkit-details-marker]:hidden">
                <ShieldCheck className="size-4 shrink-0 text-[var(--brand-primary)]" />
                {isAr ? "تنبيه السلامة" : "Safety information"}
                <ChevronDown className="ms-auto size-4 shrink-0" />
              </summary>
              <p className="border-t border-[var(--border-subtle)] px-3 py-2 leading-relaxed">
              {assistantStatus?.safetyNotice[locale] ??
                (isAr
                  ? "التوجيه التشخيصي بالذكاء الاصطناعي استرشادي فقط ولا يغني عن الفحص الفعلي لدى فني مختص."
                  : "AI diagnostic guidance is advisory only and does not replace physical inspection by a qualified technician.")}
              </p>
            </details>
            {apiMessages.map((msg) => {
              const isUser = msg.role === "user";
              const st = msg.structured;
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser ? (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                      <Bot className="size-3.5" />
                    </span>
                  ) : null}
                  <div
                    className={`min-w-0 max-w-[calc(100%-2.25rem)] space-y-2 break-words rounded-2xl px-3 py-2.5 text-sm leading-relaxed sm:max-w-[76%] sm:px-4 sm:py-3 shadow-2xs ${
                      isUser
                        ? "rounded-ee-sm bg-[#075bb4] text-white"
                        : "rounded-ss-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    }`}
                  >
                    {st?.safetyNotice ? (
                      <div
                        className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs font-semibold ${
                          st.severity === "critical"
                            ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)]"
                            : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]"
                        }`}
                      >
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        <span dir="auto">{st.safetyNotice}</span>
                      </div>
                    ) : null}

                    <p dir="auto" className="whitespace-pre-line">
                      {msg.text}
                    </p>

                    {st && st.probableCauses.length > 0 ? (
                      <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs">
                        <p className="font-bold">
                          {isAr ? "الأسباب المحتملة:" : "Probable causes:"}
                        </p>
                        <ul className="list-disc space-y-0.5 ps-4">
                          {st.probableCauses.map((cause, idx) => (
                            <li key={idx} dir="auto">
                              {cause}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {st && st.recommendedActions.length > 0 ? (
                      <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs">
                        <p className="font-bold">
                          {isAr
                            ? "الخطوات الموصى بها:"
                            : "Recommended next steps:"}
                        </p>
                        <ul className="list-disc space-y-0.5 ps-4">
                          {st.recommendedActions.map((step, idx) => (
                            <li key={idx} dir="auto">
                              {step}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {st?.disclaimer ? (
                      <p
                        dir="auto"
                        className="border-t border-[var(--border-subtle)] pt-1.5 text-[11px] text-[var(--text-muted)]"
                      >
                        {st.disclaimer}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {apiMessages.length <= 2 && !sending ? (
              <SuggestedPromptGrid
                isAr={isAr}
                disabled={governanceBlocked || sending}
                onSelect={setDraft}
              />
            ) : null}

            {sending ? (
              <div role="status" className="flex items-end gap-2 justify-start">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                  <Bot className="size-3.5" />
                </span>
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-ss-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
                  <Loader2 className="size-4 motion-safe:animate-spin text-[var(--brand-primary)]" />
                  <span>
                    {isAr
                      ? "جاري تحليل الرسالة عبر المساعد الذكي..."
                      : "Consulting VEYRO AI Assistant..."}
                  </span>
                </div>
              </div>
            ) : null}

            {/* Explicit Upstream Error Notice (Strictly Separate From Real AI Responses) */}
            {failedAttempt ? (
              <div
                role="alert"
                className="space-y-2.5 rounded-2xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-sm text-[var(--status-critical-text)]"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-bold">{failedAttempt.errorTitle}</p>
                    <p className="text-xs">{failedAttempt.errorDesc}</p>
                  </div>
                </div>
                {failedAttempt.message ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={sending}
                    onClick={() => void handleRetryFailedAttempt()}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>{isAr ? "إعادة المحاولة" : "Retry Request"}</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:p-3">
            <form
              onSubmit={(e) => void handleApiSubmit(e)}
              className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1.5 focus-within:border-[var(--brand-primary)] focus-within:ring-2 focus-within:ring-[var(--brand-primary)]/15"
            >
              <Input
                value={draft}
                disabled={governanceBlocked || sending}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  isAr
                    ? "اكتب سؤالك حول الأعطال أو الصيانة..."
                    : "Ask about a fault code or symptom..."
                }
                aria-label={isAr ? "اكتب رسالة" : "Write a message"}
                className="h-11 min-w-0 flex-1 border-0 bg-transparent px-2 text-base shadow-none focus-visible:ring-0"
              />
              <Button
                type="submit"
                disabled={governanceBlocked || sending || !draft.trim()}
                size="icon"
                aria-label={isAr ? "إرسال" : "Send"}
                className="size-11 shrink-0 rounded-xl shadow-xs"
              >
                <Send className="size-4" />
              </Button>
            </form>
          </div>
        </section>
      </div>
    );
  }

  // Demo Mode View: Single Unified AI Chatbot Workspace (no double headers, no person names, composer always visible)
  const aiThread = threads.find((t) => t.peerType === "ai");
  const supportThread = threads.find((t) => t.peerType === "support");

  return (
    <div className="flex h-[calc(100dvh-10.5rem)] min-h-[360px] max-h-[680px] min-w-0 flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)] lg:h-[calc(100dvh-9.5rem)]">
      {/* Single Clean Integrated Header + Tab Switcher */}
      <div className="shrink-0 space-y-2.5 border-b border-[var(--border-subtle)] bg-gradient-to-r from-[#f8fbff] to-[var(--bg-surface)] px-3.5 py-3 dark:from-slate-900 dark:to-slate-900 sm:flex sm:items-center sm:justify-between sm:space-y-0 sm:px-5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs">
              {viewTab === "faq" ? (
                <HelpCircle className="size-4.5" />
              ) : activeThread?.peerType === "support" ? (
                <ShieldCheck className="size-4.5" />
              ) : (
                <Bot className="size-4.5" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-extrabold tracking-tight text-[var(--text-primary)] sm:text-base">
                  {viewTab === "faq"
                    ? isAr
                      ? "الأسئلة الشائعة"
                      : "Help & FAQ"
                    : activeThread?.peerType === "support"
                      ? isAr
                        ? "دعم VEYRO"
                        : "VEYRO Support"
                      : isAr
                        ? "مساعد VEYRO الذكي"
                        : "VEYRO AI Assistant"}
                </h1>
                {viewTab === "faq" ? (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand-soft-text)]">
                    {isAr ? "دليل سريع" : "Quick Guide"}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    <span>{isAr ? "تجريبي" : "Demo"}</span>
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-[var(--text-muted)]">
                {viewTab === "faq"
                  ? isAr
                    ? "إجابات سريعة حول الفحص، الحجوزات، والتسعير"
                    : "Quick answers on OBD-II scans, bookings & pricing"
                  : (scanSummaryHint ??
                    (isAr
                      ? "تشخيص الأعطال الفوري · خصوصية محمية"
                      : "Instant OBD-II guidance · Privacy protected"))}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/85 p-1 sm:w-auto sm:shrink-0">
          <button
            type="button"
            onClick={() => {
              if (aiThread) setActiveThreadId(aiThread.id);
              setViewTab("messages");
            }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors sm:text-xs ${
              viewTab === "messages" && activeThread?.peerType !== "support"
                ? "bg-[var(--brand-primary)] text-white shadow-2xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Bot className="size-3.5 shrink-0" />
            <span>{isAr ? "المساعد" : "AI Bot"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (supportThread) setActiveThreadId(supportThread.id);
              setViewTab("messages");
            }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors sm:text-xs ${
              viewTab === "messages" && activeThread?.peerType === "support"
                ? "bg-[var(--brand-primary)] text-white shadow-2xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <ShieldCheck className="size-3.5 shrink-0" />
            <span>{isAr ? "الدعم" : "Support"}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewTab("faq")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors sm:text-xs ${
              viewTab === "faq"
                ? "bg-[var(--brand-primary)] text-white shadow-2xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <HelpCircle className="size-3.5 shrink-0" />
            <span>{isAr ? "الأسئلة" : "FAQ"}</span>
          </button>
        </div>
      </div>

      {viewTab === "faq" ? (
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 sm:p-5">
          <div className="space-y-2.5">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              const FaqIcon =
                faq.iconKey === "cpu"
                  ? Cpu
                  : faq.iconKey === "calendar"
                    ? CalendarCheck
                    : faq.iconKey === "receipt"
                      ? Receipt
                      : Lock;
              return (
                <div
                  key={faq.id}
                  className={`overflow-hidden rounded-2xl border transition-all duration-200 ${
                    isOpen
                      ? "border-[var(--brand-primary)]/45 bg-[var(--bg-surface)] shadow-[var(--shadow-sm)] ring-1 ring-[var(--brand-primary)]/10"
                      : "border-[var(--border-subtle)]/85 bg-[var(--bg-surface-subtle)]/75 hover:border-[var(--brand-primary)]/30 hover:bg-[var(--bg-surface)]"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenFaqIndex((prev) => (prev === idx ? -1 : idx))
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-3 p-3.5 text-start sm:p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          isOpen
                            ? "bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs"
                            : "bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                        }`}
                      >
                        <FaqIcon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-[var(--brand-primary)]">
                          <span>{String(idx + 1).padStart(2, "0")}</span>
                          <span>·</span>
                          <span>{isAr ? faq.tagAr : faq.tagEn}</span>
                        </span>
                        <p className="mt-0.5 text-sm font-extrabold leading-snug text-[var(--text-primary)]">
                          {isAr ? faq.qAr : faq.qEn}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                        isOpen
                          ? "rotate-180 border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                      }`}
                    >
                      <ChevronDown className="size-4" />
                    </span>
                  </button>

                  {isOpen ? (
                    <div className="mx-3.5 mb-3.5 rounded-xl border border-[var(--border-subtle)]/70 bg-[var(--bg-surface-subtle)]/70 p-3 sm:mx-4 sm:mb-4 sm:p-3.5">
                      <p className="border-s-2 border-[var(--brand-primary)]/50 ps-3 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-[13px]">
                        {isAr ? faq.aAr : faq.aEn}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Dedicated Support & AI Assistant Handoff Footer */}
          <div className="rounded-2xl border border-[var(--brand-primary)]/20 bg-gradient-to-br from-[#f4f8ff] via-[var(--bg-surface)] to-[#eef5ff] p-4 shadow-2xs dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-800/70">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-xs">
                <Headset className="size-4.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[var(--text-primary)]">
                  {isAr ? "لم تجد إجابتك هنا؟" : "Still need help?"}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {isAr
                    ? "تواصل مباشرة مع فريق دعم VEYRO أو اسأل المساعد الذكي فوراً."
                    : "Chat directly with VEYRO Support or ask our AI assistant."}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                onClick={() => {
                  if (supportThread) setActiveThreadId(supportThread.id);
                  setViewTab("messages");
                }}
                className="h-10 w-full rounded-xl font-bold shadow-[var(--shadow-sm)] sm:flex-1"
              >
                <ShieldCheck className="size-4" />
                <span>
                  {isAr ? "التحدث مع دعم VEYRO" : "Contact VEYRO support"}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (aiThread) setActiveThreadId(aiThread.id);
                  setViewTab("messages");
                }}
                className="h-10 w-full rounded-xl bg-[var(--bg-surface)] font-bold sm:flex-1"
              >
                <Bot className="size-4 text-[var(--brand-primary)]" />
                <span>
                  {isAr ? "اسأل المساعد الذكي" : "Ask AI Assistant"}
                </span>
              </Button>
            </div>
          </div>
        </div>
      ) : activeThread ? (
        <>
          {/* Clean Scrollable Message Stream */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3.5 sm:p-5">
            {activeThread.messages.map((msg) => {
              const isUser = msg.senderType === "user";
              const displayMsg = localizeDemoMessageText(
                msg.id,
                msg.text,
                isAr,
              );
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser ? (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                      {activeThread.peerType === "support" ? (
                        <ShieldCheck className="size-3.5" />
                      ) : (
                        <Bot className="size-3.5" />
                      )}
                    </span>
                  ) : null}
                  <div
                    className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-2xs ${
                      isUser
                        ? "rounded-ee-sm bg-[#075bb4] text-white"
                        : "rounded-ss-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    }`}
                  >
                    <p dir="auto" className="whitespace-pre-line">
                      {displayMsg}
                    </p>
                  </div>
                </div>
              );
            })}

            {activeThread.peerType === "ai" &&
            activeThread.messages.length <= 2 ? (
              <SuggestedPromptGrid isAr={isAr} onSelect={setDraft} />
            ) : null}
          </div>

          {/* Pinned Bottom Composer Bar (Always visible above mobile bottom nav) */}
          <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:p-3">
            <form
              onSubmit={(e) => void handleDemoSendMessage(e)}
              className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1.5 focus-within:border-[var(--brand-primary)] focus-within:ring-2 focus-within:ring-[var(--brand-primary)]/15"
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  isAr ? "اكتب سؤالك هنا..." : "Type a message..."
                }
                className="h-9 flex-1 border-0 bg-transparent px-2.5 shadow-none focus-visible:ring-0"
              />
              <Button
                type="submit"
                disabled={sending || !draft.trim()}
                size="icon"
                aria-label={isAr ? "إرسال" : "Send"}
                className="size-11 shrink-0 rounded-xl shadow-xs"
              >
                <Send className="size-4" />
              </Button>
            </form>
          </div>
        </>
      ) : null}
    </div>
  );
}
