"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, Calendar, FilterX, Search } from "lucide-react";
import {
  AdminPaginationBar,
  AdminShellHeader,
} from "@/components/features/admin/admin-shell-header";
import {
  buildDetailHrefWithReturn,
  formatAdminTimestamp,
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
import { adminService, type AdminWorkspaceData } from "@/lib/data/services";
import type { Locale, OnboardingStatus } from "@/types/veyro";

interface AdminApplicationsViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type StatusFilter = "all" | "pending" | OnboardingStatus;
type DateFilter = "all" | "7d" | "30d";
type SortOption = "newest" | "oldest" | "name";

const VALID_STATUS_FILTERS = new Set<StatusFilter>([
  "all",
  "pending",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "draft",
]);
const VALID_DATE_FILTERS = new Set<DateFilter>(["all", "7d", "30d"]);
const VALID_SORTS = new Set<SortOption>(["newest", "oldest", "name"]);

export function AdminApplicationsView({
  locale,
  dict,
}: AdminApplicationsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [data, setData] = React.useState<AdminWorkspaceData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const rawQuery = searchParams.get("q") ?? "";
  const [searchInput, setSearchInput] = React.useState(rawQuery);

  React.useEffect(() => {
    setSearchInput(rawQuery);
  }, [rawQuery]);

  const rawStatus = searchParams.get("status") as StatusFilter | null;
  const statusFilter: StatusFilter =
    rawStatus && VALID_STATUS_FILTERS.has(rawStatus) ? rawStatus : "all";

  const rawDate = searchParams.get("date") as DateFilter | null;
  const dateFilter: DateFilter =
    rawDate && VALID_DATE_FILTERS.has(rawDate) ? rawDate : "all";

  const rawSort = searchParams.get("sort") as SortOption | null;
  const sortBy: SortOption =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "newest";

  const rawPage = Number(searchParams.get("page") ?? "1");
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const updateQueryParams = React.useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (!value) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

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

  const statusLabel = React.useCallback(
    (status: OnboardingStatus): string => {
      return dict.provider.onboardingStatusLabels[status];
    },
    [dict.provider.onboardingStatusLabels],
  );

  const filteredApplications = React.useMemo(() => {
    if (!data) return [];
    const normalizedQuery = rawQuery.trim().toLowerCase();
    const nowMs = Date.now();
    const maxAgeDays =
      dateFilter === "7d" ? 7 : dateFilter === "30d" ? 30 : null;

    const filtered = data.applications.filter(
      ({ application, profile, owner }) => {
        if (statusFilter === "pending") {
          if (
            application.status !== "submitted" &&
            application.status !== "under_review"
          ) {
            return false;
          }
        } else if (statusFilter !== "all") {
          if (application.status !== statusFilter) {
            return false;
          }
        }

        if (maxAgeDays !== null) {
          const submittedMs = new Date(
            application.submittedAt || application.updatedAt,
          ).getTime();
          if (
            Number.isNaN(submittedMs) ||
            nowMs - submittedMs > maxAgeDays * 86_400_000
          ) {
            return false;
          }
        }

        if (normalizedQuery) {
          const haystack = [
            profile.workshopName.en,
            profile.workshopName.ar,
            profile.governorate.en,
            profile.governorate.ar,
            application.commercialRegRef,
            application.applicantName ?? "",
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
      },
    );

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === "name") {
        return a.profile.workshopName[locale].localeCompare(
          b.profile.workshopName[locale],
          locale === "ar" ? "ar" : "en",
        );
      }
      const timeA = new Date(
        a.application.submittedAt || a.application.updatedAt,
      ).getTime();
      const timeB = new Date(
        b.application.submittedAt || b.application.updatedAt,
      ).getTime();
      return sortBy === "oldest" ? timeA - timeB : timeB - timeA;
    });

    return sorted;
  }, [data, dateFilter, locale, rawQuery, sortBy, statusFilter]);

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

  const pageSize = Math.max(
    4,
    data.platformSettings.directoryPageSize ?? 10,
  );
  const totalPages = Math.max(
    1,
    Math.ceil(filteredApplications.length / pageSize),
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedApplications = paginateItems(
    filteredApplications,
    safePage,
    pageSize,
  );

  const hasActiveFilters =
    Boolean(rawQuery.trim()) ||
    statusFilter !== "all" ||
    dateFilter !== "all" ||
    sortBy !== "newest";

  const clearFilters = () => {
    setSearchInput("");
    router.replace(pathname, { scroll: false });
  };

  const currentSearchString = searchParams.toString();

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={dict.admin.applications.title}
        subtitle={dict.admin.applications.subtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.applications },
        ]}
      />

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="p-3.5 sm:p-4">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-12 md:gap-3">
            <div className="relative col-span-2 md:col-span-5">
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

            <div className="col-span-2 md:col-span-3">
              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  updateQueryParams({
                    status: value === "all" ? null : value,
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
                  <SelectItem value="pending">
                    {dict.admin.applications.filterPendingOnly}
                  </SelectItem>
                  <SelectItem value="submitted">
                    {statusLabel("submitted")}
                  </SelectItem>
                  <SelectItem value="under_review">
                    {statusLabel("under_review")}
                  </SelectItem>
                  <SelectItem value="approved">
                    {statusLabel("approved")}
                  </SelectItem>
                  <SelectItem value="rejected">
                    {statusLabel("rejected")}
                  </SelectItem>
                  <SelectItem value="draft">{statusLabel("draft")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2">
              <Select
                value={dateFilter}
                onValueChange={(value) =>
                  updateQueryParams({
                    date: value === "all" ? null : value,
                    page: null,
                  })
                }
              >
                <SelectTrigger aria-label={dict.admin.applications.dateAll}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {dict.admin.applications.dateAll}
                  </SelectItem>
                  <SelectItem value="7d">
                    {dict.admin.applications.dateLast7}
                  </SelectItem>
                  <SelectItem value="30d">
                    {dict.admin.applications.dateLast30}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2">
              <Select
                value={sortBy}
                onValueChange={(value) =>
                  updateQueryParams({
                    sort: value === "newest" ? null : value,
                    page: null,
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
                      filteredApplications.length === 0
                        ? 0
                        : (safePage - 1) * pageSize + 1,
                    ),
                  )
                  .replace(
                    "{end}",
                    String(
                      Math.min(
                        filteredApplications.length,
                        safePage * pageSize,
                      ),
                    ),
                  )
                  .replace("{total}", String(filteredApplications.length))}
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

      {filteredApplications.length === 0 ? (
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
                  <TableHead>{dict.admin.colBays}</TableHead>
                  <TableHead>{dict.admin.colSubmitted}</TableHead>
                  <TableHead>{dict.admin.colStatus}</TableHead>
                  <TableHead className="text-end">
                    {dict.admin.colAction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedApplications.map(({ application, profile, owner }) => {
                  const detailHref = buildDetailHrefWithReturn(
                    `/${locale}/admin/applications/${application.id}`,
                    pathname,
                    currentSearchString,
                  );
                  return (
                    <TableRow key={application.id}>
                      <TableCell>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {profile.workshopName[locale]}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {application.applicantName ||
                            owner?.displayName[locale] ||
                            application.ownerUserId}
                          {owner?.handle ? ` · ${owner.handle}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-[var(--text-secondary)]">
                        {profile.governorate[locale]}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {profile.baysCount}
                      </TableCell>
                      <TableCell>
                        <div
                          dir="ltr"
                          className="inline-block font-mono text-xs text-[var(--text-primary)]"
                        >
                          {application.commercialRegRef}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {formatAdminTimestamp(
                            application.submittedAt,
                            locale,
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusChip
                          tone={toneForOnboardingStatus(application.status)}
                        >
                          {statusLabel(application.status)}
                        </StatusChip>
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
            {paginatedApplications.map(({ application, profile, owner }) => {
              const detailHref = buildDetailHrefWithReturn(
                `/${locale}/admin/applications/${application.id}`,
                pathname,
                currentSearchString,
              );
              return (
                <div
                  key={application.id}
                  className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {profile.workshopName[locale]}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {application.applicantName ||
                          owner?.displayName[locale] ||
                          application.ownerUserId}
                      </p>
                    </div>
                    <StatusChip
                      tone={toneForOnboardingStatus(application.status)}
                    >
                      {statusLabel(application.status)}
                    </StatusChip>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-[var(--text-secondary)]">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="size-3.5 shrink-0 text-[var(--text-muted)]" />
                      <span className="truncate">
                        {profile.governorate[locale]}
                      </span>
                    </div>
                    <div dir="ltr" className="font-mono text-end">
                      {application.commercialRegRef}
                    </div>
                    <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>
                        {formatAdminTimestamp(application.submittedAt, locale)}
                      </span>
                    </div>
                    <div className="text-end font-mono">
                      {dict.admin.colBays}: {profile.baysCount}
                    </div>
                  </div>

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full"
                  >
                    <Link href={detailHref}>{dict.common.viewDetails}</Link>
                  </Button>
                </div>
              );
            })}
          </div>

          <AdminPaginationBar
            totalItems={filteredApplications.length}
            page={safePage}
            pageSize={pageSize}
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
