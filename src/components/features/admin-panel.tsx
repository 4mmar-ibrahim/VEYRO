"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Crown,
  Layers,
  Settings,
  Users,
  Wrench,
} from "lucide-react";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
import {
  formatAdminTimestamp,
  resolveAuditTargetHref,
} from "@/components/features/admin/admin-list-utils";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { hasPermission } from "@/lib/auth/permissions";
import { DataLayerError } from "@/lib/data/rules";
import { adminService, type AdminWorkspaceData } from "@/lib/data/services";
import type { Locale } from "@/types/veyro";

interface AdminPanelProps {
  locale: Locale;
  dict: AppDictionary;
}

export function AdminPanel({ locale, dict }: AdminPanelProps) {
  const [data, setData] = React.useState<AdminWorkspaceData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await adminService.getOperationsWorkspace();
      setData(result);
    } catch (err) {
      setLoadError(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc,
      );
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError || !data) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const isOwner = hasPermission(data.actor.role, "owner:manage_roles");
  const { overviewCounts } = data;

  const kpiCards = [
    {
      id: "pending-apps",
      label: dict.admin.overview.pendingAppsCard,
      value: String(overviewCounts.pendingApplications),
      badge:
        overviewCounts.pendingApplications > 0
          ? dict.admin.applications.filterPendingOnly
          : dict.common.available,
      actionLabel: dict.admin.overview.pendingAppsAction,
      href: `/${locale}/admin/applications?status=pending`,
      icon: Clock,
      tone:
        overviewCounts.pendingApplications > 0
          ? ("warning" as const)
          : ("healthy" as const),
    },
    {
      id: "pending-mods",
      label: dict.admin.overview.pendingModsCard,
      value: String(overviewCounts.pendingServiceSubmissions),
      badge:
        overviewCounts.pendingServiceSubmissions > 0
          ? dict.provider.statusLabels.pending_review
          : dict.common.available,
      actionLabel: dict.admin.overview.pendingModsAction,
      href: `/${locale}/admin/moderation?tab=pending`,
      icon: ClipboardCheck,
      tone:
        overviewCounts.pendingServiceSubmissions > 0
          ? ("warning" as const)
          : ("healthy" as const),
    },
    {
      id: "published-services",
      label: dict.admin.overview.publishedServicesCard,
      value: String(overviewCounts.publishedServices),
      badge: dict.provider.statusLabels.published,
      actionLabel: dict.admin.overview.publishedServicesAction,
      href: `/${locale}/admin/moderation?tab=published`,
      icon: CheckCircle2,
      tone: "healthy" as const,
    },
    {
      id: "accounts",
      label: dict.admin.overview.accountsCard,
      value: `${overviewCounts.activeUsers} / ${overviewCounts.suspendedUsers}`,
      badge: `${overviewCounts.activeUsers} ${dict.admin.users.statusActive}`,
      actionLabel: dict.admin.overview.accountsAction,
      href: `/${locale}/admin/users`,
      icon: Users,
      tone:
        overviewCounts.suspendedUsers > 0
          ? ("info" as const)
          : ("healthy" as const),
    },
  ];

  const summaryStrip = [
    {
      id: "providers",
      title: dict.admin.nav.providers,
      summary: dict.admin.overview.providersSummary
        .replace("{active}", String(overviewCounts.activeProviders))
        .replace("{suspended}", String(overviewCounts.suspendedProviders)),
      href: `/${locale}/admin/providers`,
      icon: Wrench,
    },
    {
      id: "categories",
      title: dict.admin.nav.categories,
      summary: dict.admin.overview.categoriesSummary
        .replace("{active}", String(overviewCounts.activeCategories))
        .replace("{inactive}", String(overviewCounts.inactiveCategories)),
      href: `/${locale}/admin/categories`,
      icon: Layers,
    },
    {
      id: "knowledge",
      title: dict.admin.nav.dtcCatalog,
      summary: dict.admin.overview.knowledgeSummary
        .replace("{active}", String(overviewCounts.activeKnowledgeEntries))
        .replace(
          "{pending}",
          String(overviewCounts.needsUpdateKnowledgeEntries),
        ),
      href: `/${locale}/admin/knowledge`,
      icon: Activity,
    },
  ];

  const recentAuditEvents = data.auditEvents.slice(0, 8);

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <AdminShellHeader
        locale={locale}
        title={dict.admin.overview.title}
        subtitle={dict.admin.overview.subtitle}
        breadcrumbs={[
          { label: dict.admin.shellName },
          { label: dict.admin.nav.operations },
        ]}
        actions={
          <>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 rounded-xl bg-[var(--bg-surface)] px-3 text-xs font-bold"
            >
              <Link href={`/${locale}/admin/settings`}>
                <Settings className="size-3.5" />
                <span>{dict.admin.nav.settings}</span>
              </Link>
            </Button>
            <Button
              asChild
              variant={isOwner ? "primary" : "outline"}
              size="sm"
              className="h-9 rounded-xl px-3 text-xs font-bold"
            >
              <Link href={`/${locale}/admin/governance`}>
                <Crown className="size-3.5" />
                <span>{dict.admin.nav.governance}</span>
              </Link>
            </Button>
          </>
        }
      />

      {/* Primary KPI Strip (2x2 Compact on Mobile, 4-col on Desktop) */}
      <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3.5 xl:grid-cols-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card
              key={kpi.id}
              className="flex min-w-0 flex-col justify-between rounded-2xl transition-colors hover:border-[var(--brand-primary)]/40"
            >
              <CardContent className="flex h-full min-w-0 flex-col justify-between gap-2.5 p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)] sm:size-9">
                    <Icon className="size-4" />
                  </div>
                  <StatusChip tone={kpi.tone}>{kpi.badge}</StatusChip>
                </div>

                <div className="min-w-0">
                  <p className="text-xl font-extrabold tabular-nums tracking-tight text-[var(--text-primary)] sm:text-2xl">
                    {kpi.value}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs font-bold leading-snug text-[var(--text-secondary)]">
                    {kpi.label}
                  </p>
                </div>

                <Link
                  href={kpi.href}
                  className="flex items-center justify-between gap-1 border-t border-[var(--border-subtle)]/80 pt-2 text-[11px] font-bold text-[var(--brand-primary)] transition-colors hover:underline"
                >
                  <span className="truncate">{kpi.actionLabel}</span>
                  <ArrowUpRight className="size-3.5 shrink-0" />
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Operational Summary Strip (Compact Multi-Column Grid) */}
      <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
        {summaryStrip.map((item, idx) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={`group flex min-w-0 flex-col justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--bg-surface-subtle)] sm:p-4 ${
                idx === 2 ? "col-span-2 sm:col-span-1" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-colors group-hover:bg-[var(--brand-soft)] group-hover:text-[var(--brand-primary)]">
                  <Icon className="size-4" />
                </div>
                <ArrowUpRight className="size-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:text-[var(--brand-primary)]" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                  {item.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)] sm:text-xs">
                  {item.summary}
                </p>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Recent Administrative Actions */}
      <Card className="rounded-3xl">
        <CardHeader className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Building2 className="size-4 text-[var(--brand-primary)]" />
              <span>{dict.admin.overview.recentActivityTitle}</span>
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              {dict.admin.overview.recentActivitySubtitle}
            </CardDescription>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 rounded-xl px-3 text-xs font-bold"
          >
            <Link href={`/${locale}/admin/audit`}>
              <span>{dict.admin.overview.viewFullAudit}</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
          {recentAuditEvents.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
              {dict.admin.overview.emptyActivity}
            </p>
          ) : (
            <div className="grid gap-2.5 lg:grid-cols-2">
              {recentAuditEvents.map((evt) => {
                const targetHref = resolveAuditTargetHref(locale, evt);
                return (
                  <div
                    key={evt.id}
                    className="flex flex-col justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono font-bold text-[var(--brand-primary)]">
                          {evt.action}
                        </span>
                        <StatusChip tone="neutral" withDot={false}>
                          {dict.roles[evt.actorRole].label}
                        </StatusChip>
                        <span className="text-[var(--text-muted)]">
                          {formatAdminTimestamp(evt.createdAt, locale)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[var(--text-primary)] sm:text-sm">
                        {evt.summary[locale]}
                      </p>
                    </div>
                    {targetHref ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-8 shrink-0 self-start rounded-xl px-2.5 text-xs font-bold sm:self-center"
                      >
                        <Link href={targetHref}>
                          <span>{dict.admin.audit.openTargetBtn}</span>
                          <ArrowUpRight className="size-3.5" />
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
