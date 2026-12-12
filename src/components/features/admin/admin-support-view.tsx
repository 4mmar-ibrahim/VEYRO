"use client";

import * as React from "react";
import { Headset, Search } from "lucide-react";
import { SupportConversation, type SupportMessage } from "@/components/features/support-conversation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { veyroHttpRequest } from "@/lib/data/http-client";
import type { Locale } from "@/types/veyro";

interface Thread {
  customerId: string;
  updatedAt: string;
  customer: { displayNameEn: string; displayNameAr: string; handle: string };
  messages: SupportMessage[];
}

export function AdminSupportView({ locale }: { locale: Locale }) {
  const ar = locale === "ar";
  const [draft, setDraft] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [inbox, setInbox] = React.useState<{ threads: Thread[]; hasMore: boolean } | null>(null);
  const [selected, setSelected] = React.useState<Thread | null>(null);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const query = new URLSearchParams({ page: String(page), search });
        const result = await veyroHttpRequest<{ threads: Thread[]; hasMore: boolean }>("/admin/support/threads?" + query, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setInbox(result);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [page, search]);

  const customerName = (thread: Thread) => ar ? thread.customer.displayNameAr : thread.customer.displayNameEn;

  return <div className="space-y-4">
    <h1 className="flex items-center gap-2 text-xl font-extrabold"><Headset className="size-5" aria-hidden />{ar ? "محادثات الدعم البشري" : "Human support inbox"}</h1>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
      <section aria-label={ar ? "قائمة المحادثات" : "Conversations"} className={`min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 ${selected ? "hidden lg:block" : ""}`}>
        <form className="flex items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (search === draft.trim() && page === 1) return;
          setInbox(null);
          setPage(1);
          setSearch(draft.trim());
        }}>
          <Input className="min-w-0" value={draft} maxLength={100} onChange={(event) => setDraft(event.target.value)}
            aria-label={ar ? "ابحث عن عميل" : "Find a customer"} placeholder={ar ? "الاسم أو اسم المستخدم" : "Name or username"} />
          <Button type="submit" size="icon" variant="outline" className="shrink-0" aria-label={ar ? "بحث" : "Search"}><Search className="size-4" /></Button>
        </form>
        {error && <p role="alert" className="text-sm">{ar ? "تعذر تحميل القائمة. هنحاول تاني." : "Could not load conversations. Retrying…"}</p>}
        {!inbox && !error && <p role="status" className="text-sm">{ar ? "جاري التحميل…" : "Loading…"}</p>}
        {inbox?.threads.length === 0 && <p className="text-sm text-[var(--text-secondary)]">{ar ? "مفيش محادثات مطابقة." : "No matching conversations."}</p>}
        <ul className="max-h-[36rem] space-y-1 overflow-y-auto">
          {inbox?.threads.map((thread) => <li key={thread.customerId}>
            <button type="button" aria-pressed={selected?.customerId === thread.customerId} onClick={() => setSelected(thread)}
              className="w-full rounded-xl border border-transparent px-3 py-2.5 text-start hover:bg-[var(--bg-surface-subtle)] aria-pressed:border-[var(--brand-primary)] aria-pressed:bg-[var(--brand-soft)]">
              <span className="block truncate text-sm font-bold">{customerName(thread)} <span className="text-xs font-normal text-[var(--text-secondary)]">@{thread.customer.handle}</span></span>
              <span className="block truncate text-xs text-[var(--text-secondary)]" dir="auto">{thread.messages[0]?.text}</span>
            </button>
          </li>)}
        </ul>
        {(page > 1 || inbox?.hasMore) && <div className="flex justify-between gap-2">
          <Button size="sm" variant="outline" disabled={page === 1} onClick={() => { setInbox(null); setPage(page - 1); }}>{ar ? "السابق" : "Previous"}</Button>
          <Button size="sm" variant="outline" disabled={!inbox?.hasMore} onClick={() => { setInbox(null); setPage(page + 1); }}>{ar ? "التالي" : "Next"}</Button>
        </div>}
      </section>
      {selected ? <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" className="lg:hidden" onClick={() => setSelected(null)}>{ar ? "رجوع للمحادثات" : "Back to conversations"}</Button>
          <h2 className="min-w-0 break-words font-bold">{customerName(selected)} <bdi className="text-sm font-normal text-[var(--text-secondary)]">@{selected.customer.handle}</bdi></h2>
        </div>
        <SupportConversation key={selected.customerId} path={"/admin/support/threads/" + encodeURIComponent(selected.customerId) + "/messages"} locale={locale} staff />
      </div> : <p className="hidden self-start rounded-2xl border border-[var(--border-subtle)] p-6 text-sm text-[var(--text-secondary)] lg:block">
        {ar ? "اختار محادثة عشان تشوف الرسائل وترد على العميل." : "Select a conversation to read messages and reply."}
      </p>}
    </div>
  </div>;
}
