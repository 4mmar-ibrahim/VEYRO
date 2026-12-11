"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Edit3,
  FolderKanban,
  Layers,
  Plus,
  Power,
  Search,
  X,
} from "lucide-react";
import {
  AdminPaginationBar,
  AdminShellHeader,
} from "@/components/features/admin/admin-shell-header";
import { paginateItems } from "@/components/features/admin/admin-list-utils";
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
import {
  adminService,
  type AdminCategoryImpact,
  type AdminWorkspaceData,
} from "@/lib/data/services";
import { isBlank, type FieldErrors } from "@/lib/validation";
import type { Locale, ServiceCategory } from "@/types/veyro";

interface AdminCategoriesViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type CategoryStatusFilter = "all" | "active" | "paused";
type CategorySortOption = "name" | "services";
type CategoryFormField = "nameEn" | "nameAr" | "slug" | "descriptionEn" | "descriptionAr";

interface CategoryFormState {
  nameEn: string;
  nameAr: string;
  slug: string;
  descriptionEn: string;
  descriptionAr: string;
  active: boolean;
}

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EMPTY_FORM: CategoryFormState = {
  nameEn: "",
  nameAr: "",
  slug: "",
  descriptionEn: "",
  descriptionAr: "",
  active: true,
};

export function AdminCategoriesView({
  locale,
  dict,
}: AdminCategoriesViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const catDict = dict.admin.categories;
  const commonDict = dict.admin.common;

  const [data, setData] = React.useState<AdminWorkspaceData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // Create / Edit Dialog state
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] =
    React.useState<ServiceCategory | null>(null);
  const [form, setForm] = React.useState<CategoryFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = React.useState<
    FieldErrors<CategoryFormField>
  >({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Impact Confirm state
  const [loadingImpactId, setLoadingImpactId] = React.useState<string | null>(
    null,
  );
  const [pendingImpact, setPendingImpact] =
    React.useState<AdminCategoryImpact | null>(null);
  const [toggling, setToggling] = React.useState(false);

  // URL Query Params
  const query = searchParams.get("q") ?? "";
  const rawStatus = searchParams.get("status");
  const statusFilter: CategoryStatusFilter =
    rawStatus === "active" || rawStatus === "paused" ? rawStatus : "all";
  const rawSort = searchParams.get("sort");
  const sortBy: CategorySortOption = rawSort === "services" ? "services" : "name";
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
      const workspace = await adminService.getOperationsWorkspace();
      setData(workspace);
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

  const countsByCategoryId = React.useMemo(() => {
    const map = new Map<string, { total: number; published: number }>();
    if (!data) return map;
    for (const cat of data.categories) {
      map.set(cat.id, { total: 0, published: 0 });
    }
    for (const svc of data.services) {
      const current = map.get(svc.categoryId) ?? { total: 0, published: 0 };
      current.total += 1;
      if (svc.status === "published" && Boolean(svc.approvedRevisionId)) {
        current.published += 1;
      }
      map.set(svc.categoryId, current);
    }
    return map;
  }, [data]);

  const filteredCategories = React.useMemo(() => {
    if (!data) return [];
    const normalizedQuery = query.trim().toLowerCase();

    const filtered = data.categories.filter((cat) => {
      if (statusFilter === "active" && !cat.active) return false;
      if (statusFilter === "paused" && cat.active) return false;
      if (normalizedQuery) {
        const haystack = [
          cat.name.en,
          cat.name.ar,
          cat.slug,
          cat.description.en,
          cat.description.ar,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "services") {
        const countsA = countsByCategoryId.get(a.id) ?? {
          total: 0,
          published: 0,
        };
        const countsB = countsByCategoryId.get(b.id) ?? {
          total: 0,
          published: 0,
        };
        if (countsB.total !== countsA.total) {
          return countsB.total - countsA.total;
        }
        if (countsB.published !== countsA.published) {
          return countsB.published - countsA.published;
        }
      }
      return a.name[locale].localeCompare(
        b.name[locale],
        locale === "ar" ? "ar" : "en",
      );
    });
  }, [countsByCategoryId, data, locale, query, sortBy, statusFilter]);

  const pageSize = data?.platformSettings.directoryPageSize ?? 8;
  const paginatedCategories = React.useMemo(
    () => paginateItems(filteredCategories, page, pageSize),
    [filteredCategories, page, pageSize],
  );

  const hasActiveFilters =
    query.trim().length > 0 || statusFilter !== "all" || sortBy !== "name";

  const openCreateDialog = () => {
    setEditingCategory(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setSubmitError(null);
    setEditorOpen(true);
  };

  const openEditDialog = (cat: ServiceCategory) => {
    setEditingCategory(cat);
    setForm({
      nameEn: cat.name.en,
      nameAr: cat.name.ar,
      slug: cat.slug,
      descriptionEn: cat.description.en,
      descriptionAr: cat.description.ar,
      active: cat.active,
    });
    setFieldErrors({});
    setSubmitError(null);
    setEditorOpen(true);
  };

  const validateForm = (): FieldErrors<CategoryFormField> => {
    const errors: FieldErrors<CategoryFormField> = {};
    const requiredText = (label: string) =>
      locale === "ar" ? `حقل "${label}" مطلوب.` : `"${label}" is required.`;

    if (isBlank(form.nameEn)) {
      errors.nameEn = requiredText(catDict.nameEnLabel);
    }
    if (isBlank(form.nameAr)) {
      errors.nameAr = requiredText(catDict.nameArLabel);
    }
    const normalizedSlug = form.slug.trim().toLowerCase();
    if (isBlank(normalizedSlug)) {
      errors.slug = requiredText(catDict.slugLabel);
    } else if (!SLUG_REGEX.test(normalizedSlug)) {
      errors.slug =
        locale === "ar"
          ? "يجب استخدام أحرف إنجليزية صغيرة وأرقام وشرطات فقط (مثال: brake-systems)."
          : "Use lowercase letters, numbers, and hyphens only (e.g. brake-systems).";
    }
    if (isBlank(form.descriptionEn)) {
      errors.descriptionEn = requiredText(catDict.descEnLabel);
    }
    if (isBlank(form.descriptionAr)) {
      errors.descriptionAr = requiredText(catDict.descArLabel);
    }
    return errors;
  };

  const handleSaveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const errors = validateForm();
    setFieldErrors(errors);
    setSubmitError(null);
    if (Object.keys(errors).length > 0) return;

    const normalizedSlug = form.slug.trim().toLowerCase();
    setSaving(true);
    try {
      if (editingCategory) {
        await adminService.updateCategory(editingCategory.id, {
          slug: normalizedSlug,
          nameEn: form.nameEn.trim(),
          nameAr: form.nameAr.trim(),
          descriptionEn: form.descriptionEn.trim(),
          descriptionAr: form.descriptionAr.trim(),
          active: editingCategory.active,
        });
      } else {
        await adminService.createCategory({
          slug: normalizedSlug,
          nameEn: form.nameEn.trim(),
          nameAr: form.nameAr.trim(),
          descriptionEn: form.descriptionEn.trim(),
          descriptionAr: form.descriptionAr.trim(),
          active: form.active,
        });
      }
      await loadData();
      setEditorOpen(false);
      notify({
        tone: "success",
        title: editingCategory
          ? locale === "ar"
            ? "تم تحديث التصنيف"
            : "Category updated"
          : locale === "ar"
            ? "تم إنشاء التصنيف"
            : "Category created",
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

  const handleRequestToggle = async (cat: ServiceCategory) => {
    if (loadingImpactId || toggling) return;
    setLoadingImpactId(cat.id);
    try {
      const impact = await adminService.getCategoryImpact(cat.id);
      setPendingImpact(impact);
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
      setLoadingImpactId(null);
    }
  };

  const handleConfirmToggle = async () => {
    if (!pendingImpact || toggling) return;
    setToggling(true);
    try {
      const updated = await adminService.toggleCategoryActive(
        pendingImpact.category.id,
      );
      await loadData();
      setPendingImpact(null);
      notify({
        tone: "success",
        title: updated.active
          ? locale === "ar"
            ? "تم تفعيل التصنيف"
            : "Category enabled"
          : locale === "ar"
            ? "تم إيقاف التصنيف"
            : "Category paused",
        description: updated.name[locale],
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

  const buildImpactDescription = (impact: AdminCategoryImpact): string => {
    const warning = (
      impact.category.active
        ? catDict.impactWarningDisable
        : catDict.impactWarningEnable
    )
      .replace("{name}", impact.category.name[locale])
      .replace("{published}", String(impact.publishedServicesCount));

    const countSummary = catDict.servicesCountLabel
      .replace("{total}", String(impact.totalServicesCount))
      .replace("{published}", String(impact.publishedServicesCount));

    const affectedList =
      impact.affectedServices.length > 0
        ? `${catDict.affectedServicesList} ${impact.affectedServices
            .map((s) => `${s.title[locale]} (${s.status})`)
            .join(", ")}${
            impact.totalServicesCount > impact.affectedServices.length
              ? ` (+${impact.totalServicesCount - impact.affectedServices.length})`
              : ""
          }`
        : catDict.noAffectedServices;

    return `${warning} (${countSummary}). ${affectedList}`;
  };

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={catDict.title}
        subtitle={catDict.subtitle}
        breadcrumbs={[
          { label: dict.admin.shellName, href: `/${locale}/admin` },
          { label: dict.admin.nav.categories },
        ]}
        backHref={`/${locale}/admin`}
        backLabel={dict.admin.nav.operations}
        actions={
          <Button type="button" onClick={openCreateDialog}>
            <Plus className="size-4" />
            <span>{catDict.createBtn}</span>
          </Button>
        }
      />

      {/* Search / Filter / Sort Bar */}
      <Card>
        <CardContent className="grid grid-cols-2 gap-2.5 p-3.5 sm:p-4 lg:grid-cols-12 lg:gap-3">
          <div className="relative col-span-2 lg:col-span-5">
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
              value={statusFilter}
              onValueChange={(next) =>
                updateUrlParams({
                  status: next === "all" ? null : next,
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
                <SelectItem value="paused">
                  {locale === "ar" ? "متوقف" : "Paused"}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-1 lg:col-span-3">
            <Select
              value={sortBy}
              onValueChange={(next) =>
                updateUrlParams({
                  sort: next === "name" ? null : next,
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
                <SelectItem value="name">{commonDict.sortNameAsc}</SelectItem>
                <SelectItem value="services">
                  {locale === "ar"
                    ? "الأكثر خدمات"
                    : "Most Services"}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-2 flex items-center lg:col-span-1">
            <Button
              type="button"
              variant="outline"
              disabled={!hasActiveFilters}
              onClick={() =>
                updateUrlParams({ q: null, status: null, sort: null, page: null })
              }
              className="w-full"
              title={commonDict.clearFilters}
            >
              <X className="size-4" />
              <span className="lg:sr-only">{commonDict.clearFilters}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Results Table / Cards */}
      {filteredCategories.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-5" />}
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
                    status: null,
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
                <Layers className="size-4 text-[var(--brand-primary)]" />
                <CardTitle className="text-base">{catDict.title}</CardTitle>
              </div>
              <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                {filteredCategories.length} / {data.categories.length}
              </span>
            </div>
            <CardDescription>{dict.admin.categoriesSubtitle}</CardDescription>
          </CardHeader>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{locale === "ar" ? "التصنيف" : "Category"}</TableHead>
                  <TableHead>{catDict.slugLabel}</TableHead>
                  <TableHead>{locale === "ar" ? "الخدمات" : "Services"}</TableHead>
                  <TableHead>{dict.admin.colStatus}</TableHead>
                  <TableHead className="text-end">
                    {dict.admin.colAction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedCategories.map((cat) => {
                  const counts = countsByCategoryId.get(cat.id) ?? {
                    total: 0,
                    published: 0,
                  };
                  const countText = catDict.servicesCountLabel
                    .replace("{total}", String(counts.total))
                    .replace("{published}", String(counts.published));
                  const isImpactLoading = loadingImpactId === cat.id;

                  return (
                    <TableRow key={cat.id}>
                      <TableCell className="max-w-md">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {cat.name[locale]}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {locale === "ar" ? cat.name.en : cat.name.ar}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                          {cat.description[locale]}
                        </p>
                      </TableCell>
                      <TableCell>
                        <code
                          dir="ltr"
                          className="rounded-[var(--radius-sm)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]"
                        >
                          {cat.slug}
                        </code>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                        {countText}
                      </TableCell>
                      <TableCell>
                        <StatusChip tone={cat.active ? "healthy" : "neutral"}>
                          {cat.active
                            ? dict.admin.providers.statusActive
                            : locale === "ar"
                              ? "متوقف"
                              : "Paused"}
                        </StatusChip>
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditDialog(cat)}
                          >
                            <Edit3 className="size-3.5" />
                            <span>{catDict.editBtn}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={cat.active ? "outline" : "primary"}
                            disabled={Boolean(loadingImpactId) || toggling}
                            onClick={() => void handleRequestToggle(cat)}
                          >
                            <Power className="size-3.5" />
                            <span>
                              {isImpactLoading
                                ? "..."
                                : cat.active
                                  ? catDict.disableBtn
                                  : catDict.enableBtn}
                            </span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-[var(--border-subtle)] md:hidden">
            {paginatedCategories.map((cat) => {
              const counts = countsByCategoryId.get(cat.id) ?? {
                total: 0,
                published: 0,
              };
              const countText = catDict.servicesCountLabel
                .replace("{total}", String(counts.total))
                .replace("{published}", String(counts.published));
              const isImpactLoading = loadingImpactId === cat.id;

              return (
                <div key={cat.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {cat.name[locale]}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {locale === "ar" ? cat.name.en : cat.name.ar}
                      </p>
                    </div>
                    <StatusChip tone={cat.active ? "healthy" : "neutral"}>
                      {cat.active
                        ? dict.admin.providers.statusActive
                        : locale === "ar"
                          ? "متوقف"
                          : "Paused"}
                    </StatusChip>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {cat.description[locale]}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <code
                      dir="ltr"
                      className="rounded-[var(--radius-sm)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[var(--text-secondary)]"
                    >
                      {cat.slug}
                    </code>
                    <span className="font-medium tabular-nums">{countText}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditDialog(cat)}
                    >
                      <Edit3 className="size-3.5" />
                      <span>{catDict.editBtn}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={cat.active ? "outline" : "primary"}
                      disabled={Boolean(loadingImpactId) || toggling}
                      onClick={() => void handleRequestToggle(cat)}
                    >
                      <Power className="size-3.5" />
                      <span>
                        {isImpactLoading
                          ? "..."
                          : cat.active
                            ? catDict.disableBtn
                            : catDict.enableBtn}
                      </span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <AdminPaginationBar
            totalItems={filteredCategories.length}
            page={page}
            pageSize={pageSize}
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

      {/* Create / Edit Category Dialog */}
      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (saving) return;
          setEditorOpen(open);
        }}
      >
        <DialogContent
          closeLabel={dict.common.close}
          className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        >
          <DialogHeader>
            <DialogTitle>
              {editingCategory
                ? catDict.modalEditTitle
                : catDict.modalCreateTitle}
            </DialogTitle>
            <DialogDescription>{catDict.subtitle}</DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleSaveCategory(e)}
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="cat-name-en"
                label={catDict.nameEnLabel}
                error={fieldErrors.nameEn}
                required
              >
                <Input
                  id="cat-name-en"
                  dir="ltr"
                  value={form.nameEn}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, nameEn: e.target.value }))
                  }
                  placeholder="Brake Systems"
                  aria-invalid={Boolean(fieldErrors.nameEn)}
                />
              </FormField>

              <FormField
                id="cat-name-ar"
                label={catDict.nameArLabel}
                error={fieldErrors.nameAr}
                required
              >
                <Input
                  id="cat-name-ar"
                  dir="rtl"
                  value={form.nameAr}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, nameAr: e.target.value }))
                  }
                  placeholder="أنظمة الفرامل"
                  aria-invalid={Boolean(fieldErrors.nameAr)}
                />
              </FormField>
            </div>

            <FormField
              id="cat-slug"
              label={catDict.slugLabel}
              error={fieldErrors.slug}
              hint={
                locale === "ar"
                  ? "أحرف إنجليزية صغيرة وأرقام وشرطات فقط (مثال: brake-systems)"
                  : "Lowercase letters, numbers, and hyphens only (e.g. brake-systems)"
              }
              required
            >
              <Input
                id="cat-slug"
                dir="ltr"
                value={form.slug}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    slug: e.target.value.toLowerCase(),
                  }))
                }
                placeholder="brake-systems"
                className="font-mono"
                aria-invalid={Boolean(fieldErrors.slug)}
              />
            </FormField>

            <FormField
              id="cat-desc-en"
              label={catDict.descEnLabel}
              error={fieldErrors.descriptionEn}
              required
            >
              <textarea
                id="cat-desc-en"
                dir="ltr"
                rows={2}
                value={form.descriptionEn}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    descriptionEn: e.target.value,
                  }))
                }
                aria-invalid={Boolean(fieldErrors.descriptionEn)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              />
            </FormField>

            <FormField
              id="cat-desc-ar"
              label={catDict.descArLabel}
              error={fieldErrors.descriptionAr}
              required
            >
              <textarea
                id="cat-desc-ar"
                dir="rtl"
                rows={2}
                value={form.descriptionAr}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    descriptionAr: e.target.value,
                  }))
                }
                aria-invalid={Boolean(fieldErrors.descriptionAr)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              />
            </FormField>

            {!editingCategory ? (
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
                  {locale === "ar"
                    ? "تفعيل التصنيف فوراً في الدليل"
                    : "Active immediately in directory"}
                </span>
              </label>
            ) : null}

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

      {/* Category Toggle Impact ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(pendingImpact)}
        onOpenChange={(open) => {
          if (!open && !toggling) {
            setPendingImpact(null);
          }
        }}
        title={
          pendingImpact?.category.active
            ? catDict.impactConfirmTitleDisable
            : catDict.impactConfirmTitleEnable
        }
        description={
          pendingImpact ? buildImpactDescription(pendingImpact) : ""
        }
        confirmLabel={
          pendingImpact?.category.active ? catDict.disableBtn : catDict.enableBtn
        }
        cancelLabel={dict.common.cancel}
        destructive={Boolean(pendingImpact?.category.active)}
        isPending={toggling}
        onConfirm={handleConfirmToggle}
      />
    </div>
  );
}
