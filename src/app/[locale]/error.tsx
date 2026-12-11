"use client";

import { useParams } from "next/navigation";
import { ErrorState } from "@/components/shared/states";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams<{ locale?: string }>();
  const locale = params?.locale && isValidLocale(params.locale) ? params.locale : "en";
  const dict = getDictionary(locale);
  const failedAsset = error.name === "ChunkLoadError" ||
    /Loading (?:CSS )?chunk|Failed to fetch dynamically imported module/i.test(error.message);

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <ErrorState
        title={dict.states.errorTitle}
        description={dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={failedAsset ? () => window.location.reload() : reset}
      />
    </div>
  );
}
