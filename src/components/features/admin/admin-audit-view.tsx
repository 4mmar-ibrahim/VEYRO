"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowRight,
  ArrowLeft,
  ExternalLink,
  Eye,
  History,
  Search,
  X,
} from "lucide-react";
import {
  AdminPaginationBar,
  AdminShellHeader,
} from "@/components/features/admin/admin-shell-header";
import {
  buildDetailHrefWithReturn,
  formatAdminTimestamp,
  paginateItems,
  resolveAuditTargetHref,
} from "@/components/features/admin/admin-list-utils";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { adminService } from "@/lib/data/services";
import type {
  AuditEvent,
  DemoUser,
  Locale,
  StatusTone,
  VeyroRole,
} from "@/types/veyro";

interface AdminAuditViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type RoleFilter = "all" | VeyroRole;
type TargetTypeFilter = "all" | AuditEvent["targetType"];
type AuditSortOption = "newest" | "oldest";

const PAGE_SIZE = 12;

const TARGET_TYPES: AuditEvent["targetType"][] = [
  "provider_application",
  "provider_profile",
  "service",
  "service_moderation",
  "category",
  "dtc_knowledge",
  "user_role",
  "user_status",
  "platform_settings",
  "auth",
  "vehicle",
  "scan",
  "driver_preferences",
  "maintenance_record",
  "maintenance_reminder",
  "demo_store",
];

const TARGET_TYPE_LABELS: Record<
  AuditEvent["targetType"],
  { en: string; ar: string }
> = {
  auth: { en: "Authentication", ar: "المصادقة" },
  vehicle: { en: "Vehicle", ar: "مركبة" },
  scan: { en: "Diagnostic Scan", ar: "فحص تشخيصي" },
  driver_preferences: { en: "Driver Preferences", ar: "تفضيلات السائق" },
  provider_profile: { en: "Provider Profile", ar: "ملف مزود الخدمة" },
  provider_application: { en: "Provider Application", ar: "طلب انضمام" },
  service: { en: "Service", ar: "خدمة" },
  service_moderation: { en: "Service Moderation", ar: "مراجعة خدمة" },
  category: { en: "Category", ar: "تصنيف" },
  user_role: { en: "User Role", ar: "دور مستخدم" },
  user_status: { en: "User Status", ar: "حالة حساب" },
  dtc_knowledge: { en: "DTC Knowledge", ar: "معرفة الأعطال" },
  platform_settings: { en: "Platform Settings", ar: "إعدادات المنصة" },
  demo_store: { en: "Demo Store", ar: "البيانات التجريبية" },
  maintenance_record: { en: "Maintenance Record", ar: "سجل صيانة" },
  maintenance_reminder: { en: "Maintenance Reminder", ar: "تذكير صيانة" },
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
      return "neutral";
  }
}

export function AdminAuditView({ locale, dict }: AdminAuditViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const auditDict = dict.admin.audit;
  const commonDict = dict.admin.common;
  const TransitionArrow = locale === "ar" ? ArrowLeft : ArrowRight;

  const [events, setEvents] = React.useState<AuditEvent[]>([]);
  const [users, setUsers] = React.useState<DemoUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [selectedEvent, setSelectedEvent] = React.useState<AuditEvent | null>(
    null,
  );

  // URL Query Params
  const query = searchParams.get("q") ?? "";
  const rawRole = searchParams.get("role");
  const roleFilter: RoleFilter =
    rawRole === "driver" ||
    rawRole === "provider" ||
    rawRole === "admin" ||
    rawRole === "owner"
      ? rawRole
      : "all";
  const rawTarget = searchParams.get("target");
  const targetFilter: TargetTypeFilter = TARGET_TYPES.includes(
    rawTarget as AuditEvent["targetType"],
  )
    ? (rawTarget as AuditEvent["targetType"])
    : "all";
  const rawSort = searchParams.get("sort");
  const sortBy: AuditSortOption = rawSort === "oldest" ? "oldest" : "newest";
  const page = Math.max(
    1,
    Number.parseInt(searchParams.get("page") ?? "1", 10) || 1,
  );

  const updateUrlParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      const nextQs = next.toString();
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await adminService.listAuditEvents();
      setEvents(result.auditEvents);
      setUsers(result.users);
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

  const usersById = React.useMemo(() => {
    const map = new Map<string, DemoUser>();
    for (const user of users) {
      map.set(user.id, user);
    }
    return map;
  }, [users]);

  const filteredEvents = React.useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    const filtered = events.filter((evt) => {
      if (roleFilter !== "all" && evt.actorRole !== roleFilter) return false;
      if (targetFilter !== "all" && evt.targetType !== targetFilter) {
        return false;
      }
      if (normalizedQuery) {
        const actor = usersById.get(evt.actorUserId);
        const haystack = [
          evt.action,
          evt.summary.en,
          evt.summary.ar,
          evt.targetId,
          evt.targetType,
          actor?.displayName.en ?? "",
          actor?.displayName.ar ?? "",
          actor?.handle ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) =>
      sortBy === "oldest"
        ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt),
    );
  }, [events, query, roleFilter, sortBy, targetFilter, usersById]);

  const paginatedEvents = React.useMemo(
    () => paginateItems(filteredEvents, page, PAGE_SIZE),
    [filteredEvents, page],
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    roleFilter !== "all" ||
    targetFilter !== "all" ||
    sortBy !== "newest";

  if (loading) {
    return <LoadingState rows={5} />;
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

  const selectedActor = selectedEvent
    ? usersById.get(selectedEvent.actorUserId)
    : undefined;
  const rawTargetHref = selectedEvent
    ? resolveAuditTargetHref(locale, selectedEvent)
    : null;
  const selectedTargetHref = rawTargetHref
    ? buildDetailHrefWithReturn(rawTargetHref, pathname, searchParams.toString())
    : null;

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={auditDict.title}
        subtitle={auditDict.subtitle}
        breadcrumbs={[
          { label: dict.admin.shellName, href: `/${locale}/admin` },
          { label: dict.admin.nav.audit },
        ]}
        backHref={`/${locale}/admin`}
        backLabel={dict.admin.nav.operations}
        actions={
          <StatusChip tone="info" withDot={false}>
            {commonDict.demoLedgerBadge}
          </StatusChip>
        }
      />

      {/* Demo Activity Ledger Banner */}
      <Card
        role="status"
        className="border-[var(--brand-soft-border)] bg-[var(--brand-soft)]/50"
      >
        <CardContent className="flex items-start gap-3 p-4">
          <History className="mt-0.5 size-5 shrink-0 text-[var(--brand-primary)]" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip tone="info">{commonDict.demoLedgerBadge}</StatusChip>
              <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                {events.length} {dict.admin.kpiAuditEvents}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {auditDict.subtitle}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Search / Filter / Sort Bar */}
      <Card>
        <CardContent className="grid grid-cols-2 gap-2.5 p-3.5 sm:p-4 lg:grid-cols-12 lg:gap-3">
          <div className="relative col-span-2 lg:col-span-4">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              value={query}
              onChange={(e) =>
                updateUrlParams({
                  q: e.target.value || null,
                  page: null,
                })
              }
              placeholder={commonDict.searchPlaceholder}
              aria-label={commonDict.searchPlaceholder}
              className="ps-9"
            />
          </div>

          <div className="col-span-1 lg:col-span-3">
            <Select
              value={roleFilter}
              onValueChange={(next) =>
                updateUrlParams({
                  role: next === "all" ? null : next,
                  page: null,
                })
              }
            >
              <SelectTrigger aria-label={auditDict.actorAll}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{auditDict.actorAll}</SelectItem>
                {(["owner", "admin", "provider", "driver"] as const).map(
                  (role) => (
                    <SelectItem key={role} value={role}>
                      {dict.roles[role].label}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-1 lg:col-span-3">
            <Select
              value={targetFilter}
              onValueChange={(next) =>
                updateUrlParams({
                  target: next === "all" ? null : next,
                  page: null,
                })
              }
            >
              <SelectTrigger aria-label={auditDict.targetAll}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{auditDict.targetAll}</SelectItem>
                {TARGET_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TARGET_TYPE_LABELS[t][locale]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-2 flex items-center gap-2 lg:col-span-2">
            <Select
              value={sortBy}
              onValueChange={(next) =>
                updateUrlParams({
                  sort: next === "newest" ? null : next,
                  page: null,
                })
              }
            >
              <SelectTrigger
                aria-label={locale === "ar" ? "ترتيب حسب" : "Sort by"}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">{commonDict.sortNewest}</SelectItem>
                <SelectItem value="oldest">{commonDict.sortOldest}</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              disabled={!hasActiveFilters}
              onClick={() =>
                updateUrlParams({
                  q: null,
                  role: null,
                  target: null,
                  sort: null,
                  page: null,
                })
              }
              title={commonDict.clearFilters}
              className="shrink-0"
            >
              <X className="size-4" />
              <span className="sr-only">{commonDict.clearFilters}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Results Table / Cards */}
      {filteredEvents.length === 0 ? (
        <EmptyState
          icon={<Activity className="size-5" />}
          title={commonDict.noResultsTitle}
          description={commonDict.noResultsDesc}
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  updateUrlParams({
                    q: null,
                    role: null,
                    target: null,
                    sort: null,
                    page: null,
                  })
                }
              >
                {commonDict.clearFilters}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-[var(--border-subtle)] pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="size-4 text-[var(--brand-primary)]" />
                <CardTitle className="text-base">{auditDict.title}</CardTitle>
              </div>
              <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                {filteredEvents.length} / {events.length}
              </span>
            </div>
            <CardDescription>{dict.admin.auditSubtitle}</CardDescription>
          </CardHeader>

          {/* Desktop Table */}
          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{auditDict.colTimestamp}</TableHead>
                  <TableHead>{auditDict.colActor}</TableHead>
                  <TableHead>{auditDict.colAction}</TableHead>
                  <TableHead>{auditDict.colTarget}</TableHead>
                  <TableHead>{auditDict.colSummary}</TableHead>
                  <TableHead className="text-end">
                    {dict.admin.colAction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedEvents.map((evt) => {
                  const actor = usersById.get(evt.actorUserId);
                  return (
                    <TableRow
                      key={evt.id}
                      onClick={() => setSelectedEvent(evt)}
                      className="cursor-pointer"
                    >
                      <TableCell className="whitespace-nowrap text-xs text-[var(--text-muted)]">
                        {formatAdminTimestamp(evt.createdAt, locale)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="font-medium text-[var(--text-primary)]">
                            {actor
                              ? actor.displayName[locale]
                              : evt.actorUserId}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <StatusChip
                              tone={toneForRole(evt.actorRole)}
                              withDot={false}
                            >
                              {dict.roles[evt.actorRole].label}
                            </StatusChip>
                            {actor?.handle ? (
                              <span
                                dir="ltr"
                                className="font-mono text-[11px] text-[var(--text-muted)]"
                              >
                                {actor.handle}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <code
                          dir="ltr"
                          className="rounded-[var(--radius-sm)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]"
                        >
                          {evt.action}
                        </code>
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-[var(--text-primary)]">
                          {TARGET_TYPE_LABELS[evt.targetType][locale]}
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono text-[11px] text-[var(--text-muted)]"
                        >
                          {evt.targetId}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-sm">
                        <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {evt.summary[locale]}
                        </p>
                      </TableCell>
                      <TableCell
                        className="text-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedEvent(evt)}
                        >
                          <Eye className="size-3.5" />
                          <span>{dict.common.viewDetails}</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="divide-y divide-[var(--border-subtle)] lg:hidden">
            {paginatedEvents.map((evt) => {
              const actor = usersById.get(evt.actorUserId);
              return (
                <div
                  key={evt.id}
                  className="space-y-2.5 p-4"
                  onClick={() => setSelectedEvent(evt)}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusChip tone={toneForRole(evt.actorRole)}>
                      {dict.roles[evt.actorRole].label} ·{" "}
                      {actor ? actor.displayName[locale] : evt.actorUserId}
                    </StatusChip>
                    <span className="text-xs text-[var(--text-muted)]">
                      {formatAdminTimestamp(evt.createdAt, locale)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className="rounded-[var(--radius-sm)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]"
                    >
                      {evt.action}
                    </code>
                    <span className="text-xs text-[var(--text-muted)]">
                      {TARGET_TYPE_LABELS[evt.targetType][locale]} (
                      <span dir="ltr" className="font-mono">
                        {evt.targetId}
                      </span>
                      )
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {evt.summary[locale]}
                  </p>

                  <div
                    className="pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedEvent(evt)}
                    >
                      <Eye className="size-3.5" />
                      <span>{dict.common.viewDetails}</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <AdminPaginationBar
            totalItems={filteredEvents.length}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={(nextPage) =>
              updateUrlParams({
                page: nextPage <= 1 ? null : String(nextPage),
              })
            }
            showingLabelTemplate={commonDict.showingRange}
            pageOfLabelTemplate={commonDict.pageOf}
            prevLabel={commonDict.prevPage}
            nextLabel={commonDict.nextPage}
          />
        </Card>
      )}

      {/* Audit Event Inspect Dialog */}
      <Dialog
        open={Boolean(selectedEvent)}
        onOpenChange={(open) => {
          if (!open) setSelectedEvent(null);
        }}
      >
        <DialogContent
          closeLabel={dict.common.close}
          className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        >
          {selectedEvent ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip tone={toneForRole(selectedEvent.actorRole)}>
                    {dict.roles[selectedEvent.actorRole].label}
                  </StatusChip>
                  <code
                    dir="ltr"
                    className="rounded-[var(--radius-sm)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {selectedEvent.action}
                  </code>
                </div>
                <DialogTitle className="pt-1">
                  {auditDict.inspectTitle}
                </DialogTitle>
                <DialogDescription>
                  {formatAdminTimestamp(selectedEvent.createdAt, locale)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-2 text-sm">
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                    <dt className="text-xs text-[var(--text-muted)]">
                      {auditDict.colActor}
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)]">
                      {selectedActor
                        ? selectedActor.displayName[locale]
                        : selectedEvent.actorUserId}
                      {selectedActor?.handle ? (
                        <span
                          dir="ltr"
                          className="mt-0.5 block font-mono text-xs text-[var(--text-muted)]"
                        >
                          {selectedActor.handle}
                        </span>
                      ) : null}
                    </dd>
                  </div>

                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                    <dt className="text-xs text-[var(--text-muted)]">
                      {auditDict.colTarget}
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)]">
                      {TARGET_TYPE_LABELS[selectedEvent.targetType][locale]}
                      <span
                        dir="ltr"
                        className="mt-0.5 block font-mono text-xs text-[var(--text-muted)]"
                      >
                        {selectedEvent.targetId}
                      </span>
                    </dd>
                  </div>
                </dl>

                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {auditDict.colSummary}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-primary)]">
                    {selectedEvent.summary[locale]}
                  </p>
                </div>

                {selectedEvent.metadata &&
                (selectedEvent.metadata.outcome ||
                  selectedEvent.metadata.reason ||
                  selectedEvent.metadata.previousValue ||
                  selectedEvent.metadata.nextValue) ? (
                  <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                    {selectedEvent.metadata.outcome ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--text-muted)]">
                          {auditDict.outcomeLabel}
                        </span>
                        <StatusChip tone="info" withDot={false}>
                          {selectedEvent.metadata.outcome}
                        </StatusChip>
                      </div>
                    ) : null}

                    {selectedEvent.metadata.previousValue ||
                    selectedEvent.metadata.nextValue ? (
                      <div className="space-y-1 text-xs">
                        <span className="block font-semibold text-[var(--text-muted)]">
                          {auditDict.transitionLabel}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 font-mono">
                          <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]">
                            {selectedEvent.metadata.previousValue ?? "—"}
                          </span>
                          <TransitionArrow className="size-3.5 text-[var(--text-muted)]" />
                          <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                            {selectedEvent.metadata.nextValue ?? "—"}
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {selectedEvent.metadata.reason ? (
                      <div className="space-y-1 text-xs">
                        <span className="block font-semibold text-[var(--text-muted)]">
                          {auditDict.reasonLabel}
                        </span>
                        <p className="leading-relaxed text-[var(--text-secondary)]">
                          {selectedEvent.metadata.reason}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedEvent(null)}
                >
                  {dict.common.close}
                </Button>
                {selectedTargetHref ? (
                  <Button asChild>
                    <Link href={selectedTargetHref}>
                      <ExternalLink className="size-4" />
                      <span>{auditDict.openTargetBtn}</span>
                    </Link>
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
