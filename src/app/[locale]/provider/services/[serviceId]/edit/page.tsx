import * as React from "react";
import { notFound } from "next/navigation";
import { ProviderServiceEditor } from "@/components/features/provider-service-editor";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function ProviderServiceEditPage({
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
        <ProviderServiceEditor
          locale={locale}
          dict={dict}
          mode="edit"
          serviceId={serviceId}
        />
      </AuthGuard>
    </React.Suspense>
  );
}
