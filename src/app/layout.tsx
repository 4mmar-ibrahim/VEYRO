import type { Metadata } from "next";
import "@fontsource/plus-jakarta-sans/latin-400.css";
import "@fontsource/plus-jakarta-sans/latin-500.css";
import "@fontsource/plus-jakarta-sans/latin-600.css";
import "@fontsource/plus-jakarta-sans/latin-700.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "@fontsource/ibm-plex-sans-arabic/latin-400.css";
import "@fontsource/ibm-plex-sans-arabic/latin-500.css";
import "@fontsource/ibm-plex-sans-arabic/latin-600.css";
import "@fontsource/ibm-plex-sans-arabic/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import { headers } from "next/headers";
import { AuthProvider } from "@/components/shared/auth-provider";
import { FeedbackProvider } from "@/components/shared/feedback-provider";
import { PwaRegister } from "@/components/shared/pwa-register";
import { PwaInstallProvider } from "@/components/shared/pwa-install";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { DEFAULT_LOCALE, getDirection, isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import "@/app/globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const headerList = await headers();
  const rawLocale = headerList.get("x-veyro-locale") ?? DEFAULT_LOCALE;
  const locale = isValidLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const dict = getDictionary(locale);

  return {
    title: `${dict.brand.name} — ${dict.brand.tagline}`,
    description: dict.devEntry.subtitle,
    icons: {
      icon: [
        { url: "/icons/icon.svg", type: "image/svg+xml" },
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: "/icons/icon-192.png",
      shortcut: "/favicon.ico",
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerList = await headers();
  const rawLocale = headerList.get("x-veyro-locale") ?? DEFAULT_LOCALE;
  const locale = isValidLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const direction = getDirection(locale);
  const dict = getDictionary(locale);

  return (
    <html lang={locale} dir={direction}>
      <body>
        <ThemeProvider>
          <FeedbackProvider>
            <AuthProvider>
              <PwaRegister
                locale={locale}
                labels={dict.driver.pwa}
                className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6"
              />
              <PwaInstallProvider>{children}</PwaInstallProvider>
            </AuthProvider>
          </FeedbackProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
