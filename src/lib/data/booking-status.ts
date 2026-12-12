import type { ConsumerBookingStatus, Locale } from "@/types/veyro";

const labels = {
  pending: { en: "Pending", ar: "في انتظار القبول" },
  confirmed: { en: "Accepted", ar: "مقبول" },
  rejected: { en: "Rejected", ar: "مرفوض" },
  on_the_way: { en: "On the way", ar: "في الطريق" },
  in_progress: { en: "In progress", ar: "قيد التنفيذ" },
  completed: { en: "Completed", ar: "مكتمل" },
  cancelled: { en: "Cancelled", ar: "ملغي" },
} satisfies Record<ConsumerBookingStatus, Record<Locale, string>>;

export function bookingStatusLabel(status: ConsumerBookingStatus, locale: Locale) {
  return labels[status][locale];
}
