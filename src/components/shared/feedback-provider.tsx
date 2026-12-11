"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type FeedbackTone = "success" | "error" | "info";

export interface FeedbackMessage {
  id: string;
  tone: FeedbackTone;
  title: string;
  description?: string;
}

interface FeedbackContextValue {
  notify: (input: Omit<FeedbackMessage, "id">) => void;
  dismiss: (id: string) => void;
}

const FeedbackContext = React.createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = React.useState<FeedbackMessage[]>([]);

  const dismiss = React.useCallback((id: string) => {
    setMessages((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = React.useCallback(
    (input: Omit<FeedbackMessage, "id">) => {
      const id = `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      setMessages((prev) => [...prev.slice(-2), { ...input, id }]);
      window.setTimeout(() => {
        setMessages((prev) => prev.filter((item) => item.id !== id));
      }, 5000);
    },
    [],
  );

  return (
    <FeedbackContext.Provider value={{ notify, dismiss }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-20 end-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {messages.map((item) => {
          const Icon =
            item.tone === "success"
              ? CheckCircle2
              : item.tone === "error"
                ? AlertCircle
                : Info;
          return (
            <div
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border bg-[var(--bg-elevated)] p-3.5 shadow-[var(--shadow-md)]",
                item.tone === "success" && "border-[var(--status-healthy-border)]",
                item.tone === "error" && "border-[var(--status-critical-border)]",
                item.tone === "info" && "border-[var(--status-info-border)]",
              )}
            >
              <div className="flex items-start gap-2.5">
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    item.tone === "success" && "text-[var(--status-healthy-dot)]",
                    item.tone === "error" && "text-[var(--status-critical-dot)]",
                    item.tone === "info" && "text-[var(--status-info-dot)]",
                  )}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </p>
                  {item.description ? (
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      {item.description}
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const ctx = React.useContext(FeedbackContext);
  if (!ctx) {
    throw new Error("useFeedback must be used within FeedbackProvider.");
  }
  return ctx;
}
