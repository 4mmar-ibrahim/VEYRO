import * as React from "react";
import { notFound } from "next/navigation";
import { DriverDashboard } from "@/components/features/driver-dashboard";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function DriverPage({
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
    <React.Suspense fallback={<LoadingState rows={4} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverDashboard locale={locale} dict={dict} />
      </AuthGuard>
    </React.Suspense>
  );
}
