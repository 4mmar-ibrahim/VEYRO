import * as React from "react";
import { notFound } from "next/navigation";
import { AdminModerationDetailView } from "@/components/features/admin/admin-moderation-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AdminModerationDetailPage({
  params,
}: {
  params: Promise<{ locale: string; serviceId: string }>;
}) {
  const { locale, serviceId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return (
    <React.Suspense fallback={<LoadingState rows={6} />}>
      <AuthGuard locale={locale} family="admin">
        <AdminModerationDetailView
          locale={locale}
          dict={dict}
          serviceId={decodeURIComponent(serviceId)}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
