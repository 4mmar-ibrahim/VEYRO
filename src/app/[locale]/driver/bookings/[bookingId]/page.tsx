import * as React from "react";
import { notFound } from "next/navigation";
import { DriverBookingDetailView } from "@/components/features/driver-booking-detail-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";

export default async function DriverBookingDetailPage({
  params,
}: {
  params: Promise<{ locale: string; bookingId: string }>;
}) {
  const { locale, bookingId } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  return (
    <React.Suspense fallback={<LoadingState rows={4} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverBookingDetailView locale={locale} bookingId={bookingId} />
      </AuthGuard>
    </React.Suspense>
  );
}
