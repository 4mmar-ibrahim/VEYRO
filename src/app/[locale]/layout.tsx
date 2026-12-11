import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleSync } from "@/components/shared/locale-sync";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isValidLocale(locale)) {
    return { title: "VEYRO" };
  }
  const dict = getDictionary(locale);
  return {
    title: `${dict.brand.name} — ${dict.brand.tagline}`,
    description: dict.devEntry.subtitle,
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!isValidLocale(locale)) {
    notFound();
  }

  return (
    <>
      <LocaleSync locale={locale} />
      {children}
    </>
  );
}
