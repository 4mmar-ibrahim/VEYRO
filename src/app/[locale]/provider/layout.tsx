import { notFound } from "next/navigation";
import { AppShell, type ShellNavItem } from "@/components/shared/app-shell";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function ProviderLayout({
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
      id: "dashboard",
      label: dict.provider.nav.dashboard,
      href: `/${locale}/provider`,
      icon: "dashboard",
      status: "available",
    },
    {
      id: "services",
      label: dict.provider.nav.services,
      href: `/${locale}/provider/services`,
      icon: "wrench",
      status: "available",
    },
    {
      id: "onboarding",
      label: dict.provider.nav.onboarding,
      href: `/${locale}/provider/onboarding`,
      icon: "clipboard",
      status: "available",
    },
    {
      id: "profile",
      label: dict.provider.nav.profile,
      href: `/${locale}/provider/profile`,
      icon: "building",
      status: "available",
    },
  ];

  return (
    <AppShell
      locale={locale}
      role="provider"
      roleLabel={dict.roles.provider.label}
      roleLabels={{
        driver: dict.roles.driver.label,
        provider: dict.roles.provider.label,
        admin: dict.roles.admin.label,
        owner: dict.roles.owner.label,
      }}
      shellTitle={dict.provider.shellName}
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
