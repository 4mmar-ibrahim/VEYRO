import { notFound } from "next/navigation";
import { AdminSupportView } from "@/components/features/admin/admin-support-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { isValidLocale } from "@/i18n/config";

export default async function AdminSupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  return <AuthGuard family="admin" locale={locale}><AdminSupportView locale={locale} /></AuthGuard>;
}
