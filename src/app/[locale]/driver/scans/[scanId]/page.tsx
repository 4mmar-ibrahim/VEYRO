import * as React from "react";
import { notFound } from "next/navigation";
import { DriverScanResultView } from "@/components/features/diagnostics/driver-scan-result-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function DriverScanResultPage({
  params,
}: {
  params: Promise<{ locale: string; scanId: string }>;
}) {
  const { locale, scanId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return (
    <React.Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverScanResultView locale={locale} dict={dict} scanId={scanId} />
      </AuthGuard>
    </React.Suspense>
  );
}
