import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DriverExpensesView } from "@/components/features/driver-expenses-view";
import { AuthGuard } from "@/components/shared/auth-guard";
import { LoadingState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";

export default async function DriverExpensesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();
  return (
    <Suspense fallback={<LoadingState rows={5} />}>
      <AuthGuard locale={locale} family="driver">
        <DriverExpensesView locale={locale} />
      </AuthGuard>
    </Suspense>
  );
}
