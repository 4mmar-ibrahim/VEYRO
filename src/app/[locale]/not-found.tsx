"use client";

import { useParams } from "next/navigation";
import { NotFoundState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default function LocaleNotFound() {
  const params = useParams<{ locale?: string }>();
  const locale =
    params?.locale && isValidLocale(params.locale) ? params.locale : "en";
  const dict = getDictionary(locale);

  return (
    <NotFoundState
      code={dict.states.notFoundCode}
      title={dict.states.notFoundTitle}
      description={dict.states.notFoundDesc}
      backHref={`/${locale}`}
      backLabel={dict.common.backToDevEntry}
    />
  );
}
