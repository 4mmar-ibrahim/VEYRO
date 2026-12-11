"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Building2, FilterX, Search, Wrench } from "lucide-react";
import {
  AdminPaginationBar,
  AdminShellHeader,
} from "@/components/features/admin/admin-shell-header";
import {
  buildDetailHrefWithReturn,
  paginateItems,
  toneForOnboardingStatus,
} from "@/components/features/admin/admin-list-utils";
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
  type AdminProviderDirectoryItem,
} from "@/lib/data/services";
import type { Locale } from "@/types/veyro";

interface AdminProvidersViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type ProviderFilter = "all" | "active" | "suspended" | "pending" | "rejected";
type ProviderSort = "services_desc" | "newest" | "name";

const VALID_FILTERS = new Set<ProviderFilter>([
  "all",
  "active",
  "suspended",
  "pending",
  "rejected",
]);
const VALID_SORTS = new Set<ProviderSort>(["services_desc", "newest", "name"]);
const PAGE_SIZE = 10;

export function AdminProvidersView({ locale, dict }: AdminProvidersViewProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [providers, setProviders] = React.useState<
    AdminProviderDirectoryItem[] | null
  >(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const rawQuery = searchParams.get("q") ?? "";
  const [searchInput, setSearchInput] = React.useState(rawQuery);

  React.useEffect(() => {
    setSearchInput(rawQuery);
  }, [rawQuery]);

  const rawFilter = searchParams.get("filter") as ProviderFilter | null;
  const statusFilter: ProviderFilter =
    rawFilter && VALID_FILTERS.has(rawFilter) ? rawFilter : "all";

  const rawSort = searchParams.get("sort") as ProviderSort | null;
  const sortBy: ProviderSort =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "services_desc";

  const rawPage = Number(searchParams.get("page") ?? "1");
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const updateQueryParams = React.useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(patch)) {
        if (!value) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      const qs = next.toString();
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname],
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await adminService.listProviders();
      setProviders(result.providers);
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

  const filteredProviders = React.useMemo(() => {
    if (!providers) return [];
    const normalizedQuery = searchInput.trim().toLowerCase();

    const filtered = providers.filter((item) => {
      const { profile, application, owner } = item;
      const isSuspended = Boolean(profile.suspended);

      if (statusFilter === "active") {
        if (isSuspended || profile.onboardingStatus !== "approved") {
          return false;
        }
      } else if (statusFilter === "suspended") {
        if (!isSuspended) return false;
      } else if (statusFilter === "pending") {
        if (
          isSuspended ||
          (profile.onboardingStatus !== "submitted" &&
            profile.onboardingStatus !== "under_review")
        ) {
          return false;
        }
      } else if (statusFilter === "rejected") {
        if (isSuspended || profile.onboardingStatus !== "rejected") {
          return false;
        }
      }

      if (normalizedQuery) {
        const haystack = [
          profile.workshopName.en,
          profile.workshopName.ar,
          profile.governorate.en,
          profile.governorate.ar,
          application?.commercialRegRef ?? "",
          owner?.displayName.en ?? "",
          owner?.displayName.ar ?? "",
          owner?.handle ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "name") {
        return a.profile.workshopName[locale].localeCompare(
          b.profile.workshopName[locale],
          locale === "ar" ? "ar" : "en",
        );
      }
      if (sortBy === "newest") {
        return (
          new Date(b.profile.updatedAt).getTime() -
          new Date(a.profile.updatedAt).getTime()
        );
      }
      return (
        b.totalServicesCount - a.totalServicesCount ||
        b.publishedServicesCount - a.publishedServicesCount ||
        new Date(b.profile.updatedAt).getTime() -
          new Date(a.profile.updatedAt).getTime()
      );
    });
  }, [locale, providers, searchInput, sortBy, statusFilter]);

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError || !providers) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProviders.length / PAGE_SIZE),
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProviders = paginateItems(
    filteredProviders,
    safePage,
    PAGE_SIZE,
  );

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    statusFilter !== "all" ||
    sortBy !== "services_desc";

  const clearFilters = () => {
    setSearchInput("");
    window.history.replaceState(null, "", pathname);
  };

  const returnParams = new URLSearchParams(searchParams.toString());
  const query = searchInput.trim();
  if (query) {
    returnParams.set("q", query);
  } else {
    returnParams.delete("q");
  }
  if (query !== rawQuery) returnParams.delete("page");
  const currentSearchString = returnParams.toString();
  const sortServicesDescLabel =
    locale === "ar" ? "الأكثر خدمات" : "Most Services";

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={dict.admin.providers.title}
        subtitle={dict.admin.providers.subtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.providers },
        ]}
      />

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="p-3.5 sm:p-4">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-12 md:gap-3">
            <div className="relative col-span-2 md:col-span-6">
              <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  updateQueryParams({
                    q: val.trim() ? val : null,
                    page: null,
                  });
                }}
                placeholder={dict.admin.common.searchPlaceholder}
                aria-label={dict.admin.common.searchPlaceholder}
                className="ps-9"
              />
            </div>

            <div className="col-span-1 md:col-span-3">
              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  updateQueryParams({
                    filter: value === "all" ? null : value,
                    page: null,
                  })
                }
              >
                <SelectTrigger aria-label={dict.admin.colStatus}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {dict.admin.common.allStatuses}
                  </SelectItem>
                  <SelectItem value="active">
                    {dict.admin.providers.statusActive}
                  </SelectItem>
                  <SelectItem value="suspended">
                    {dict.admin.providers.statusSuspended}
                  </SelectItem>
                  <SelectItem value="pending">
                    {dict.admin.applications.filterPendingOnly}
                  </SelectItem>
                  <SelectItem value="rejected">
                    {dict.provider.onboardingStatusLabels.rejected}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-3">
              <Select
                value={sortBy}
                onValueChange={(value) =>
                  updateQueryParams({
                    sort: value === "services_desc" ? null : value,
                    page: null,
                  })
                }
              >
                <SelectTrigger aria-label={sortServicesDescLabel}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="services_desc">
                    {sortServicesDescLabel}
                  </SelectItem>
                  <SelectItem value="newest">
                    {dict.admin.common.sortNewest}
                  </SelectItem>
                  <SelectItem value="name">
                    {dict.admin.common.sortNameAsc}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {hasActiveFilters ? (
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
              <span>
                {dict.admin.common.showingRange
                  .replace(
                    "{start}",
                    String(
                      filteredProviders.length === 0
                        ? 0
                        : (safePage - 1) * PAGE_SIZE + 1,
                    ),
                  )
                  .replace(
                    "{end}",
                    String(
                      Math.min(
                        filteredProviders.length,
                        safePage * PAGE_SIZE,
                      ),
                    ),
                  )
                  .replace("{total}", String(filteredProviders.length))}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-7 px-2 text-xs"
              >
                <FilterX className="size-3.5" />
                <span>{dict.admin.common.clearFilters}</span>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {filteredProviders.length === 0 ? (
        <EmptyState
          title={dict.admin.common.noResultsTitle}
          description={dict.admin.common.noResultsDesc}
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearFilters}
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
                  <TableHead>{dict.admin.colWorkshop}</TableHead>
                  <TableHead>{dict.admin.colGovernorate}</TableHead>
                  <TableHead>{dict.admin.colStatus}</TableHead>
                  <TableHead>{dict.admin.providers.totalServices}</TableHead>
                  <TableHead>{dict.admin.providers.publishedServices}</TableHead>
                  <TableHead>{dict.admin.providers.pendingSubmissions}</TableHead>
                  <TableHead className="text-end">
                    {dict.common.viewDetails}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedProviders.map((item) => {
                  const {
                    profile,
                    application,
                    owner,
                    totalServicesCount,
                    publishedServicesCount,
                    pendingSubmissionsCount,
                  } = item;
                  const detailHref = buildDetailHrefWithReturn(
                    `/${locale}/admin/providers/${profile.id}`,
                    pathname,
                    currentSearchString,
                  );
                  return (
                    <TableRow key={profile.id}>
                      <TableCell>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {profile.workshopName[locale]}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {owner?.displayName[locale] ?? profile.ownerUserId}
                          {owner?.handle ? ` · @${owner.handle}` : ""}
                          {application?.commercialRegRef
                            ? ` · ${application.commercialRegRef}`
                            : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-[var(--text-secondary)]">
                        {profile.governorate[locale]}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusChip
                            tone={profile.suspended ? "critical" : "healthy"}
                          >
                            {profile.suspended
                              ? dict.admin.providers.statusSuspended
                              : dict.admin.providers.statusActive}
                          </StatusChip>
                          <StatusChip
                            tone={toneForOnboardingStatus(
                              profile.onboardingStatus,
                            )}
                          >
                            {
                              dict.provider.onboardingStatusLabels[
                                profile.onboardingStatus
                              ]
                            }
                          </StatusChip>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {totalServicesCount}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {publishedServicesCount}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {pendingSubmissionsCount}
                      </TableCell>
                      <TableCell className="text-end">
                        <Button asChild variant="outline" size="sm">
                          <Link href={detailHref}>
                            {dict.common.viewDetails}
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
            {paginatedProviders.map((item) => {
              const {
                profile,
                application,
                owner,
                totalServicesCount,
                publishedServicesCount,
                pendingSubmissionsCount,
              } = item;
              const detailHref = buildDetailHrefWithReturn(
                `/${locale}/admin/providers/${profile.id}`,
                pathname,
                currentSearchString,
              );
              return (
                <div
                  key={profile.id}
                  className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {profile.workshopName[locale]}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {owner?.displayName[locale] ?? profile.ownerUserId}
                      </p>
                    </div>
                    <StatusChip
                      tone={profile.suspended ? "critical" : "healthy"}
                    >
                      {profile.suspended
                        ? dict.admin.providers.statusSuspended
                        : dict.admin.providers.statusActive}
                    </StatusChip>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="flex items-center gap-1.5">
                      <Building2 className="size-3.5 text-[var(--text-muted)]" />
                      {profile.governorate[locale]}
                    </span>
                    <StatusChip
                      tone={toneForOnboardingStatus(profile.onboardingStatus)}
                    >
                      {
                        dict.provider.onboardingStatusLabels[
                          profile.onboardingStatus
                        ]
                      }
                    </StatusChip>
                  </div>

                  {application?.commercialRegRef ? (
                    <p className="font-mono text-xs text-[var(--text-muted)]">
                      {application.commercialRegRef}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-center text-xs">
                    <div>
                      <p className="text-[var(--text-muted)]">
                        {dict.admin.providers.totalServices}
                      </p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums">
                        {totalServicesCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--text-muted)]">
                        {dict.admin.providers.publishedServices}
                      </p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums">
                        {publishedServicesCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--text-muted)]">
                        {dict.admin.providers.pendingSubmissions}
                      </p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums">
                        {pendingSubmissionsCount}
                      </p>
                    </div>
                  </div>

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full"
                  >
                    <Link href={detailHref}>
                      <Wrench className="size-3.5" />
                      <span>{dict.common.viewDetails}</span>
                    </Link>
                  </Button>
                </div>
              );
            })}
          </div>

          <AdminPaginationBar
            totalItems={filteredProviders.length}
            page={safePage}
            pageSize={PAGE_SIZE}
            onPageChange={(nextPage) =>
              updateQueryParams({
                page: nextPage <= 1 ? null : String(nextPage),
              })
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

