import { notFound } from "next/navigation";
import { AdminBookingsView } from "@/components/features/admin/admin-bookings-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { isValidLocale } from "@/i18n/config";

export default async function AdminBookingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  return <AuthGuard family="admin" locale={locale}><AdminBookingsView locale={locale} /></AuthGuard>;
}
