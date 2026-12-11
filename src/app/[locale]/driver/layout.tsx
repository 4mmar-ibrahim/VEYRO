import { notFound } from "next/navigation";
import { AppShell, type ShellNavItem } from "@/components/shared/app-shell";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function DriverLayout({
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

  const dict = getDictionary(locale);

  const navItems: ShellNavItem[] = [
    {
      id: "overview",
      label: dict.driver.nav.overview,
      href: `/${locale}/driver`,
      icon: "dashboard",
      status: "available",
    },
    {
      id: "vehicles",
      label: dict.driver.nav.vehicles,
      href: `/${locale}/driver/vehicles`,
      icon: "car",
      status: "available",
    },
    {
      id: "scans",
      label: dict.driver.nav.scans,
      href: `/${locale}/driver/scans`,
      icon: "activity",
      status: "available",
    },
    {
      id: "reports",
      label: dict.driver.nav.reports,
      href: `/${locale}/driver/reports`,
      icon: "spreadsheet",
      status: "available",
    },
    {
      id: "maintenance",
      label: dict.driver.nav.maintenance,
      href: `/${locale}/driver/maintenance`,
      icon: "clipboard",
      status: "available",
    },
    {
      id: "workshops",
      label: dict.driver.nav.workshops,
      href: `/${locale}/driver/workshops`,
      icon: "wrench",
      status: "available",
    },
    {
      id: "assistant",
      label: dict.driver.nav.assistant,
      href: `/${locale}/driver/assistant`,
      icon: "bot",
      status: "available",
    },
    {
      id: "account",
      label: dict.driver.nav.account,
      href: `/${locale}/driver/account`,
      icon: "settings",
      status: "available",
    },
  ];

  return (
    <AppShell
      locale={locale}
      role="driver"
      roleLabel={dict.roles.driver.label}
      roleLabels={{
        driver: dict.roles.driver.label,
        provider: dict.roles.provider.label,
        admin: dict.roles.admin.label,
        owner: dict.roles.owner.label,
      }}
      shellTitle={dict.driver.shellName}
      brandName={dict.brand.name}
      stageBadge={dict.brand.stageBadge}
      comingSoonLabel={dict.common.comingSoon}
      devEntryLabel={dict.common.devEntry}
      authEntryLabel={dict.common.authEntry}
      signOutLabel={dict.common.signOut}
      signOutSuccessTitle={dict.auth.signOutSuccessTitle}
      languageLabel={dict.common.languageLabel}
      openMenuLabel={dict.common.openMenu}
      closeMenuLabel={dict.common.closeMenu}
      navItems={navItems}
    >
      {children}
    </AppShell>
  );
}
