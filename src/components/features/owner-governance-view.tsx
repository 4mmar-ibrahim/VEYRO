"use client";

import * as React from "react";
import { RotateCcw, Save, ShieldCheck } from "lucide-react";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
import { useAuth } from "@/components/shared/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import {
  adminService,
  demoStoreService,
  type OwnerGovernanceData,
} from "@/lib/data/services";
import { validateIntegerRange } from "@/lib/validation";
import type { DemoUser, Locale, VeyroRole } from "@/types/veyro";

interface OwnerGovernanceViewProps {
  locale: Locale;
  dict: AppDictionary;
}

export function OwnerGovernanceView({
  locale,
  dict,
}: OwnerGovernanceViewProps) {
  const { notify } = useFeedback();
  const { refreshAuth } = useAuth();
  const apiMode = isApiMode();

  const [data, setData] = React.useState<OwnerGovernanceData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // Settings form state
  const [maintenanceMode, setMaintenanceMode] = React.useState(false);
  const [requireCR, setRequireCR] = React.useState(true);
  const [allowAi, setAllowAi] = React.useState(true);
  const [maxVehicles, setMaxVehicles] = React.useState("5");
  const [maxVehiclesError, setMaxVehiclesError] = React.useState<string | undefined>(
    undefined,
  );
  const [savingSettings, setSavingSettings] = React.useState(false);

  // Role confirmation state
  const [pendingRoleChange, setPendingRoleChange] = React.useState<{
    user: DemoUser;
    nextRole: VeyroRole;
  } | null>(null);
  const [updatingRole, setUpdatingRole] = React.useState(false);

  // Reset confirmation
  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const workspace = await adminService.getOwnerGovernanceWorkspace();
      setData(workspace);
      setMaintenanceMode(workspace.platformSettings.maintenanceMode);
      setRequireCR(workspace.platformSettings.requireCommercialRegForPublish);
      setAllowAi(workspace.platformSettings.allowAiDiagnosticHandoff);
      setMaxVehicles(String(workspace.platformSettings.maxVehiclesPerDriver));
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

  const handleConfirmRoleChange = async () => {
    if (!pendingRoleChange) return;
    setUpdatingRole(true);
    try {
      await adminService.updatePrivilegedRole(
        pendingRoleChange.user.id,
        pendingRoleChange.nextRole,
      );
      await loadData();
      notify({
        tone: "success",
        title:
          locale === "ar" ? "تم تحديث صلاحية الحساب" : "Privileged role updated",
        description: `${pendingRoleChange.user.displayName[locale]} -> ${dict.roles[pendingRoleChange.nextRole].label}`,
      });
      setPendingRoleChange(null);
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
      setUpdatingRole(false);
    }
  };

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsedMax = Number(maxVehicles);
    const err = validateIntegerRange(
      parsedMax,
      1,
      20,
      locale,
      locale === "ar" ? "الحد الأقصى للمركبات" : "Max Vehicles per Driver",
    );
    setMaxVehiclesError(err);
    if (err) return;

    setSavingSettings(true);
    try {
      await adminService.updatePlatformSettings({
        maintenanceMode,
        requireCommercialRegForPublish: requireCR,
        allowAiDiagnosticHandoff: allowAi,
        maxVehiclesPerDriver: parsedMax,
      });
      await loadData();
      notify({
        tone: "success",
        title:
          locale === "ar"
            ? "تم حفظ إعدادات المالك"
            : "Owner platform settings saved",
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
      setSavingSettings(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await demoStoreService.resetDataset();
      await refreshAuth();
      await loadData();
      setResetOpen(false);
      notify({
        tone: "success",
        title: dict.auth.resetSuccessTitle,
      });
    } finally {
      setResetting(false);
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

  return (
    <div className="min-w-0 space-y-5">
      <AdminShellHeader
        locale={locale}
        title={dict.admin.governanceTitle}
        subtitle={dict.admin.governanceSubtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.governance },
        ]}
        actions={
          !apiMode ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-xl bg-[var(--bg-surface)] px-3 text-xs font-bold"
              onClick={() => setResetOpen(true)}
            >
              <RotateCcw className="size-3.5" />
              <span>{dict.auth.resetDemoButton}</span>
            </Button>
          ) : undefined
        }
      />

      {/* Privileged Role Assignments */}
      <Card className="overflow-hidden rounded-3xl">
        <CardHeader className="p-4 sm:p-5">
          <CardTitle>{dict.admin.rolesTableTitle}</CardTitle>
          <CardDescription>{dict.admin.rolesTableSubtitle}</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {/* Mobile Cards (Prevents 4th column Role Dropdown from clipping off-screen) */}
          <div className="divide-y divide-[var(--border-subtle)] md:hidden">
            {data.users.map((user) => {
              const isSelf = user.id === data.actor.id;
              const activeOwnersCount = data.users.filter(
                (u) => u.role === "owner" && u.active,
              ).length;
              const isLastActiveOwner =
                user.role === "owner" && user.active && activeOwnersCount <= 1;
              return (
                <div key={`mob-${user.id}`} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">
                        {user.displayName[locale]}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-muted)]">
                        <span dir="ltr" className="inline-block font-mono">
                          {user.handle}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{user.governorate[locale]}</span>
                      </p>
                    </div>
                    <StatusChip
                      tone={user.role === "owner" ? "warning" : "neutral"}
                    >
                      {dict.roles[user.role].label}
                    </StatusChip>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-[var(--text-muted)]">
                      {locale === "ar" ? "تغيير الدور" : "Reassign Role"}
                    </p>
                    <Select
                      value={user.role}
                      disabled={isSelf || isLastActiveOwner}
                      onValueChange={(nextRole) => {
                        if (nextRole !== user.role) {
                          setPendingRoleChange({
                            user,
                            nextRole: nextRole as VeyroRole,
                          });
                        }
                      }}
                    >
                      <SelectTrigger
                        aria-label={`${user.displayName[locale]} mobile`}
                        className="h-10 rounded-xl"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["driver", "provider", "admin", "owner"] as const).map(
                          (r) => (
                            <SelectItem key={r} value={r}>
                              {dict.roles[r].label}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{locale === "ar" ? "المستخدم" : "User"}</TableHead>
                  <TableHead>{locale === "ar" ? "المعرف" : "Handle"}</TableHead>
                  <TableHead>{locale === "ar" ? "الدور الحالي" : "Current Role"}</TableHead>
                  <TableHead>{locale === "ar" ? "تغيير الدور" : "Reassign Role"}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.users.map((user) => {
                  const isSelf = user.id === data.actor.id;
                  const activeOwnersCount = data.users.filter(
                    (u) => u.role === "owner" && u.active,
                  ).length;
                  const isLastActiveOwner =
                    user.role === "owner" && user.active && activeOwnersCount <= 1;
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="font-medium">
                          {user.displayName[locale]}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {user.governorate[locale]}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          dir="ltr"
                          className="inline-block font-mono text-xs text-[var(--text-muted)]"
                        >
                          {user.handle}
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusChip
                          tone={user.role === "owner" ? "warning" : "neutral"}
                        >
                          {dict.roles[user.role].label}
                        </StatusChip>
                      </TableCell>
                      <TableCell className="w-48">
                        <Select
                          value={user.role}
                          disabled={isSelf || isLastActiveOwner}
                          onValueChange={(nextRole) => {
                            if (nextRole !== user.role) {
                              setPendingRoleChange({
                                user,
                                nextRole: nextRole as VeyroRole,
                              });
                            }
                          }}
                        >
                          <SelectTrigger aria-label={user.displayName[locale]}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(["driver", "provider", "admin", "owner"] as const).map(
                              (r) => (
                                <SelectItem key={r} value={r}>
                                  {dict.roles[r].label}
                                </SelectItem>
                              ),
                            )}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Owner-Only Platform Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>{dict.admin.settingsTitle}</CardTitle>
          </div>
          <CardDescription>{dict.admin.settingsSubtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            noValidate
            className="space-y-4"
          >
            <div className="grid gap-3 md:grid-cols-3">
              <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--brand-primary)]"
                />
                <span>
                  <strong className="block font-semibold">
                    {locale === "ar" ? "وضع الصيانة للمنصة" : "Maintenance Mode"}
                  </strong>
                  <span className="text-xs text-[var(--text-muted)]">
                    {locale === "ar"
                      ? "تجميد العمليات غير الضرورية مؤقتاً."
                      : "Temporarily flag non-essential writes."}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireCR}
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

              <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAi}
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
                      : "Enable Stage 3 AI chatbot diagnostic payload handoff."}
                  </span>
                </span>
              </label>
            </div>

            <div className="max-w-xs">
              <FormField
                id="owner-max-vehicles"
                label={
                  locale === "ar"
                    ? "الحد الأقصى للمركبات لكل سائق"
                    : "Max Vehicles per Driver"
                }
                error={maxVehiclesError}
                required
              >
                <Input
                  id="owner-max-vehicles"
                  type="number"
                  min={1}
                  max={20}
                  value={maxVehicles}
                  onChange={(e) => setMaxVehicles(e.target.value)}
                  aria-invalid={Boolean(maxVehiclesError)}
                  aria-describedby={
                    maxVehiclesError ? "owner-max-vehicles-error" : undefined
                  }
                />
              </FormField>
            </div>

            <Button type="submit" disabled={savingSettings}>
              <Save className="size-4" />
              <span>{dict.admin.saveSettingsAction}</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        onOpenChange={(open) => {
          if (!open) setPendingRoleChange(null);
        }}
        title={
          locale === "ar" ? "تأكيد تغيير الدور الحساس" : "Confirm Privileged Role Change"
        }
        description={
          pendingRoleChange
            ? locale === "ar"
              ? `سيتم تغيير دور "${pendingRoleChange.user.displayName.ar}" إلى "${dict.roles[pendingRoleChange.nextRole].label}".`
              : `Reassign "${pendingRoleChange.user.displayName.en}" to "${dict.roles[pendingRoleChange.nextRole].label}".`
            : ""
        }
        confirmLabel={dict.common.confirm}
        cancelLabel={dict.common.cancel}
        isPending={updatingRole}
        onConfirm={handleConfirmRoleChange}
      />

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={dict.auth.resetConfirmTitle}
        description={dict.auth.resetConfirmDesc}
        confirmLabel={dict.auth.resetConfirmAction}
        cancelLabel={dict.common.cancel}
        destructive
        isPending={resetting}
        onConfirm={handleReset}
      />
    </div>
  );
}
