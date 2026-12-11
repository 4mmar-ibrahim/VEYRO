import * as React from "react";
import { notFound } from "next/navigation";
import { VehicleForm } from "@/components/features/vehicle-form";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function EditVehiclePage({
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
        <VehicleForm
          locale={locale}
          dict={dict}
          mode="edit"
          vehicleId={vehicleId}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
