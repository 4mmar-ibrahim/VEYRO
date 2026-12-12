import { Suspense } from "react";
import { notFound } from "next/navigation";
import { NearbyServiceFinder } from "@/components/features/nearby-service-finder";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";

export default async function NearbyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  return (
    <Suspense fallback={<LoadingState rows={4} />}>
      <AuthGuard locale={locale} family="driver"><NearbyServiceFinder locale={locale} /></AuthGuard>
    </Suspense>
  );
}
