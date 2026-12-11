"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  FilterX,
  Lock,
  Search,
  Users,
} from "lucide-react";
import {
  buildDetailHrefWithReturn,
  formatAdminTimestamp,
  paginateItems,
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
  type AdminUserDirectoryItem,
} from "@/lib/data/services";
import type { DemoUser, Locale, StatusTone, VeyroRole } from "@/types/veyro";

interface AdminUsersViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type RoleFilter = "all" | VeyroRole;
type StatusFilter = "all" | "active" | "suspended";
type UserSort = "name" | "role" | "status";

const VALID_ROLES: readonly RoleFilter[] = [
  "all",
  "driver",
  "provider",
  "admin",
  "owner",
];
const VALID_STATUSES: readonly StatusFilter[] = ["all", "active", "suspended"];
const VALID_SORTS: readonly UserSort[] = ["name", "role", "status"];

const ROLE_ORDER: Record<VeyroRole, number> = {
  owner: 0,
  admin: 1,
  provider: 2,
  driver: 3,
};

function toneForRole(role: VeyroRole): StatusTone {
  switch (role) {
    case "owner":
      return "warning";
    case "admin":
      return "info";
    case "provider":
      return "healthy";
    case "driver":
    default:
      return "neutral";
  }
}

export function AdminUsersView({ locale, dict }: AdminUsersViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [actor, setActor] = React.useState<DemoUser | null>(null);
  const [users, setUsers] = React.useState<AdminUserDirectoryItem[]>([]);
  const [pageSize, setPageSize] = React.useState(8);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [directory, ops] = await Promise.all([
        adminService.listUsersDirectory(),
        adminService.getOperationsWorkspace().catch(() => null),
      ]);
      setActor(directory.actor);
      setUsers(directory.users);
      if (ops?.platformSettings.directoryPageSize) {
        setPageSize(ops.platformSettings.directoryPageSize);
      }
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

  const query = searchParams.get("q") ?? "";
  const rawRole = searchParams.get("role");
  const roleFilter: RoleFilter =
    rawRole && (VALID_ROLES as readonly string[]).includes(rawRole)
      ? (rawRole as RoleFilter)
      : "all";
  const rawStatus = searchParams.get("status");
  const statusFilter: StatusFilter =
    rawStatus && (VALID_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as StatusFilter)
      : "all";
  const rawSort = searchParams.get("sort");
  const sortBy: UserSort =
    rawSort && (VALID_SORTS as readonly string[]).includes(rawSort)
      ? (rawSort as UserSort)
      : "name";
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

  const filteredUsers = React.useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    const list = users.filter(({ user, providerProfile }) => {
      if (roleFilter !== "all" && user.role !== roleFilter) return false;
      if (statusFilter === "active" && !user.active) return false;
      if (statusFilter === "suspended" && user.active) return false;

      if (normalizedQuery) {
        const haystack = [
          user.id,
          user.displayName.en,
          user.displayName.ar,
          user.handle,
          user.governorate.en,
          user.governorate.ar,
          providerProfile?.workshopName.en ?? "",
          providerProfile?.workshopName.ar ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "role": {
          const roleDiff = ROLE_ORDER[a.user.role] - ROLE_ORDER[b.user.role];
          if (roleDiff !== 0) return roleDiff;
          return a.user.displayName[locale].localeCompare(
            b.user.displayName[locale],
            locale === "ar" ? "ar" : "en",
          );
        }
        case "status": {
          if (a.user.active !== b.user.active) {
            return a.user.active ? -1 : 1;
          }
          return a.user.displayName[locale].localeCompare(
            b.user.displayName[locale],
            locale === "ar" ? "ar" : "en",
          );
        }
        case "name":
        default:
          return a.user.displayName[locale].localeCompare(
            b.user.displayName[locale],
            locale === "ar" ? "ar" : "en",
          );
      }
    });
  }, [locale, query, roleFilter, sortBy, statusFilter, users]);

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (loadError) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedUsers = paginateItems(filteredUsers, safePage, pageSize);
  const currentSearchString = searchParams.toString();

  const hasActiveFilters =
    query.trim().length > 0 ||
    roleFilter !== "all" ||
    statusFilter !== "all" ||
    sortBy !== "name";

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={dict.admin.users.title}
        subtitle={dict.admin.users.subtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.users },
        ]}
      />

      {/* Privacy Boundary Banner */}
      <div className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 text-xs font-medium text-[var(--status-info-text)]">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <span>{dict.admin.users.privacyNotice}</span>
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
                  ? "ابحث بالاسم، المعرف، المحافظة، أو رقم الحساب..."
                  : "Search by name, handle, governorate, or user ID..."
              }
              value={query}
              onChange={(e) =>
                updateQueryParams({ q: e.target.value || null })
              }
              className="ps-9"
            />
          </div>

          <Select
            value={roleFilter}
            onValueChange={(value) =>
              updateQueryParams({ role: value === "all" ? null : value })
            }
          >
            <SelectTrigger aria-label={dict.admin.users.roleAll}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{dict.admin.users.roleAll}</SelectItem>
              {(["driver", "provider", "admin", "owner"] as const).map(
                (role) => (
                  <SelectItem key={role} value={role}>
                    {dict.roles[role].label}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(value) =>
              updateQueryParams({ status: value === "all" ? null : value })
            }
          >
            <SelectTrigger aria-label={dict.admin.users.statusAll}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{dict.admin.users.statusAll}</SelectItem>
              <SelectItem value="active">
                {dict.admin.users.statusActive}
              </SelectItem>
              <SelectItem value="suspended">
                {dict.admin.users.statusSuspended}
              </SelectItem>
            </SelectContent>
          </Select>

          <div className="col-span-2 flex items-center gap-2 lg:col-span-1">
            <Select
              value={sortBy}
              onValueChange={(value) =>
                updateQueryParams({
                  sort: value === "name" ? null : value,
                })
              }
            >
              <SelectTrigger aria-label={dict.admin.common.sortNameAsc}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">
                  {dict.admin.common.sortNameAsc}
                </SelectItem>
                <SelectItem value="role">
                  {locale === "ar" ? "الدور" : "Role"}
                </SelectItem>
                <SelectItem value="status">{dict.admin.colStatus}</SelectItem>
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
                    role: null,
                    status: null,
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
      {filteredUsers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-5" />}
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
                    role: null,
                    status: null,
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
                  <TableHead>{locale === "ar" ? "المستخدم" : "User"}</TableHead>
                  <TableHead>{locale === "ar" ? "الدور" : "Role"}</TableHead>
                  <TableHead>{dict.admin.colGovernorate}</TableHead>
                  <TableHead>
                    {locale === "ar" ? "المركز المرتبط" : "Linked Workshop"}
                  </TableHead>
                  <TableHead>{dict.admin.colStatus}</TableHead>
                  <TableHead>
                    {locale === "ar" ? "آخر نشاط" : "Last Audit"}
                  </TableHead>
                  <TableHead className="text-end">
                    {dict.admin.colAction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedUsers.map(({ user, providerProfile, lastAuditAt }) => {
                  const detailHref = buildDetailHrefWithReturn(
                    `/${locale}/admin/users/${encodeURIComponent(user.id)}`,
                    pathname,
                    currentSearchString,
                  );
                  const isSelf = actor?.id === user.id;
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-xs font-bold text-[var(--brand-primary)]">
                            {user.avatarInitials}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={detailHref}
                                className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-primary)]"
                              >
                                {user.displayName[locale]}
                              </Link>
                              {isSelf ? (
                                <span className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                  {locale === "ar" ? "أنت" : "You"}
                                </span>
                              ) : null}
                            </div>
                            <p
                              dir="ltr"
                              className="inline-block font-mono text-xs text-[var(--text-muted)]"
                            >
                              {`${user.handle} · ${user.id}`}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusChip tone={toneForRole(user.role)}>
                          {dict.roles[user.role].label}
                        </StatusChip>
                      </TableCell>
                      <TableCell className="text-sm text-[var(--text-secondary)]">
                        {user.governorate[locale]}
                      </TableCell>
                      <TableCell className="text-xs text-[var(--text-secondary)]">
                        {providerProfile ? (
                          <Link
                            href={`/${locale}/admin/providers/${encodeURIComponent(providerProfile.id)}`}
                            className="inline-flex items-center gap-1 font-medium text-[var(--brand-primary)] hover:underline"
                          >
                            <Building2 className="size-3.5 shrink-0" />
                            <span>{providerProfile.workshopName[locale]}</span>
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusChip
                          tone={user.active ? "healthy" : "critical"}
                        >
                          {user.active
                            ? dict.admin.users.statusActive
                            : dict.admin.users.statusSuspended}
                        </StatusChip>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--text-muted)]">
                        {formatAdminTimestamp(lastAuditAt, locale)}
                      </TableCell>
                      <TableCell className="text-end">
                        <Button asChild size="sm" variant="outline">
                          <Link href={detailHref}>{dict.common.viewDetails}</Link>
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
            {pagedUsers.map(({ user, providerProfile, lastAuditAt }) => {
              const detailHref = buildDetailHrefWithReturn(
                `/${locale}/admin/users/${encodeURIComponent(user.id)}`,
                pathname,
                currentSearchString,
              );
              const isSelf = actor?.id === user.id;
              return (
                <div
                  key={user.id}
                  className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-xs font-bold text-[var(--brand-primary)]">
                        {user.avatarInitials}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={detailHref}
                            className="truncate font-semibold text-[var(--text-primary)]"
                          >
                            {user.displayName[locale]}
                          </Link>
                          {isSelf ? (
                            <span className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold">
                              {locale === "ar" ? "أنت" : "You"}
                            </span>
                          ) : null}
                        </div>
                        <p
                          dir="ltr"
                          className="inline-block truncate font-mono text-xs text-[var(--text-muted)]"
                        >
                          {user.handle}
                        </p>
                      </div>
                    </div>
                    <StatusChip tone={user.active ? "healthy" : "critical"}>
                      {user.active
                        ? dict.admin.users.statusActive
                        : dict.admin.users.statusSuspended}
                    </StatusChip>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <StatusChip tone={toneForRole(user.role)}>
                      {dict.roles[user.role].label}
                    </StatusChip>
                    <span className="text-[var(--text-secondary)]">
                      {user.governorate[locale]}
                    </span>
                  </div>

                  {providerProfile ? (
                    <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      <Building2 className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                      <span className="truncate">
                        {providerProfile.workshopName[locale]}
                      </span>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-muted)]">
                    <span>{formatAdminTimestamp(lastAuditAt, locale)}</span>
                    <Button asChild size="sm" variant="outline">
                      <Link href={detailHref}>{dict.common.viewDetails}</Link>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <AdminPaginationBar
            totalItems={filteredUsers.length}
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
