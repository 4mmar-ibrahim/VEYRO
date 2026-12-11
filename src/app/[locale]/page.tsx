import { notFound } from "next/navigation";
import { DevEntryView } from "@/components/features/dev-entry-view";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function DevEntryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const dict = getDictionary(locale);
  return <DevEntryView locale={locale} dict={dict} />;
}
