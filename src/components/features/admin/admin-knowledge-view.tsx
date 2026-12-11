"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Bot,
  Cpu,
  Edit3,
  Eye,
  Plus,
  Power,
  Search,
  X,
} from "lucide-react";
import {
  AdminPaginationBar,
  AdminShellHeader,
} from "@/components/features/admin/admin-shell-header";
import {
  formatAdminTimestamp,
  paginateItems,
  toneForKnowledgeReviewStatus,
} from "@/components/features/admin/admin-list-utils";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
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
import { FormField } from "@/components/ui/form-field";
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
import { isBlank, type FieldErrors } from "@/lib/validation";
import type {
  DemoUser,
  DiagnosticKnowledgeEntry,
  DiagnosticKnowledgeReviewStatus,
  Locale,
  StatusTone,
} from "@/types/veyro";

interface AdminKnowledgeViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type SeverityFilter = "all" | "info" | "warning" | "critical";
type ReviewFilter = "all" | DiagnosticKnowledgeReviewStatus;
type ActiveFilter = "all" | "active" | "disabled";
type KnowledgeSortOption = "code" | "updated" | "severity";

type KnowledgeFormField =
  | "code"
  | "systemEn"
  | "systemAr"
  | "descriptionEn"
  | "descriptionAr"
  | "sampleExplanationEn"
  | "sampleExplanationAr";

interface KnowledgeFormState {
  code: string;
  systemEn: string;
  systemAr: string;
  descriptionEn: string;
  descriptionAr: string;
  sampleExplanationEn: string;
  sampleExplanationAr: string;
  defaultSeverity: "info" | "warning" | "critical";
  reviewStatus: DiagnosticKnowledgeReviewStatus;
  active: boolean;
  reviewerNote: string;
}

const DTC_REGEX = /^[PCBU][0-9A-F]{4}$/;
const PAGE_SIZE = 8;

const SEVERITY_RANK: Record<"critical" | "warning" | "info", number> = {
  critical: 3,
  warning: 2,
  info: 1,
};

const EMPTY_FORM: KnowledgeFormState = {
  code: "",
  systemEn: "",
  systemAr: "",
  descriptionEn: "",
  descriptionAr: "",
  sampleExplanationEn: "",
  sampleExplanationAr: "",
  defaultSeverity: "warning",
  reviewStatus: "draft",
  active: true,
  reviewerNote: "",
};

function toneForSeverity(sev: "info" | "warning" | "critical"): StatusTone {
  return sev;
}

export function AdminKnowledgeView({ locale, dict }: AdminKnowledgeViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const kDict = dict.admin.knowledge;
  const commonDict = dict.admin.common;

  const [entries, setEntries] = React.useState<DiagnosticKnowledgeEntry[]>([]);
  const [, setActor] = React.useState<DemoUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // Inspect dialog state
  const [inspectEntry, setInspectEntry] =
    React.useState<DiagnosticKnowledgeEntry | null>(null);

  // Create / Edit dialog state
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingEntry, setEditingEntry] =
    React.useState<DiagnosticKnowledgeEntry | null>(null);
  const [form, setForm] = React.useState<KnowledgeFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = React.useState<
    FieldErrors<KnowledgeFormField>
  >({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Toggle active confirm state
  const [pendingToggle, setPendingToggle] =
    React.useState<DiagnosticKnowledgeEntry | null>(null);
  const [toggling, setToggling] = React.useState(false);

  // URL Query Params
  const query = searchParams.get("q") ?? "";
  const rawSeverity = searchParams.get("severity");
  const severityFilter: SeverityFilter =
    rawSeverity === "info" ||
    rawSeverity === "warning" ||
    rawSeverity === "critical"
      ? rawSeverity
      : "all";
  const rawReview = searchParams.get("review");
  const reviewFilter: ReviewFilter =
    rawReview === "reviewed" ||
    rawReview === "needs_update" ||
    rawReview === "draft"
      ? rawReview
      : "all";
  const rawActive = searchParams.get("active");
  const activeFilter: ActiveFilter =
    rawActive === "active" || rawActive === "disabled" ? rawActive : "all";
  const rawSort = searchParams.get("sort");
  const sortBy: KnowledgeSortOption =
    rawSort === "updated" || rawSort === "severity" ? rawSort : "code";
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
      const result = await adminService.listDtcKnowledge();
      setActor(result.actor);
      setEntries(result.entries);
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

  const severityLabel = React.useCallback(
    (sev: "info" | "warning" | "critical") => {
      switch (sev) {
        case "info":
          return kDict.sevInfo;
        case "warning":
          return kDict.sevWarning;
        case "critical":
          return kDict.sevCritical;
      }
    },
    [kDict.sevCritical, kDict.sevInfo, kDict.sevWarning],
  );

  const reviewLabel = React.useCallback(
    (status: DiagnosticKnowledgeReviewStatus) => {
      switch (status) {
        case "draft":
          return kDict.reviewDraft;
        case "reviewed":
          return kDict.reviewReviewed;
        case "needs_update":
          return kDict.reviewNeedsUpdate;
      }
    },
    [kDict.reviewDraft, kDict.reviewNeedsUpdate, kDict.reviewReviewed],
  );

  const filteredEntries = React.useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    const filtered = entries.filter((entry) => {
      if (severityFilter !== "all" && entry.defaultSeverity !== severityFilter) {
        return false;
      }
      if (reviewFilter !== "all" && entry.reviewStatus !== reviewFilter) {
        return false;
      }
      if (activeFilter === "active" && !entry.active) return false;
      if (activeFilter === "disabled" && entry.active) return false;

      if (normalizedQuery) {
        const haystack = [
          entry.code,
          entry.system.en,
          entry.system.ar,
          entry.description.en,
          entry.description.ar,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "updated") {
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      if (sortBy === "severity") {
        const diff =
          SEVERITY_RANK[b.defaultSeverity] - SEVERITY_RANK[a.defaultSeverity];
        if (diff !== 0) return diff;
      }
      return a.code.localeCompare(b.code);
    });
  }, [activeFilter, entries, query, reviewFilter, severityFilter, sortBy]);

  const paginatedEntries = React.useMemo(
    () => paginateItems(filteredEntries, page, PAGE_SIZE),
    [filteredEntries, page],
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    severityFilter !== "all" ||
    reviewFilter !== "all" ||
    activeFilter !== "all" ||
    sortBy !== "code";

  const openCreateDialog = () => {
    setEditingEntry(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setSubmitError(null);
    setEditorOpen(true);
  };

  const openEditDialog = (entry: DiagnosticKnowledgeEntry) => {
    setEditingEntry(entry);
    setForm({
      code: entry.code,
      systemEn: entry.system.en,
      systemAr: entry.system.ar,
      descriptionEn: entry.description.en,
      descriptionAr: entry.description.ar,
      sampleExplanationEn: entry.sampleExplanation.en,
      sampleExplanationAr: entry.sampleExplanation.ar,
      defaultSeverity: entry.defaultSeverity,
      reviewStatus: entry.reviewStatus,
      active: entry.active,
      reviewerNote: entry.reviewerNote ?? "",
    });
    setFieldErrors({});
    setSubmitError(null);
    setEditorOpen(true);
  };

  const validateForm = (): FieldErrors<KnowledgeFormField> => {
    const errors: FieldErrors<KnowledgeFormField> = {};
    const requiredText = (label: string) =>
      locale === "ar" ? `حقل "${label}" مطلوب.` : `"${label}" is required.`;

    const normalizedCode = form.code.trim().toUpperCase();
    if (isBlank(normalizedCode)) {
      errors.code = requiredText(kDict.codeLabel);
    } else if (!DTC_REGEX.test(normalizedCode)) {
      errors.code =
        locale === "ar"
          ? "يجب أن يطابق كود العطل صيغة OBD-II من 5 خانات (مثل P0300 أو C0121 أو U0100)."
          : "Must match 5-character OBD-II code format (e.g. P0300, C0121, U0100).";
    }

    if (isBlank(form.systemEn)) errors.systemEn = requiredText(kDict.systemEnLabel);
    if (isBlank(form.systemAr)) errors.systemAr = requiredText(kDict.systemArLabel);
    if (isBlank(form.descriptionEn)) {
      errors.descriptionEn = requiredText(kDict.descEnLabel);
    }
    if (isBlank(form.descriptionAr)) {
      errors.descriptionAr = requiredText(kDict.descArLabel);
    }
    if (isBlank(form.sampleExplanationEn)) {
      errors.sampleExplanationEn = requiredText(kDict.explanationEnLabel);
    }
    if (isBlank(form.sampleExplanationAr)) {
      errors.sampleExplanationAr = requiredText(kDict.explanationArLabel);
    }
    return errors;
  };

  const handleSaveEntry = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const errors = validateForm();
    setFieldErrors(errors);
    setSubmitError(null);
    if (Object.keys(errors).length > 0) return;

    const payload = {
      code: form.code.trim().toUpperCase(),
      systemEn: form.systemEn.trim(),
      systemAr: form.systemAr.trim(),
      descriptionEn: form.descriptionEn.trim(),
      descriptionAr: form.descriptionAr.trim(),
      defaultSeverity: form.defaultSeverity,
      sampleExplanationEn: form.sampleExplanationEn.trim(),
      sampleExplanationAr: form.sampleExplanationAr.trim(),
      reviewStatus: form.reviewStatus,
      active: form.active,
      reviewerNote: form.reviewerNote.trim() || undefined,
    };

    setSaving(true);
    try {
      if (editingEntry) {
        await adminService.updateDtcKnowledgeEntry(editingEntry.id, payload);
      } else {
        await adminService.createDtcKnowledgeEntry(payload);
      }
      await loadData();
      setEditorOpen(false);
      notify({
        tone: "success",
        title: editingEntry
          ? locale === "ar"
            ? "تم تحديث كود العطل التجريبي"
            : "Sample DTC entry updated"
          : locale === "ar"
            ? "تمت إضافة كود العطل التجريبي"
            : "Sample DTC entry created",
        description: payload.code,
      });
    } catch (err) {
      const msg =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setSubmitError(msg);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!pendingToggle || toggling) return;
    setToggling(true);
    try {
      const updated = await adminService.toggleDtcKnowledgeActive(
        pendingToggle.id,
      );
      await loadData();
      setPendingToggle(null);
      notify({
        tone: "success",
        title: updated.active
          ? locale === "ar"
            ? "تم تفعيل الكود في المحاكي"
            : "DTC entry enabled"
          : locale === "ar"
            ? "تم تعطيل الكود في المحاكي"
            : "DTC entry disabled",
        description: updated.code,
      });
    } catch (err) {
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description:
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : dict.states.errorDesc,
      });
    } finally {
      setToggling(false);
    }
  };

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

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={kDict.title}
        subtitle={kDict.subtitle}
        breadcrumbs={[
          { label: dict.admin.shellName, href: `/${locale}/admin` },
          { label: dict.admin.nav.dtcCatalog },
        ]}
        backHref={`/${locale}/admin`}
        backLabel={dict.admin.nav.operations}
        actions={
          <Button type="button" onClick={openCreateDialog}>
            <Plus className="size-4" />
            <span>{kDict.createBtn}</span>
          </Button>
        }
      />

      {/* Unmistakable Demo-Only Disclaimer */}
      <Card
        role="status"
        className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]"
      >
        <CardContent className="flex items-start gap-3 p-4">
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--status-warning-text)]">
            <Bot className="size-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-[var(--status-warning-text)]">
                {kDict.demoDisclaimerTitle}
              </p>
              <StatusChip tone="warning" withDot={false}>
                {commonDict.demoLedgerBadge}
              </StatusChip>
            </div>
            <p className="text-xs leading-relaxed text-[var(--status-warning-text)]">
              {kDict.demoDisclaimerDesc}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Search / Filters / Sort */}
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

          <div className="col-span-1 lg:col-span-2">
            <Select
              value={severityFilter}
              onValueChange={(next) =>
                updateUrlParams({
                  severity: next === "all" ? null : next,
                  page: null,
                })
              }
            >
              <SelectTrigger aria-label={kDict.severityLabel}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{kDict.severityAll}</SelectItem>
                <SelectItem value="critical">{kDict.sevCritical}</SelectItem>
                <SelectItem value="warning">{kDict.sevWarning}</SelectItem>
                <SelectItem value="info">{kDict.sevInfo}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <Select
              value={reviewFilter}
              onValueChange={(next) =>
                updateUrlParams({
                  review: next === "all" ? null : next,
                  page: null,
                })
              }
            >
              <SelectTrigger aria-label={kDict.reviewStatusLabel}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{kDict.reviewAll}</SelectItem>
                <SelectItem value="reviewed">{kDict.reviewReviewed}</SelectItem>
                <SelectItem value="needs_update">
                  {kDict.reviewNeedsUpdate}
                </SelectItem>
                <SelectItem value="draft">{kDict.reviewDraft}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <Select
              value={activeFilter}
              onValueChange={(next) =>
                updateUrlParams({
                  active: next === "all" ? null : next,
                  page: null,
                })
              }
            >
              <SelectTrigger aria-label={dict.admin.colStatus}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{commonDict.allStatuses}</SelectItem>
                <SelectItem value="active">
                  {dict.admin.providers.statusActive}
                </SelectItem>
                <SelectItem value="disabled">
                  {locale === "ar" ? "معطل" : "Disabled"}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-1 flex items-center gap-2 lg:col-span-2">
            <Select
              value={sortBy}
              onValueChange={(next) =>
                updateUrlParams({
                  sort: next === "code" ? null : next,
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
                <SelectItem value="code">{kDict.codeLabel}</SelectItem>
                <SelectItem value="updated">{commonDict.sortNewest}</SelectItem>
                <SelectItem value="severity">{kDict.severityLabel}</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              disabled={!hasActiveFilters}
              onClick={() =>
                updateUrlParams({
                  q: null,
                  severity: null,
                  review: null,
                  active: null,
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

      {/* Results */}
      {filteredEntries.length === 0 ? (
        <EmptyState
          icon={<Cpu className="size-5" />}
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
                    severity: null,
                    review: null,
                    active: null,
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
                <Cpu className="size-4 text-[var(--brand-primary)]" />
                <CardTitle className="text-base">{kDict.title}</CardTitle>
              </div>
              <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                {filteredEntries.length} / {entries.length}
              </span>
            </div>
            <CardDescription>{kDict.subtitle}</CardDescription>
          </CardHeader>

          {/* Desktop Table */}
          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{kDict.codeLabel}</TableHead>
                  <TableHead>{locale === "ar" ? "المنظومة والوصف" : "System & Description"}</TableHead>
                  <TableHead>{kDict.severityLabel}</TableHead>
                  <TableHead>{kDict.reviewStatusLabel}</TableHead>
                  <TableHead>{dict.admin.colStatus}</TableHead>
                  <TableHead>{locale === "ar" ? "آخر تحديث" : "Updated"}</TableHead>
                  <TableHead className="text-end">{dict.admin.colAction}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedEntries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <code
                        dir="ltr"
                        className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-1 font-mono text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {entry.code}
                      </code>
                    </TableCell>
                    <TableCell className="max-w-md">
                      <div className="font-medium text-[var(--text-primary)]">
                        {entry.system[locale]}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                        {entry.description[locale]}
                      </p>
                    </TableCell>
                    <TableCell>
                      <StatusChip tone={toneForSeverity(entry.defaultSeverity)}>
                        {severityLabel(entry.defaultSeverity)}
                      </StatusChip>
                    </TableCell>
                    <TableCell>
                      <StatusChip
                        tone={toneForKnowledgeReviewStatus(entry.reviewStatus)}
                      >
                        {reviewLabel(entry.reviewStatus)}
                      </StatusChip>
                    </TableCell>
                    <TableCell>
                      <StatusChip tone={entry.active ? "healthy" : "neutral"}>
                        {entry.active
                          ? dict.admin.providers.statusActive
                          : locale === "ar"
                            ? "معطل"
                            : "Disabled"}
                      </StatusChip>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-[var(--text-muted)]">
                      {formatAdminTimestamp(entry.updatedAt, locale)}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setInspectEntry(entry)}
                        >
                          <Eye className="size-3.5" />
                          <span>{kDict.viewBtn}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openEditDialog(entry)}
                        >
                          <Edit3 className="size-3.5" />
                          <span>{kDict.editBtn}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={entry.active ? "outline" : "primary"}
                          disabled={toggling}
                          onClick={() => setPendingToggle(entry)}
                        >
                          <Power className="size-3.5" />
                          <span>
                            {entry.active ? kDict.disableBtn : kDict.enableBtn}
                          </span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="divide-y divide-[var(--border-subtle)] lg:hidden">
            {paginatedEntries.map((entry) => (
              <div key={entry.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold"
                    >
                      {entry.code}
                    </code>
                    <StatusChip tone={toneForSeverity(entry.defaultSeverity)}>
                      {severityLabel(entry.defaultSeverity)}
                    </StatusChip>
                    <StatusChip
                      tone={toneForKnowledgeReviewStatus(entry.reviewStatus)}
                    >
                      {reviewLabel(entry.reviewStatus)}
                    </StatusChip>
                  </div>
                  <StatusChip tone={entry.active ? "healthy" : "neutral"}>
                    {entry.active
                      ? dict.admin.providers.statusActive
                      : locale === "ar"
                        ? "معطل"
                        : "Disabled"}
                  </StatusChip>
                </div>

                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {entry.system[locale]}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {entry.description[locale]}
                  </p>
                </div>

                <p className="text-xs text-[var(--text-muted)]">
                  {formatAdminTimestamp(entry.updatedAt, locale)}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setInspectEntry(entry)}
                  >
                    <Eye className="size-3.5" />
                    <span>{kDict.viewBtn}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openEditDialog(entry)}
                  >
                    <Edit3 className="size-3.5" />
                    <span>{kDict.editBtn}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={entry.active ? "outline" : "primary"}
                    disabled={toggling}
                    onClick={() => setPendingToggle(entry)}
                  >
                    <Power className="size-3.5" />
                    <span>
                      {entry.active ? kDict.disableBtn : kDict.enableBtn}
                    </span>
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <AdminPaginationBar
            totalItems={filteredEntries.length}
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

      {/* Inspect Detail Dialog */}
      <Dialog
        open={Boolean(inspectEntry)}
        onOpenChange={(open) => {
          if (!open) setInspectEntry(null);
        }}
      >
        <DialogContent
          closeLabel={dict.common.close}
          className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        >
          {inspectEntry ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <code
                    dir="ltr"
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-sm font-bold"
                  >
                    {inspectEntry.code}
                  </code>
                  <StatusChip tone={toneForSeverity(inspectEntry.defaultSeverity)}>
                    {severityLabel(inspectEntry.defaultSeverity)}
                  </StatusChip>
                  <StatusChip
                    tone={toneForKnowledgeReviewStatus(
                      inspectEntry.reviewStatus,
                    )}
                  >
                    {reviewLabel(inspectEntry.reviewStatus)}
                  </StatusChip>
                  <StatusChip
                    tone={inspectEntry.active ? "healthy" : "neutral"}
                  >
                    {inspectEntry.active
                      ? dict.admin.providers.statusActive
                      : locale === "ar"
                        ? "معطل"
                        : "Disabled"}
                  </StatusChip>
                </div>
                <DialogTitle className="pt-1">
                  {inspectEntry.system[locale]}
                </DialogTitle>
                <DialogDescription>
                  {formatAdminTimestamp(inspectEntry.updatedAt, locale)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-2 text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {kDict.systemEnLabel}
                    </p>
                    <p dir="ltr" className="mt-1 font-medium text-[var(--text-primary)]">
                      {inspectEntry.system.en}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {kDict.systemArLabel}
                    </p>
                    <p dir="rtl" className="mt-1 font-medium text-[var(--text-primary)]">
                      {inspectEntry.system.ar}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {kDict.descEnLabel} / {kDict.descArLabel}
                  </p>
                  <p dir="ltr" className="text-sm text-[var(--text-primary)]">
                    {inspectEntry.description.en}
                  </p>
                  <p dir="rtl" className="border-t border-[var(--border-subtle)] pt-2 text-sm text-[var(--text-primary)]">
                    {inspectEntry.description.ar}
                  </p>
                </div>

                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {kDict.explanationEnLabel} / {kDict.explanationArLabel}
                  </p>
                  <p dir="ltr" className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {inspectEntry.sampleExplanation.en}
                  </p>
                  <p dir="rtl" className="border-t border-[var(--border-subtle)] pt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {inspectEntry.sampleExplanation.ar}
                  </p>
                </div>

                <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] p-3">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {kDict.reviewerNoteLabel}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {inspectEntry.reviewerNote?.trim() || "—"}
                  </p>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setInspectEntry(null)}
                >
                  {dict.common.close}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const target = inspectEntry;
                    setInspectEntry(null);
                    openEditDialog(target);
                  }}
                >
                  <Edit3 className="size-4" />
                  <span>{kDict.editBtn}</span>
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Create / Edit Dialog */}
      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (saving) return;
          setEditorOpen(open);
        }}
      >
        <DialogContent
          closeLabel={dict.common.close}
          className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle>
              {editingEntry ? kDict.editBtn : kDict.createBtn}
            </DialogTitle>
            <DialogDescription>{kDict.demoDisclaimerDesc}</DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleSaveEntry(e)}
            noValidate
            className="space-y-4 pt-2"
          >
            {submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                id="dtc-code"
                label={kDict.codeLabel}
                error={fieldErrors.code}
                hint="e.g. P0300, C0121, U0100"
                required
              >
                <Input
                  id="dtc-code"
                  dir="ltr"
                  maxLength={5}
                  value={form.code}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      code: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="P0300"
                  className="font-mono uppercase"
                  aria-invalid={Boolean(fieldErrors.code)}
                />
              </FormField>

              <FormField id="dtc-severity" label={kDict.severityLabel} required>
                <Select
                  value={form.defaultSeverity}
                  onValueChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      defaultSeverity: val as "info" | "warning" | "critical",
                    }))
                  }
                >
                  <SelectTrigger id="dtc-severity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="info">{kDict.sevInfo}</SelectItem>
                    <SelectItem value="warning">{kDict.sevWarning}</SelectItem>
                    <SelectItem value="critical">{kDict.sevCritical}</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                id="dtc-review-status"
                label={kDict.reviewStatusLabel}
                required
              >
                <Select
                  value={form.reviewStatus}
                  onValueChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      reviewStatus: val as DiagnosticKnowledgeReviewStatus,
                    }))
                  }
                >
                  <SelectTrigger id="dtc-review-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">{kDict.reviewDraft}</SelectItem>
                    <SelectItem value="reviewed">
                      {kDict.reviewReviewed}
                    </SelectItem>
                    <SelectItem value="needs_update">
                      {kDict.reviewNeedsUpdate}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="dtc-system-en"
                label={kDict.systemEnLabel}
                error={fieldErrors.systemEn}
                required
              >
                <Input
                  id="dtc-system-en"
                  dir="ltr"
                  value={form.systemEn}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, systemEn: e.target.value }))
                  }
                  aria-invalid={Boolean(fieldErrors.systemEn)}
                />
              </FormField>

              <FormField
                id="dtc-system-ar"
                label={kDict.systemArLabel}
                error={fieldErrors.systemAr}
                required
              >
                <Input
                  id="dtc-system-ar"
                  dir="rtl"
                  value={form.systemAr}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, systemAr: e.target.value }))
                  }
                  aria-invalid={Boolean(fieldErrors.systemAr)}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="dtc-desc-en"
                label={kDict.descEnLabel}
                error={fieldErrors.descriptionEn}
                required
              >
                <Input
                  id="dtc-desc-en"
                  dir="ltr"
                  value={form.descriptionEn}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      descriptionEn: e.target.value,
                    }))
                  }
                  aria-invalid={Boolean(fieldErrors.descriptionEn)}
                />
              </FormField>

              <FormField
                id="dtc-desc-ar"
                label={kDict.descArLabel}
                error={fieldErrors.descriptionAr}
                required
              >
                <Input
                  id="dtc-desc-ar"
                  dir="rtl"
                  value={form.descriptionAr}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      descriptionAr: e.target.value,
                    }))
                  }
                  aria-invalid={Boolean(fieldErrors.descriptionAr)}
                />
              </FormField>
            </div>

            <FormField
              id="dtc-exp-en"
              label={kDict.explanationEnLabel}
              error={fieldErrors.sampleExplanationEn}
              required
            >
              <textarea
                id="dtc-exp-en"
                dir="ltr"
                rows={3}
                value={form.sampleExplanationEn}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sampleExplanationEn: e.target.value,
                  }))
                }
                aria-invalid={Boolean(fieldErrors.sampleExplanationEn)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              />
            </FormField>

            <FormField
              id="dtc-exp-ar"
              label={kDict.explanationArLabel}
              error={fieldErrors.sampleExplanationAr}
              required
            >
              <textarea
                id="dtc-exp-ar"
                dir="rtl"
                rows={3}
                value={form.sampleExplanationAr}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sampleExplanationAr: e.target.value,
                  }))
                }
                aria-invalid={Boolean(fieldErrors.sampleExplanationAr)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              />
            </FormField>

            <FormField id="dtc-reviewer-note" label={kDict.reviewerNoteLabel}>
              <Input
                id="dtc-reviewer-note"
                value={form.reviewerNote}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, reviewerNote: e.target.value }))
                }
              />
            </FormField>

            <label className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, active: e.target.checked }))
                }
                className="size-4 accent-[var(--brand-primary)]"
              />
              <span className="font-medium text-[var(--text-primary)]">
                {kDict.activeLabel}
              </span>
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setEditorOpen(false)}
              >
                {commonDict.cancelChanges}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving
                  ? locale === "ar"
                    ? "جارٍ الحفظ..."
                    : "Saving..."
                  : commonDict.saveChanges}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Enable / Disable ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(pendingToggle)}
        onOpenChange={(open) => {
          if (!open && !toggling) setPendingToggle(null);
        }}
        title={kDict.toggleConfirmTitle}
        description={
          pendingToggle
            ? `${pendingToggle.code} — ${
                pendingToggle.active ? kDict.disableBtn : kDict.enableBtn
              }. ${kDict.toggleConfirmDesc}`
            : ""
        }
        confirmLabel={
          pendingToggle?.active ? kDict.disableBtn : kDict.enableBtn
        }
        cancelLabel={dict.common.cancel}
        destructive={Boolean(pendingToggle?.active)}
        isPending={toggling}
        onConfirm={handleConfirmToggle}
      />
    </div>
  );
}
