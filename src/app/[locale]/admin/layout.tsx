import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell, type ShellNavItem } from "@/components/shared/app-shell";
import { isValidLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

export default async function AdminLayout({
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

  const headerList = await headers();
  const pathname = headerList.get("x-veyro-pathname") ?? "";
  if (pathname.endsWith("/admin/login")) {
    return <>{children}</>;
  }

  const dict = getDictionary(locale);

  const navItems: ShellNavItem[] = [
    {
      id: "operations",
      label: dict.admin.nav.operations,
      href: `/${locale}/admin`,
      icon: "dashboard",
      status: "available",
    },
    {
      id: "applications",
      label: dict.admin.nav.applications,
      href: `/${locale}/admin/applications`,
      icon: "building",
      status: "available",
    },
    {
      id: "providers",
      label: dict.admin.nav.providers,
      href: `/${locale}/admin/providers`,
      icon: "wrench",
      status: "available",
    },
    {
      id: "moderation",
      label: dict.admin.nav.moderation,
      href: `/${locale}/admin/moderation`,
      icon: "clipboard",
      status: "available",
    },
    {
      id: "users",
      label: dict.admin.nav.users,
      href: `/${locale}/admin/users`,
      icon: "users",
      status: "available",
    },
    {
      id: "bookings",
      label: locale === "ar" ? "الحجوزات" : "Bookings",
      href: `/${locale}/admin/bookings`,
      icon: "calendar",
      status: "available",
    },
    {
      id: "support",
      label: locale === "ar" ? "الدعم البشري" : "Human support",
      href: `/${locale}/admin/support`,
      icon: "support",
      status: "available",
    },
    {
      id: "categories",
      label: dict.admin.nav.categories,
      href: `/${locale}/admin/categories`,
      icon: "calendar",
      status: "available",
    },
    {
      id: "dtcCatalog",
      label: dict.admin.nav.dtcCatalog,
      href: `/${locale}/admin/knowledge`,
      icon: "activity",
      status: "available",
    },
    {
      id: "settings",
      label: dict.admin.nav.settings,
      href: `/${locale}/admin/settings`,
      icon: "settings",
      status: "available",
    },
    {
      id: "audit",
      label: dict.admin.nav.audit,
      href: `/${locale}/admin/audit`,
      icon: "spreadsheet",
      status: "available",
    },
    {
      id: "governance",
      label: dict.admin.nav.governance,
      href: `/${locale}/admin/governance`,
      icon: "crown",
      status: "available",
    },
  ];

  return (
    <AppShell
      locale={locale}
      role="admin"
      roleLabel={dict.roles.admin.label}
      roleLabels={{
        driver: dict.roles.driver.label,
        provider: dict.roles.provider.label,
        admin: dict.roles.admin.label,
        owner: dict.roles.owner.label,
      }}
      shellTitle={dict.admin.shellName}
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
