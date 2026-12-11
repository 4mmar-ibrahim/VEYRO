import * as React from "react";
import { notFound } from "next/navigation";
import { AdminApplicationDetailView } from "@/components/features/admin/admin-application-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AdminApplicationDetailPage({
  params,
}: {
  params: Promise<{ locale: string; applicationId: string }>;
}) {
  const { locale, applicationId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);

  return (
    <React.Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="admin">
        <AdminApplicationDetailView
          locale={locale}
          dict={dict}
          applicationId={decodeURIComponent(applicationId)}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
