import * as React from "react";
import { notFound } from "next/navigation";
import { AdminProviderDetailView } from "@/components/features/admin/admin-provider-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AdminProviderDetailPage({
  params,
}: {
  params: Promise<{ locale: string; providerId: string }>;
}) {
  const { locale, providerId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <React.Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="admin">
        <AdminProviderDetailView
          locale={locale}
          dict={dict}
          providerId={decodeURIComponent(providerId)}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
