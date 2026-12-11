import * as React from "react";
import { notFound } from "next/navigation";
import { ProviderServiceReviewView } from "@/components/features/provider-service-review-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function ProviderServiceReviewPage({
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
    <React.Suspense fallback={<LoadingState rows={6} />}>
      <AuthGuard locale={locale} family="provider">
        <ProviderServiceReviewView
          locale={locale}
          dict={dict}
          serviceId={serviceId}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
