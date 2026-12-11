"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  ClipboardCheck,
  Clock,
  FilterX,
  Search,
} from "lucide-react";
import {
  buildDetailHrefWithReturn,
  formatAdminTimestamp,
  paginateItems,
  toneForServiceStatus,
} from "@/components/features/admin/admin-list-utils";
import {
  AdminPaginationBar,
  AdminShellHeader,
} from "@/components/features/admin/admin-shell-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import {
  adminService,
  type AdminWorkspaceData,
  type ServiceModerationQueueItem,
} from "@/lib/data/services";
import type {
  DemoUser,
  Locale,
  LocalizedText,
  ProviderProfile,
  ServiceCategory,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
} from "@/types/veyro";

interface AdminModerationViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type ModerationTab = "pending" | "published" | "returned" | "suspended";
type ModerationSort = "newest" | "oldest" | "price_desc" | "price_asc" | "title";

interface ModerationListRow {
  key: string;
  serviceId: string;
  title: LocalizedText;
  priceEgp: number;
  estimatedMinutes: number;
  categoryId: string;
  category: ServiceCategory | null;
  providerProfileId: string;
  providerProfile: ProviderProfile | null;
  owner: DemoUser | undefined;
  status: ServiceLifecycleStatus | ServiceModerationStatus;
  serviceStatus: ServiceLifecycleStatus;
  revisionVersion: number | null;
  pendingOrReturnedSubStatus: ServiceModerationStatus | null;
  timestamp: string;
  hasLiveApproved: boolean;
}

const VALID_TABS: readonly ModerationTab[] = [
  "pending",
  "published",
  "returned",
  "suspended",
];
const VALID_SORTS: readonly ModerationSort[] = [
  "newest",
  "oldest",
  "price_desc",
  "price_asc",
  "title",
];

function isValidTab(value: string | null): value is ModerationTab {
  return value !== null && (VALID_TABS as readonly string[]).includes(value);
}

function isValidSort(value: string | null): value is ModerationSort {
  return value !== null && (VALID_SORTS as readonly string[]).includes(value);
}

function statusLabelForService(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
  dict: AppDictionary,
): string {
  const labels = dict.provider.statusLabels;
  return labels[status as keyof typeof labels] ?? status;
}

export function AdminModerationView({
  locale,
  dict,
}: AdminModerationViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [queueItems, setQueueItems] = React.useState<ServiceModerationQueueItem[]>(
    [],
  );
  const [workspace, setWorkspace] = React.useState<AdminWorkspaceData | null>(
    null,
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [queue, ops] = await Promise.all([
        adminService.listServiceModerationQueue(),
        adminService.getOperationsWorkspace(),
      ]);
      setQueueItems(queue);
      setWorkspace(ops);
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

  const modParam = searchParams.get("mod");
  const matchedModItem = React.useMemo(() => {
    if (!modParam) return null;
    return queueItems.find((item) => item.moderation.id === modParam) ?? null;
  }, [modParam, queueItems]);

  const rawTab = searchParams.get("tab");
  const activeTab: ModerationTab = React.useMemo(() => {
    if (isValidTab(rawTab)) return rawTab;
    if (matchedModItem) {
      if (matchedModItem.moderation.status === "pending_review") return "pending";
      if (matchedModItem.service?.status === "published") return "published";
      if (matchedModItem.service?.status === "suspended") return "suspended";
      return "returned";
    }
    return "pending";
  }, [matchedModItem, rawTab]);

  const query = searchParams.get("q") ?? "";
  const categoryFilter = searchParams.get("category") ?? "all";
  const providerFilter = searchParams.get("provider") ?? "all";
  const rawSort = searchParams.get("sort");
  const sortBy: ModerationSort = isValidSort(rawSort) ? rawSort : "newest";
  const rawPage = Number(searchParams.get("page") ?? "1");
  const currentPage =
    Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const updateQueryParams = React.useCallback(
    (updates: Record<string, string | null>, resetPage = true) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value || value === "all") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }
      if (resetPage && !("page" in updates)) {
        params.delete("page");
      }
      const nextQuery = params.toString();
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  const rowsByTab = React.useMemo(() => {
    const empty: Record<ModerationTab, ModerationListRow[]> = {
      pending: [],
      published: [],
      returned: [],
      suspended: [],
    };
    if (!workspace) return empty;

    const categoryMap = new Map(workspace.categories.map((c) => [c.id, c]));
    const providerMap = new Map(
      workspace.providers.map((p) => [p.profile.id, p.profile]),
    );
    const userMap = new Map(workspace.users.map((u) => [u.id, u]));
    const revisionMap = new Map(
      workspace.serviceRevisions.map((r) => [r.id, r]),
    );

    empty.pending = queueItems
      .filter(
        (item) =>
          item.moderation.status === "pending_review" && item.service !== null,
      )
      .map((item) => {
        const svc = item.service!;
        const catId = item.revision?.categoryIdSnapshot ?? svc.categoryId;
        return {
          key: item.moderation.id,
          serviceId: svc.id,
          title: item.revision?.titleSnapshot ?? svc.title,
          priceEgp: item.revision?.priceEgpSnapshot ?? svc.priceEgp,
          estimatedMinutes:
            item.revision?.estimatedMinutesSnapshot ?? svc.estimatedMinutes,
          categoryId: catId,
          category: item.category ?? categoryMap.get(catId) ?? null,
          providerProfileId: svc.providerProfileId,
          providerProfile:
            item.providerProfile ??
            providerMap.get(svc.providerProfileId) ??
            null,
          owner: item.owner ?? userMap.get(svc.ownerUserId),
          status: item.moderation.status,
          serviceStatus: svc.status,
          revisionVersion:
            item.revision?.version ?? item.moderation.snapshotVersion,
          pendingOrReturnedSubStatus: null,
          timestamp: item.moderation.submittedAt,
          hasLiveApproved: Boolean(svc.approvedRevisionId),
        };
      });

    for (const svc of workspace.services) {
      const currentRev = revisionMap.get(svc.currentRevisionId) ?? null;
      const approvedRev = svc.approvedRevisionId
        ? (revisionMap.get(svc.approvedRevisionId) ?? null)
        : null;
      const displayRev =
        svc.status === "published" ? (approvedRev ?? currentRev) : currentRev;
      const catId = displayRev?.categoryIdSnapshot ?? svc.categoryId;
      const hasNewerRevision =
        Boolean(svc.approvedRevisionId) &&
        svc.currentRevisionId !== svc.approvedRevisionId;

      const row: ModerationListRow = {
        key: svc.id,
        serviceId: svc.id,
        title: displayRev?.titleSnapshot ?? svc.title,
        priceEgp: displayRev?.priceEgpSnapshot ?? svc.priceEgp,
        estimatedMinutes:
          displayRev?.estimatedMinutesSnapshot ?? svc.estimatedMinutes,
        categoryId: catId,
        category: categoryMap.get(catId) ?? null,
        providerProfileId: svc.providerProfileId,
        providerProfile: providerMap.get(svc.providerProfileId) ?? null,
        owner: userMap.get(svc.ownerUserId),
        status: svc.status,
        serviceStatus: svc.status,
        revisionVersion: displayRev?.version ?? null,
        pendingOrReturnedSubStatus:
          hasNewerRevision && currentRev?.moderationStatus
            ? currentRev.moderationStatus
            : null,
        timestamp: svc.lastReviewedAt ?? svc.lastSubmittedAt ?? svc.updatedAt,
        hasLiveApproved: Boolean(svc.approvedRevisionId),
      };

      if (svc.status === "published") {
        empty.published.push(row);
      } else if (
        svc.status === "changes_requested" ||
        svc.status === "draft" ||
        svc.status === "unpublished"
      ) {
        empty.returned.push(row);
      } else if (svc.status === "suspended") {
        empty.suspended.push(row);
      }
    }

    return empty;
  }, [queueItems, workspace]);

  const filteredRows = React.useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const list = rowsByTab[activeTab].filter((row) => {
      if (categoryFilter !== "all" && row.categoryId !== categoryFilter) {
        return false;
      }
      if (
        providerFilter !== "all" &&
        row.providerProfileId !== providerFilter
      ) {
        return false;
      }
      if (normalizedQuery) {
        const haystack = [
          row.title.en,
          row.title.ar,
          row.serviceId,
          row.providerProfile?.workshopName.en ?? "",
          row.providerProfile?.workshopName.ar ?? "",
          row.category?.name.en ?? "",
          row.category?.name.ar ?? "",
          row.owner?.displayName.en ?? "",
          row.owner?.displayName.ar ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return a.timestamp.localeCompare(b.timestamp);
        case "price_desc":
          return b.priceEgp - a.priceEgp;
        case "price_asc":
          return a.priceEgp - b.priceEgp;
        case "title":
          return a.title[locale].localeCompare(
            b.title[locale],
            locale === "ar" ? "ar" : "en",
          );
        case "newest":
        default:
          return b.timestamp.localeCompare(a.timestamp);
      }
    });
  }, [activeTab, categoryFilter, locale, providerFilter, query, rowsByTab, sortBy]);

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (loadError || !workspace) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const pageSize = workspace.platformSettings.directoryPageSize ?? 8;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRows = paginateItems(filteredRows, safePage, pageSize);
  const currentSearchString = searchParams.toString();

  const hasActiveFilters =
    query.trim().length > 0 ||
    categoryFilter !== "all" ||
    providerFilter !== "all" ||
    sortBy !== "newest";

  const tabs: Array<{
    id: ModerationTab;
    label: string;
    count: number;
  }> = [
    {
      id: "pending",
      label: dict.admin.moderation.tabPending,
      count: rowsByTab.pending.length,
    },
    {
      id: "published",
      label: dict.admin.moderation.tabPublished,
      count: rowsByTab.published.length,
    },
    {
      id: "returned",
      label: dict.admin.moderation.tabReturned,
      count: rowsByTab.returned.length,
    },
    {
      id: "suspended",
      label: dict.admin.moderation.tabSuspended,
      count: rowsByTab.suspended.length,
    },
  ];

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={dict.admin.moderation.title}
        subtitle={dict.admin.moderation.subtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.moderation },
        ]}
      />

      {matchedModItem && matchedModItem.service ? (
        <Card className="border-[var(--status-info-border)] bg-[var(--status-info-bg)]">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-[var(--status-info-text)]">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {matchedModItem.revision?.titleSnapshot[locale] ??
                    matchedModItem.service.title[locale]}
                </p>
                <p className="text-xs opacity-90">
                  {locale === "ar"
                    ? `سجل المراجعة ${matchedModItem.moderation.id} · الإصدار v${matchedModItem.moderation.snapshotVersion}`
                    : `Moderation ${matchedModItem.moderation.id} · Revision v${matchedModItem.moderation.snapshotVersion}`}
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="primary">
              <Link
                href={buildDetailHrefWithReturn(
                  `/${locale}/admin/moderation/${encodeURIComponent(matchedModItem.service.id)}`,
                  pathname,
                  currentSearchString,
                )}
              >
                <span>{dict.common.viewDetails}</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label={dict.admin.moderation.title}
        className="grid grid-cols-2 gap-2 border-b border-[var(--border-subtle)] pb-3 sm:flex sm:flex-wrap sm:items-center"
      >
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <Button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              variant={isSelected ? "primary" : "outline"}
              size="sm"
              className="h-9 w-full justify-between rounded-xl px-3 text-xs font-bold sm:w-auto sm:justify-center"
              onClick={() => updateQueryParams({ tab: tab.id })}
            >
              <span className="truncate">{tab.label}</span>
              <span
                className={
                  isSelected
                    ? "rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
                    : "rounded-full bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]"
                }
              >
                {tab.count}
              </span>
            </Button>
          );
        })}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-2 gap-2.5 p-3.5 sm:p-4 lg:grid-cols-5 lg:gap-3">
          <div className="relative col-span-2 lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              aria-label={dict.admin.common.searchPlaceholder}
              placeholder={
                locale === "ar"
                  ? "ابحث بعنوان الخدمة، المركز، أو التصنيف..."
                  : "Search service title, workshop, or category..."
              }
              value={query}
              onChange={(e) =>
                updateQueryParams({ q: e.target.value || null })
              }
              className="ps-9"
            />
          </div>

          <Select
            value={categoryFilter}
            onValueChange={(value) =>
              updateQueryParams({ category: value === "all" ? null : value })
            }
          >
            <SelectTrigger aria-label={dict.admin.moderation.categoryAll}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {dict.admin.moderation.categoryAll}
              </SelectItem>
              {workspace.categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name[locale]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={providerFilter}
            onValueChange={(value) =>
              updateQueryParams({ provider: value === "all" ? null : value })
            }
          >
            <SelectTrigger aria-label={dict.admin.moderation.providerAll}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {dict.admin.moderation.providerAll}
              </SelectItem>
              {workspace.providers.map(({ profile }) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.workshopName[locale]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-2">
            <Select
              value={sortBy}
              onValueChange={(value) =>
                updateQueryParams({
                  sort: value === "newest" ? null : value,
                })
              }
            >
              <SelectTrigger aria-label={dict.admin.common.sortNewest}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">
                  {dict.admin.common.sortNewest}
                </SelectItem>
                <SelectItem value="oldest">
                  {dict.admin.common.sortOldest}
                </SelectItem>
                <SelectItem value="price_desc">
                  {locale === "ar"
                    ? "السعر (الأعلى أولاً)"
                    : "Price (High–Low)"}
                </SelectItem>
                <SelectItem value="price_asc">
                  {locale === "ar"
                    ? "السعر (الأقل أولاً)"
                    : "Price (Low–High)"}
                </SelectItem>
                <SelectItem value="title">
                  {locale === "ar" ? "العنوان (أ–ي)" : "Title (A–Z)"}
                </SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                title={dict.admin.common.clearFilters}
                aria-label={dict.admin.common.clearFilters}
                onClick={() =>
                  updateQueryParams({
                    q: null,
                    category: null,
                    provider: null,
                    sort: null,
                    page: null,
                  })
                }
              >
                <FilterX className="size-4" />
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {filteredRows.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="size-5" />}
          title={dict.admin.common.noResultsTitle}
          description={dict.admin.common.noResultsDesc}
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  updateQueryParams({
                    q: null,
                    category: null,
                    provider: null,
                    sort: null,
                    page: null,
                  })
                }
              >
                {dict.admin.common.clearFilters}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {locale === "ar" ? "الخدمة" : "Service"}
                  </TableHead>
                  <TableHead>
                    {locale === "ar" ? "المركز والتصنيف" : "Workshop & Category"}
                  </TableHead>
                  <TableHead>
                    {locale === "ar" ? "السعر والمدة" : "Price & Duration"}
                  </TableHead>
                  <TableHead>{dict.admin.colStatus}</TableHead>
                  <TableHead>
                    {activeTab === "pending"
                      ? dict.provider.reviewStatus.submittedAtLabel
                      : locale === "ar"
                        ? "آخر تحديث"
                        : "Updated"}
                  </TableHead>
                  <TableHead className="text-end">
                    {dict.admin.colAction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedRows.map((row) => {
                  const detailHref = buildDetailHrefWithReturn(
                    `/${locale}/admin/moderation/${encodeURIComponent(row.serviceId)}`,
                    pathname,
                    currentSearchString,
                  );
                  return (
                    <TableRow key={row.key}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <Link
                            href={detailHref}
                            className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-primary)]"
                          >
                            {row.title[locale]}
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                            <span className="font-mono">{row.serviceId}</span>
                            {row.revisionVersion ? (
                              <span className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px]">
                                {`v${row.revisionVersion}`}
                              </span>
                            ) : null}
                            {activeTab === "pending" && row.hasLiveApproved ? (
                              <span className="text-[11px] font-medium text-[var(--status-info-text)]">
                                {locale === "ar"
                                  ? "· تحديث على منشور"
                                  : "· Live update"}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-sm font-medium text-[var(--text-primary)]">
                            {row.providerProfile?.workshopName[locale] ??
                              row.providerProfileId}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {row.category?.name[locale] ?? row.categoryId}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-mono text-sm font-semibold tabular-nums">
                          {`${row.priceEgp} ${dict.common.egpUnit}`}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                          <Clock className="size-3" />
                          <span>{`${row.estimatedMinutes} ${dict.common.minutesUnit}`}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusChip tone={toneForServiceStatus(row.status)}>
                            {statusLabelForService(row.status, dict)}
                          </StatusChip>
                          {row.pendingOrReturnedSubStatus ? (
                            <StatusChip
                              tone={toneForServiceStatus(
                                row.pendingOrReturnedSubStatus,
                              )}
                            >
                              {statusLabelForService(
                                row.pendingOrReturnedSubStatus,
                                dict,
                              )}
                            </StatusChip>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--text-muted)]">
                        {formatAdminTimestamp(row.timestamp, locale)}
                      </TableCell>
                      <TableCell className="text-end">
                        <Button asChild size="sm" variant="outline">
                          <Link href={detailHref}>
                            <span>{dict.common.viewDetails}</span>
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Cards */}
          <div className="grid gap-3 p-4 md:hidden">
            {pagedRows.map((row) => {
              const detailHref = buildDetailHrefWithReturn(
                `/${locale}/admin/moderation/${encodeURIComponent(row.serviceId)}`,
                pathname,
                currentSearchString,
              );
              return (
                <div
                  key={row.key}
                  className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <Link
                        href={detailHref}
                        className="block font-semibold text-[var(--text-primary)]"
                      >
                        {row.title[locale]}
                      </Link>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        <Building2 className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {row.providerProfile?.workshopName[locale] ??
                            row.providerProfileId}
                        </span>
                      </div>
                    </div>
                    <StatusChip tone={toneForServiceStatus(row.status)}>
                      {statusLabelForService(row.status, dict)}
                    </StatusChip>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <span>{row.category?.name[locale] ?? row.categoryId}</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {`${row.priceEgp} ${dict.common.egpUnit} · ${row.estimatedMinutes} ${dict.common.minutesUnit}`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-muted)]">
                    <span>{formatAdminTimestamp(row.timestamp, locale)}</span>
                    <Button asChild size="sm" variant="outline">
                      <Link href={detailHref}>{dict.common.viewDetails}</Link>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <AdminPaginationBar
            totalItems={filteredRows.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={(nextPage) =>
              updateQueryParams(
                { page: nextPage <= 1 ? null : String(nextPage) },
                false,
              )
            }
            showingLabelTemplate={dict.admin.common.showingRange}
            pageOfLabelTemplate={dict.admin.common.pageOf}
            prevLabel={dict.admin.common.prevPage}
            nextLabel={dict.admin.common.nextPage}
          />
        </Card>
      )}
    </div>
  );
}
