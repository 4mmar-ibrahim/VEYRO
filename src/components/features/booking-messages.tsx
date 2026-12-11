"use client";

import * as React from "react";
import { useAuth } from "@/components/shared/auth-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { consumerBookingService, type BookingMessage } from "@/lib/data/consumer-services";
import type { Locale } from "@/types/veyro";

export function BookingMessages({ bookingId, locale, onClose }: {
  bookingId: string;
  locale: Locale;
  onClose: () => void;
}) {
  const isAr = locale === "ar";
  const { auth } = useAuth();
  const [messages, setMessages] = React.useState<BookingMessage[] | null>(null);
  const [message, setMessage] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const refresh = () => {
      void consumerBookingService.listMessages(bookingId)
        .then((items) => { if (active) setMessages(items); })
        .catch(() => { if (active) setError(true); });
    };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [bookingId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!message.trim() || sending) return;
    setSending(true);
    setError(false);
    try {
      const sent = await consumerBookingService.sendMessage(bookingId, message);
      setMessages((items) => items?.some((item) => item.id === sent.id) ? items : [...(items ?? []), sent]);
      setMessage("");
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent closeLabel={isAr ? "إغلاق" : "Close"}>
        <DialogTitle>{isAr ? "رسائل الحجز" : "Booking messages"}</DialogTitle>
        <DialogDescription>{isAr ? "المحادثة بين السائق والورشة لهذا الحجز." : "Conversation between the driver and workshop for this booking."}</DialogDescription>
        <ul className="max-h-64 space-y-2 overflow-y-auto" aria-live="polite">
          {messages?.map((item) => (
            <li key={item.id} className="break-words rounded-lg bg-[var(--bg-surface-muted)] p-2">
              <b>{item.senderUserId === auth?.user.id ? (isAr ? "أنت" : "You") : (isAr ? "الطرف الآخر" : "Other participant")}</b>
              <p className="whitespace-pre-wrap">{item.text}</p>
            </li>
          ))}
        </ul>
        {messages?.length === 0 && <p>{isAr ? "لا توجد رسائل بعد." : "No messages yet."}</p>}
        {error && <p role="alert">{isAr ? "تعذر الاتصال بالمحادثة." : "Could not connect to the conversation."}</p>}
        <form onSubmit={(event) => void submit(event)} className="space-y-2">
          <label htmlFor="booking-message">{isAr ? "الرسالة" : "Message"}</label>
          <textarea id="booking-message" className="w-full rounded-lg border p-2" required maxLength={2000} value={message} onChange={(event) => setMessage(event.target.value)} />
          <Button type="submit" disabled={!message.trim() || sending}>{isAr ? "إرسال" : "Send"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
