import * as React from "react";
import { notFound } from "next/navigation";
import { DriverVehicleDetailView } from "@/components/features/driver-vehicle-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ locale: string; vehicleId: string }>;
}) {
  const { locale, vehicleId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return (
    <React.Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverVehicleDetailView
          locale={locale}
          dict={dict}
          vehicleId={vehicleId}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
