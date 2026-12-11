import * as React from "react";
import { notFound } from "next/navigation";
import { AdminSettingsView } from "@/components/features/admin/admin-settings-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AdminSettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <React.Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="admin">
        <AdminSettingsView locale={locale} dict={dict} />
      </AuthGuard>
    </React.Suspense>
  );
}
