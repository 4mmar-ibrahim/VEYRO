import * as React from "react";
import { notFound } from "next/navigation";
import { AdminUserDetailView } from "@/components/features/admin/admin-user-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ locale: string; userId: string }>;
}) {
  const { locale, userId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return (
    <React.Suspense fallback={<LoadingState rows={6} />}>
      <AuthGuard locale={locale} family="admin">
        <AdminUserDetailView
          locale={locale}
          dict={dict}
          userId={decodeURIComponent(userId)}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
