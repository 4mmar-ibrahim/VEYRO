import * as React from "react";
import { notFound } from "next/navigation";
import { AuthEntryView } from "@/components/features/auth-entry-view";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AuthPage({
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
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-4xl p-6">
          <LoadingState rows={4} />
        </div>
      }
    >
      <AuthEntryView locale={locale} dict={dict} />
    </React.Suspense>
  );
}
