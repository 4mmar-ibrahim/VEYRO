import * as React from "react";
import { notFound } from "next/navigation";
import { DriverBookingsView } from "@/components/features/driver-bookings-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";

export default async function DriverBookingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  return (
    <React.Suspense fallback={<LoadingState rows={4} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverBookingsView locale={locale} />
      </AuthGuard>
    </React.Suspense>
  );
}
