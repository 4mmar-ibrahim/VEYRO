"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  RotateCcw,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  areWorkshopFormValuesEqual,
  buildWorkshopFormValues,
  type ExtendedOnboardingStatus,
  getOnboardingStatusLabel,
  type ProviderWorkshopField,
  ProviderWorkshopFormFields,
  type ProviderWorkshopFormValues,
  toneForOnboardingStatus,
  toProviderProfileUpdateInput,
  validateWorkshopFormValues,
} from "@/components/features/provider-onboarding-view";
import { useFeedback } from "@/components/shared/feedback-provider";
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
import { DataLayerError } from "@/lib/data/rules";
import { providerService, type ProviderWorkspaceData } from "@/lib/data/services";
import { cn } from "@/lib/utils";
import type { FieldErrors } from "@/lib/validation";
import type { Locale } from "@/types/veyro";

interface ProviderProfileViewProps {
  locale: Locale;
  dict: AppDictionary;
}

const EMPTY_VALUES: ProviderWorkshopFormValues = {
  workshopNameEn: "",
  workshopNameAr: "",
  primaryCategoryId: "",
  applicantName: "",
  contactPhone: "",
  whatsappNumber: "",
  contactExt: "",
  governorateEn: "",
  governorateAr: "",
  mapRegion: "cairo_east",
  addressSummaryEn: "",
  addressSummaryAr: "",
  baysCount: "4",
  commercialRegRef: "",
  diagnosticCapabilitiesEn: "",
  diagnosticCapabilitiesAr: "",
  bioEn: "",
  bioAr: "",
};

export function ProviderProfileView({ locale, dict }: ProviderProfileViewProps) {
  const { notify } = useFeedback();
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  const [workspace, setWorkspace] = React.useState<ProviderWorkspaceData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [values, setValues] =
    React.useState<ProviderWorkshopFormValues>(EMPTY_VALUES);
  const [baseline, setBaseline] =
    React.useState<ProviderWorkshopFormValues>(EMPTY_VALUES);
  const [errors, setErrors] = React.useState<
    FieldErrors<ProviderWorkshopField>
  >({});
  const [saveBanner, setSaveBanner] = React.useState<{
    tone: "success" | "error";
    title: string;
    description?: string;
  } | null>(null);

  const errorSummaryRef = React.useRef<HTMLDivElement | null>(null);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await providerService.getWorkspace();
      const initial = buildWorkshopFormValues(data, locale);
      setWorkspace(data);
      setValues(initial);
      setBaseline(initial);
      setErrors({});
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
    void loadWorkspace();
  }, [loadWorkspace]);

  const isDirty = React.useMemo(
    () => Boolean(workspace) && !areWorkshopFormValuesEqual(values, baseline),
    [baseline, values, workspace],
  );

  React.useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const handleFieldChange = <K extends ProviderWorkshopField>(
    field: K,
    value: ProviderWorkshopFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (saveBanner) {
      setSaveBanner(null);
    }
  };

  const handleResetEdits = () => {
    setValues(baseline);
    setErrors({});
    setSaveBanner(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors = validateWorkshopFormValues(values, locale, dict);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setSaveBanner(null);
      window.requestAnimationFrame(() => {
        errorSummaryRef.current?.focus();
      });
      return;
    }

    setSaving(true);
    setSaveBanner(null);
    try {
      await providerService.updateProviderProfile(
        toProviderProfileUpdateInput(values),
      );
      await loadWorkspace();
      setSaveBanner({
        tone: "success",
        title: dict.provider.onboarding.toasts.profileSaved,
        description:
          locale === "ar"
            ? "تم حفظ بيانات ملف المركز وقنوات التواصل بنجاح."
            : "Workshop details, contact channels, and capabilities were saved.",
      });
      notify({
        tone: "success",
        title: dict.provider.onboarding.toasts.profileSaved,
      });
    } catch (err) {
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setSaveBanner({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError || !workspace) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  const verificationStatus: ExtendedOnboardingStatus =
    workspace.profile.onboardingStatus;
  const statusTone = toneForOnboardingStatus(verificationStatus);
  const statusLabel = getOnboardingStatusLabel(verificationStatus, dict);

  const activeCategory = workspace.categories.find(
    (c) => c.id === workspace.profile.primaryCategoryId,
  );

  return (
    <div className="space-y-6">
      {/* Header & Navigation Links */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {dict.provider.onboarding.profilePageTitle}
            </h1>
            <StatusChip tone={statusTone}>{statusLabel}</StatusChip>
            {isDirty ? (
              <StatusChip tone="warning">
                {locale === "ar" ? "تغييرات غير محفوظة" : "Unsaved Changes"}
              </StatusChip>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {dict.provider.onboarding.profilePageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider`}>
              <BackIcon className="size-3.5" />
              <span>{dict.provider.nav.dashboard}</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider/onboarding`}>
              {dict.provider.nav.onboarding}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider/services`}>
              {dict.provider.nav.services}
            </Link>
          </Button>
        </div>
      </div>

      {/* Read-Only Verification & Profile Overview */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-[var(--brand-primary)]" />
              <CardTitle>{workspace.profile.workshopName[locale]}</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)]">
                {dict.provider.dashboard.kpiOnboardingStatus}:
              </span>
              <StatusChip tone={statusTone} aria-readonly="true">
                {statusLabel}
              </StatusChip>
            </div>
          </div>
          <CardDescription>
            {`${workspace.ownerUser.displayName[locale]} (${workspace.ownerUser.handle}) · ${workspace.profile.governorate[locale]}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs text-[var(--text-muted)]">
                {dict.provider.onboarding.fields.primaryCategory}
              </p>
              <p className="mt-0.5 font-medium text-[var(--text-primary)]">
                {activeCategory
                  ? activeCategory.name[locale]
                  : dict.provider.onboarding.fields.selectCategoryPlaceholder}
              </p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-muted)]">
                {dict.provider.onboarding.fields.mapRegion}
              </p>
              <p className="mt-0.5 font-medium text-[var(--text-primary)]">
                {workspace.profile.mapRegion
                  ? dict.provider.onboarding.regions[
                      workspace.profile.mapRegion
                    ]
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-muted)]">
                {dict.provider.onboarding.fields.baysCount}
              </p>
              <p className="mt-0.5 font-medium text-[var(--text-primary)]">
                {workspace.profile.baysCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-muted)]">
                {dict.provider.onboarding.fields.contactPhone}
              </p>
              <p
                dir="ltr"
                className="mt-0.5 inline-block font-mono text-xs font-medium text-[var(--text-primary)]"
              >
                {workspace.profile.contactPhone ?? workspace.profile.contactExt}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
              <span>
                {locale === "ar"
                  ? "حالة التوثيق للعرض فقط وتُدار عبر مراجعة طلب الانضمام من قِبل المشرف."
                  : "Verification status is read-only and managed through Admin onboarding moderation."}
              </span>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/${locale}/provider/onboarding`}>
                {dict.provider.dashboard.actionViewOnboarding}
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Inline Save Confirmation / Error Banner */}
      {saveBanner ? (
        <Card
          role={saveBanner.tone === "error" ? "alert" : "status"}
          className={
            saveBanner.tone === "success"
              ? "border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)]"
              : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
          }
        >
          <CardContent
            className={cn(
              "flex items-start gap-2.5 p-4 text-sm",
              saveBanner.tone === "success"
                ? "text-[var(--status-healthy-text)]"
                : "text-[var(--status-critical-text)]",
            )}
          >
            {saveBanner.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            )}
            <div>
              <p className="font-semibold">{saveBanner.title}</p>
              {saveBanner.description ? (
                <p className="mt-0.5 text-xs">{saveBanner.description}</p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Editable Workshop Profile Form */}
      <form noValidate onSubmit={handleSubmit} className="space-y-6">
        <ProviderWorkshopFormFields
          locale={locale}
          dict={dict}
          values={values}
          categories={workspace.categories}
          errors={errors}
          disabled={saving}
          errorSummaryRef={errorSummaryRef}
          onChange={handleFieldChange}
        />

        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              {isDirty ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full bg-[var(--status-warning-dot)]"
                  />
                  <span className="font-medium text-[var(--status-warning-text)]">
                    {locale === "ar"
                      ? "لديك تعديلات غير محفوظة في ملف المركز."
                      : "You have unsaved workshop profile edits."}
                  </span>
                </>
              ) : (
                <span>
                  {locale === "ar"
                    ? "جميع التغييرات محفوظة."
                    : "All workshop profile changes are saved."}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {isDirty ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={handleResetEdits}
                >
                  <RotateCcw className="size-4" />
                  <span>{dict.common.cancel}</span>
                </Button>
              ) : null}

              <Button type="submit" disabled={saving}>
                <Save className="size-4" />
                <span>{dict.provider.onboarding.actions.saveProfile}</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
