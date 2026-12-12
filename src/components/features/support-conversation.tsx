"use client";

import * as React from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { veyroHttpRequest } from "@/lib/data/http-client";
import type { Locale } from "@/types/veyro";

export interface SupportMessage {
  id: number;
  text: string;
  fromSupport: boolean;
  createdAt: string;
}

interface MessagePage {
  messages: SupportMessage[];
  hasOlder: boolean;
}

export function SupportConversation({ path, locale, staff = false }: { path: string; locale: Locale; staff?: boolean }) {
  const ar = locale === "ar";
  const [messages, setMessages] = React.useState<SupportMessage[]>([]);
  const [hasOlder, setHasOlder] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [readingOlder, setReadingOlder] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<"read" | "send" | null>(null);
  const history = React.useRef<HTMLDivElement>(null);
  const loading = React.useRef(false);
  const sendLock = React.useRef(false);
  const olderLoaded = React.useRef(false);
  const scrollToLatest = React.useRef(true);
  const previousScrollHeight = React.useRef<number | null>(null);
  const lifecycle = React.useRef<AbortController | null>(null);

  const merge = React.useCallback((batch: SupportMessage[]) => {
    setMessages((previous) => {
      const merged = new Map(previous.map((message) => [message.id, message]));
      for (const message of batch) merged.set(message.id, message);
      return [...merged.values()].sort((a, b) => a.id - b.id);
    });
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    async function refresh() {
      if (loading.current || document.visibilityState === "hidden") return;
      loading.current = true;
      try {
        const result = await veyroHttpRequest<MessagePage>(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        merge(result.messages);
        if (!olderLoaded.current) setHasOlder(result.hasOlder);
        setLoaded(true);
        setError((current) => current === "read" ? null : current);
      } catch {
        if (!controller.signal.aborted) setError((current) => current ?? "read");
      } finally {
        if (!controller.signal.aborted) loading.current = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      loading.current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [merge, path]);

  React.useLayoutEffect(() => {
    const node = history.current;
    if (!node) return;
    if (previousScrollHeight.current !== null) {
      node.scrollTop += node.scrollHeight - previousScrollHeight.current;
      previousScrollHeight.current = null;
    } else if (scrollToLatest.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages]);

  async function loadOlder() {
    if (readingOlder || !messages[0]) return;
    const signal = lifecycle.current?.signal;
    setReadingOlder(true);
    try {
      const result = await veyroHttpRequest<MessagePage>(path + "?before=" + messages[0].id, { signal });
      if (signal?.aborted) return;
      previousScrollHeight.current = history.current?.scrollHeight ?? null;
      olderLoaded.current = true;
      setHasOlder(result.hasOlder);
      merge(result.messages);
    } catch {
      if (!signal?.aborted) setError("read");
    } finally {
      if (!signal?.aborted) setReadingOlder(false);
    }
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sendLock.current) return;
    const signal = lifecycle.current?.signal;
    sendLock.current = true;
    setSending(true);
    setError(null);
    try {
      const message = await veyroHttpRequest<SupportMessage>(path, { method: "POST", body: JSON.stringify({ text }), signal });
      if (signal?.aborted) return;
      scrollToLatest.current = true;
      merge([message]);
      setDraft("");
    } catch {
      if (!signal?.aborted) setError("send");
    } finally {
      if (!signal?.aborted) {
        setSending(false);
        sendLock.current = false;
      }
    }
  }

  return (
    <section className="flex min-h-[20rem] min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]">
      <div ref={history} role="log" aria-label={ar ? "رسائل الدعم" : "Support messages"} tabIndex={0}
        onScroll={(event) => {
          const node = event.currentTarget;
          scrollToLatest.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60;
        }}
        className="h-[clamp(12rem,calc(100dvh-23rem),34rem)] flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[var(--bg-canvas)] p-3 sm:p-5">
        {hasOlder && <Button type="button" size="sm" variant="ghost" disabled={readingOlder} onClick={() => void loadOlder()}>
          {ar ? "عرض الرسائل الأقدم" : "Show older messages"}
        </Button>}
        {!loaded && !error && <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden />{ar ? "جاري التحميل…" : "Loading…"}</p>}
        {loaded && !messages.length && <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
          {ar ? "ابعت رسالتك لفريق الدعم. الرد هيظهر هنا." : "Send the support team a message. Their reply will appear here."}
        </p>}
        {messages.map((message) => {
          const mine = message.fromSupport === staff;
          return <article key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[90%] space-y-1 rounded-2xl px-3.5 py-2.5 text-sm sm:max-w-[76%] ${mine
              ? "bg-[var(--brand-primary)] text-white"
              : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"}`}>
              <p className="text-xs font-semibold">{message.fromSupport ? (ar ? "فريق الدعم" : "Support team") : (staff ? (ar ? "العميل" : "Customer") : (ar ? "أنت" : "You"))}</p>
              <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
              <time dateTime={message.createdAt} className="block text-xs opacity-80">
                {new Intl.DateTimeFormat(ar ? "ar-EG" : "en", { dateStyle: "short", timeStyle: "short" }).format(new Date(message.createdAt))}
              </time>
            </div>
          </article>;
        })}
      </div>
      <form onSubmit={(event) => void send(event)} className="space-y-2 border-t border-[var(--border-subtle)] p-3">
        {error && <p role="alert" className="text-sm text-[var(--status-critical-text)]">
          {error === "send" ? (ar ? "الرسالة ماتبعتتش. جرّب تاني." : "Your message did not send. Try again.") :
            (ar ? "تعذر تحميل الرسائل. هنحاول تاني." : "Could not load messages. Retrying…")}
        </p>}
        <div className="flex items-end gap-2">
          <textarea aria-label={ar ? "اكتب رسالة للدعم" : "Write a support message"} value={draft} maxLength={2000}
            disabled={sending} onChange={(event) => setDraft(event.target.value)} rows={2} placeholder={ar ? "اكتب رسالة…" : "Write a message…"}
            className="min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-base" />
          <Button type="submit" size="icon" className="size-11 shrink-0" disabled={!draft.trim() || sending} aria-label={ar ? "إرسال" : "Send"}>
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </form>
    </section>
  );
}
