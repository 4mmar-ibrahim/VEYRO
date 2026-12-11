"use client";

import * as React from "react";
import {
  AlertCircle,
  LockKeyhole,
  RotateCcw,
  Save,
  ServerCog,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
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
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import {
  adminService,
  type AdminSettingsWorkspaceData,
} from "@/lib/data/services";
import { validateIntegerRange } from "@/lib/validation";
import type { Locale, PlatformSettings } from "@/types/veyro";

interface AdminSettingsViewProps {
  locale: Locale;
  dict: AppDictionary;
}

export function AdminSettingsView({ locale, dict }: AdminSettingsViewProps) {
  const { notify } = useFeedback();
  const sDict = dict.admin.settings;
  const commonDict = dict.admin.common;

  const [data, setData] = React.useState<AdminSettingsWorkspaceData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // Section A: Operational & Directory Preferences
  const [pageSizeInput, setPageSizeInput] = React.useState("8");
  const [showContacts, setShowContacts] = React.useState(true);
  const [pageSizeError, setPageSizeError] = React.useState<string | undefined>(
    undefined,
  );
  const [opSubmitError, setOpSubmitError] = React.useState<string | null>(null);
  const [savingOp, setSavingOp] = React.useState(false);

  // Section B: Owner-Only Governance Switches
  const [maintenanceMode, setMaintenanceMode] = React.useState(false);
  const [requireCR, setRequireCR] = React.useState(true);
  const [allowAi, setAllowAi] = React.useState(true);
  const [maxVehiclesInput, setMaxVehiclesInput] = React.useState("5");
  const [maxVehiclesError, setMaxVehiclesError] = React.useState<
    string | undefined
  >(undefined);
  const [ownerSubmitError, setOwnerSubmitError] = React.useState<string | null>(
    null,
  );
  const [savingOwner, setSavingOwner] = React.useState(false);

  const syncSectionAFromSettings = React.useCallback(
    (settings: PlatformSettings) => {
      setPageSizeInput(String(settings.directoryPageSize ?? 8));
      setShowContacts(settings.directoryShowContactButtons ?? true);
      setPageSizeError(undefined);
      setOpSubmitError(null);
    },
    [],
  );

  const syncSectionBFromSettings = React.useCallback(
    (settings: PlatformSettings) => {
      setMaintenanceMode(settings.maintenanceMode);
      setRequireCR(settings.requireCommercialRegForPublish);
      setAllowAi(settings.allowAiDiagnosticHandoff);
      setMaxVehiclesInput(String(settings.maxVehiclesPerDriver));
      setMaxVehiclesError(undefined);
      setOwnerSubmitError(null);
    },
    [],
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const workspace = await adminService.getAdminSettingsWorkspace();
      setData(workspace);
      syncSectionAFromSettings(workspace.platformSettings);
      syncSectionBFromSettings(workspace.platformSettings);
    } catch (err) {
      setLoadError(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc,
      );
    } finally {
      setLoading(false);
    }
  }, [
    dict.states.errorDesc,
    locale,
    syncSectionAFromSettings,
    syncSectionBFromSettings,
  ]);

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

  const savedSettings = data.platformSettings;
  const savedPageSize = savedSettings.directoryPageSize ?? 8;
  const savedShowContacts = savedSettings.directoryShowContactButtons ?? true;

  const isOpDirty =
    pageSizeInput.trim() !== String(savedPageSize) ||
    showContacts !== savedShowContacts;

  const isOwnerDirty =
    maintenanceMode !== savedSettings.maintenanceMode ||
    requireCR !== savedSettings.requireCommercialRegForPublish ||
    allowAi !== savedSettings.allowAiDiagnosticHandoff ||
    maxVehiclesInput.trim() !== String(savedSettings.maxVehiclesPerDriver);

  const handleSaveOperational = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingOp) return;

    const parsed =
      pageSizeInput.trim() === "" ? Number.NaN : Number(pageSizeInput.trim());
    const validationError = validateIntegerRange(
      parsed,
      4,
      24,
      locale,
      sDict.pageSizeLabel,
    );
    setPageSizeError(validationError);
    setOpSubmitError(null);
    if (validationError) return;

    setSavingOp(true);
    try {
      const updated = await adminService.updateOperationalSettings({
        directoryPageSize: parsed,
        directoryShowContactButtons: showContacts,
      });
      setData((prev) =>
        prev ? { ...prev, platformSettings: updated } : prev,
      );
      syncSectionAFromSettings(updated);
      notify({
        tone: "success",
        title: sDict.savedToast,
      });
    } catch (err) {
      const msg =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setOpSubmitError(msg);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: msg,
      });
    } finally {
      setSavingOp(false);
    }
  };

  const handleCancelOperational = () => {
    syncSectionAFromSettings(savedSettings);
  };

  const handleSaveOwnerSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data.canEditOwnerSettings || savingOwner) return;

    const maxVehiclesLabel =
      locale === "ar"
        ? "الحد الأقصى للمركبات لكل سائق"
        : "Max Vehicles per Driver";
    const parsedMax =
      maxVehiclesInput.trim() === ""
        ? Number.NaN
        : Number(maxVehiclesInput.trim());
    const validationError = validateIntegerRange(
      parsedMax,
      1,
      20,
      locale,
      maxVehiclesLabel,
    );
    setMaxVehiclesError(validationError);
    setOwnerSubmitError(null);
    if (validationError) return;

    setSavingOwner(true);
    try {
      const updated = await adminService.updatePlatformSettings({
        maintenanceMode,
        requireCommercialRegForPublish: requireCR,
        allowAiDiagnosticHandoff: allowAi,
        maxVehiclesPerDriver: parsedMax,
      });
      setData((prev) =>
        prev ? { ...prev, platformSettings: updated } : prev,
      );
      syncSectionBFromSettings(updated);
      notify({
        tone: "success",
        title: sDict.savedToast,
      });
    } catch (err) {
      const msg =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setOwnerSubmitError(msg);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: msg,
      });
    } finally {
      setSavingOwner(false);
    }
  };

  const handleCancelOwnerSettings = () => {
    syncSectionBFromSettings(savedSettings);
  };

  const futureIntegrationItems = [
    { key: "ai", text: sDict.futureApiItems.ai },
    { key: "messaging", text: sDict.futureApiItems.messaging },
    { key: "security", text: sDict.futureApiItems.security },
    { key: "billing", text: sDict.futureApiItems.billing },
  ];

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={sDict.title}
        subtitle={sDict.subtitle}
        breadcrumbs={[
          { label: dict.admin.shellName, href: `/${locale}/admin` },
          { label: dict.admin.nav.settings },
        ]}
        backHref={`/${locale}/admin`}
        backLabel={dict.admin.nav.operations}
        actions={
          <StatusChip tone={data.canEditOwnerSettings ? "warning" : "info"}>
            {dict.roles[data.actor.role].label}
          </StatusChip>
        }
      />

      {/* Section A: Directory & Operational Preferences */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-[var(--brand-primary)]" />
              <CardTitle>{sDict.operationalTitle}</CardTitle>
            </div>
            <StatusChip tone="info" withDot={false}>
              {commonDict.adminOrOwnerBadge}
            </StatusChip>
          </div>
          <CardDescription>{sDict.operationalSubtitle}</CardDescription>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={(e) => void handleSaveOperational(e)}
            noValidate
            className="space-y-5"
          >
            {opSubmitError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{opSubmitError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <FormField
                id="settings-page-size"
                label={sDict.pageSizeLabel}
                hint={sDict.pageSizeHint}
                error={pageSizeError}
                required
              >
                <Input
                  id="settings-page-size"
                  type="number"
                  min={4}
                  max={24}
                  value={pageSizeInput}
                  onChange={(e) => {
                    setPageSizeInput(e.target.value);
                    if (pageSizeError) setPageSizeError(undefined);
                  }}
                  aria-invalid={Boolean(pageSizeError)}
                  aria-describedby={
                    pageSizeError
                      ? "settings-page-size-error"
                      : "settings-page-size-hint"
                  }
                  className="max-w-xs"
                />
              </FormField>

              <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={showContacts}
                  onChange={(e) => setShowContacts(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--brand-primary)]"
                />
                <span className="space-y-1">
                  <strong className="block font-semibold text-[var(--text-primary)]">
                    {sDict.showContactsLabel}
                  </strong>
                  <span className="block text-xs leading-relaxed text-[var(--text-muted)]">
                    {sDict.showContactsHint}
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button type="submit" disabled={!isOpDirty || savingOp}>
                <Save className="size-4" />
                <span>
                  {savingOp
                    ? locale === "ar"
                      ? "جارٍ الحفظ..."
                      : "Saving..."
                    : commonDict.saveChanges}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!isOpDirty || savingOp}
                onClick={handleCancelOperational}
              >
                <RotateCcw className="size-4" />
                <span>{commonDict.cancelChanges}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Section B: Owner-Only Governance Switches */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-[var(--status-warning-dot)]" />
              <CardTitle>{sDict.ownerSectionTitle}</CardTitle>
            </div>
            <StatusChip tone="warning" withDot={false}>
              {commonDict.ownerOnlyBadge}
            </StatusChip>
          </div>
          <CardDescription>{sDict.ownerSectionSubtitle}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {!data.canEditOwnerSettings ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--status-warning-text)]"
            >
              <LockKeyhole className="mt-0.5 size-4 shrink-0" />
              <span>{sDict.ownerLockedNotice}</span>
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleSaveOwnerSettings(e)}
            noValidate
            className="space-y-4"
          >
            {ownerSubmitError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{ownerSubmitError}</span>
              </div>
            ) : null}

            <div className="grid gap-3 md:grid-cols-3">
              <label
                className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-sm ${
                  data.canEditOwnerSettings
                    ? "cursor-pointer"
                    : "cursor-not-allowed bg-[var(--bg-surface-subtle)] opacity-75"
                }`}
              >
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  disabled={!data.canEditOwnerSettings}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--brand-primary)]"
                />
                <span>
                  <strong className="block font-semibold">
                    {locale === "ar"
                      ? "وضع الصيانة للمنصة"
                      : "Maintenance Mode"}
                  </strong>
                  <span className="text-xs text-[var(--text-muted)]">
                    {locale === "ar"
                      ? "إظهار تنبيه الصيانة وتقييد الإجراءات غير الضرورية."
                      : "Surface platform maintenance notice across the directory."}
                  </span>
                </span>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-sm ${
                  data.canEditOwnerSettings
                    ? "cursor-pointer"
                    : "cursor-not-allowed bg-[var(--bg-surface-subtle)] opacity-75"
                }`}
              >
                <input
                  type="checkbox"
                  checked={requireCR}
                  disabled={!data.canEditOwnerSettings}
                  onChange={(e) => setRequireCR(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--brand-primary)]"
                />
                <span>
                  <strong className="block font-semibold">
                    {locale === "ar"
                      ? "اشتراط الاعتماد للنشر"
                      : "Require Approval to Publish"}
                  </strong>
                  <span className="text-xs text-[var(--text-muted)]">
                    {locale === "ar"
                      ? "منع نشر خدمات المراكز غير المعتمدة."
                      : "Block unapproved providers from publishing live services."}
                  </span>
                </span>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-sm ${
                  data.canEditOwnerSettings
                    ? "cursor-pointer"
                    : "cursor-not-allowed bg-[var(--bg-surface-subtle)] opacity-75"
                }`}
              >
                <input
                  type="checkbox"
                  checked={allowAi}
                  disabled={!data.canEditOwnerSettings}
                  onChange={(e) => setAllowAi(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--brand-primary)]"
                />
                <span>
                  <strong className="block font-semibold">
                    {locale === "ar"
                      ? "تمرير تشخيص المساعد الذكي"
                      : "Allow AI Diagnostic Handoff"}
                  </strong>
                  <span className="text-xs text-[var(--text-muted)]">
                    {locale === "ar"
                      ? "تجهيز واجهة ربط المساعد الذكي."
                      : "Enable AI chatbot diagnostic payload handoff."}
                  </span>
                </span>
              </label>
            </div>

            <div className="max-w-xs">
              <FormField
                id="settings-max-vehicles"
                label={
                  locale === "ar"
                    ? "الحد الأقصى للمركبات لكل سائق (1–20)"
                    : "Max Vehicles per Driver (1–20)"
                }
                error={maxVehiclesError}
                required={data.canEditOwnerSettings}
              >
                <Input
                  id="settings-max-vehicles"
                  type="number"
                  min={1}
                  max={20}
                  value={maxVehiclesInput}
                  disabled={!data.canEditOwnerSettings}
                  readOnly={!data.canEditOwnerSettings}
                  onChange={(e) => {
                    setMaxVehiclesInput(e.target.value);
                    if (maxVehiclesError) setMaxVehiclesError(undefined);
                  }}
                  aria-invalid={Boolean(maxVehiclesError)}
                  aria-describedby={
                    maxVehiclesError
                      ? "settings-max-vehicles-error"
                      : undefined
                  }
                />
              </FormField>
            </div>

            {data.canEditOwnerSettings ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
                <Button type="submit" disabled={!isOwnerDirty || savingOwner}>
                  <Save className="size-4" />
                  <span>
                    {savingOwner
                      ? locale === "ar"
                        ? "جارٍ الحفظ..."
                        : "Saving..."
                      : dict.admin.saveSettingsAction}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!isOwnerDirty || savingOwner}
                  onClick={handleCancelOwnerSettings}
                >
                  <RotateCcw className="size-4" />
                  <span>{commonDict.cancelChanges}</span>
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {/* Section C: Future API Integrations (Read-Only Documentation Panel) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ServerCog className="size-4 text-[var(--text-muted)]" />
              <CardTitle>{sDict.futureApiTitle}</CardTitle>
            </div>
            <StatusChip tone="neutral" withDot={false}>
              {commonDict.futureApiBadge}
            </StatusChip>
          </div>
          <CardDescription>{sDict.futureApiSubtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2.5 text-sm text-[var(--text-secondary)]">
            {futureIntegrationItems.map((item) => (
              <li
                key={item.key}
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2.5"
              >
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--text-muted)]"
                />
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
