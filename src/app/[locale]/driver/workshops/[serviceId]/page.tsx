import * as React from "react";
import { notFound } from "next/navigation";
import { DriverServiceDetailView } from "@/components/features/driver-service-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function DriverWorkshopServiceDetailPage({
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
    <React.Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverServiceDetailView
          locale={locale}
          dict={dict}
          serviceId={serviceId}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
