"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  Crown,
  FileText,
  History,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
} from "lucide-react";
import {
  formatAdminTimestamp,
  resolveSafeBackHref,
  toneForOnboardingStatus,
} from "@/components/features/admin/admin-list-utils";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
import {
  ErrorState,
  LoadingState,
  NotFoundState,
} from "@/components/shared/states";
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
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { adminService, type AdminUserDetailData } from "@/lib/data/services";
import type { Locale, StatusTone, VeyroRole } from "@/types/veyro";

interface AdminUserDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  userId: string;
}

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

export function AdminUserDetailView({
  locale,
  dict,
  userId,
}: AdminUserDetailViewProps) {
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const [loading, setLoading] = React.useState(true);
  const [notFoundError, setNotFoundError] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<AdminUserDetailData | null>(null);

  const [statusReason, setStatusReason] = React.useState("");
  const [statusReasonError, setStatusReasonError] = React.useState<
    string | undefined
  >(undefined);
  const [statusDialogMode, setStatusDialogMode] = React.useState<
    "suspend" | "reactivate" | null
  >(null);
  const [updatingStatus, setUpdatingStatus] = React.useState(false);

  const [pendingRole, setPendingRole] = React.useState<VeyroRole | null>(null);
  const [updatingRole, setUpdatingRole] = React.useState(false);

  const [mutationError, setMutationError] = React.useState<string | null>(null);

  const backHref = resolveSafeBackHref(
    searchParams.get("from"),
    `/${locale}/admin/users`,
    locale,
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setNotFoundError(null);
    setLoadError(null);
    try {
      const data = await adminService.getUserDetail(userId);
      setDetail(data);
      setMutationError(null);
    } catch (err) {
      if (err instanceof DataLayerError && err.code === "NOT_FOUND") {
        setNotFoundError(err.localizedMessage[locale]);
      } else {
        setLoadError(
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : dict.states.errorDesc,
        );
      }
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale, userId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenStatusConfirm = (mode: "suspend" | "reactivate") => {
    setMutationError(null);
    if (mode === "suspend" && !statusReason.trim()) {
      setStatusReasonError(dict.admin.common.reasonRequired);
      return;
    }
    setStatusReasonError(undefined);
    setStatusDialogMode(mode);
  };

  const handleConfirmStatusChange = async () => {
    if (!detail || !statusDialogMode || updatingStatus) return;
    const nextActive = statusDialogMode === "reactivate";
    setUpdatingStatus(true);
    setMutationError(null);
    try {
      await adminService.setUserActiveStatus(
        detail.user.id,
        nextActive,
        statusReason,
      );
      setStatusDialogMode(null);
      setStatusReason("");
      notify({
        tone: "success",
        title: nextActive
          ? locale === "ar"
            ? "تمت إعادة تفعيل الحساب"
            : "Account reactivated"
          : locale === "ar"
            ? "تم إيقاف الحساب"
            : "Account suspended",
      });
      await loadData();
    } catch (err) {
      setStatusDialogMode(null);
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setMutationError(message);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!detail || !pendingRole || updatingRole) return;
    setUpdatingRole(true);
    setMutationError(null);
    try {
      await adminService.updatePrivilegedRole(detail.user.id, pendingRole);
      setPendingRole(null);
      notify({
        tone: "success",
        title:
          locale === "ar"
            ? "تم تحديث الدور بنجاح"
            : "Account role updated",
        description: `${detail.user.displayName[locale]} -> ${dict.roles[pendingRole].label}`,
      });
      await loadData();
    } catch (err) {
      setPendingRole(null);
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setMutationError(message);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setUpdatingRole(false);
    }
  };

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (notFoundError) {
    return (
      <NotFoundState
        code={dict.states.notFoundCode}
        title={
          locale === "ar" ? "حساب المستخدم غير موجود" : "User Account Not Found"
        }
        description={notFoundError}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
      />
    );
  }

  if (loadError || !detail) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const {
    actor,
    user,
    providerProfile,
    providerApplication,
    activeOwnersCount,
    relatedAuditEvents,
  } = detail;

  const isSelf = user.id === actor.id;
  const isActorOwner = actor.role === "owner";
  const isTargetPrivileged = user.role === "admin" || user.role === "owner";
  const isLastActiveOwner =
    user.role === "owner" && user.active && activeOwnersCount <= 1;

  const canManageStatus =
    !isSelf &&
    !isLastActiveOwner &&
    (!isTargetPrivileged || isActorOwner);

  const canReassignRole = isActorOwner && !isSelf && !isLastActiveOwner;

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={user.displayName[locale]}
        subtitle={dict.admin.users.detailSubtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.users, href: `/${locale}/admin/users` },
          { label: user.displayName[locale] },
        ]}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
      />

      {/* Privacy Boundary Banner */}
      <div className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 text-xs font-medium text-[var(--status-info-text)]">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <span>{dict.admin.users.privacyNotice}</span>
      </div>

      {mutationError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3.5 text-sm text-[var(--status-critical-text)]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{mutationError}</span>
        </div>
      ) : null}

      {/* Account Metadata & Linked Provider */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-sm font-bold text-[var(--brand-primary)]">
                  {user.avatarInitials}
                </span>
                <div>
                  <CardTitle>{user.displayName[locale]}</CardTitle>
                  <CardDescription
                    dir="ltr"
                    className="inline-block font-mono text-xs"
                  >
                    {`${user.handle} · ${user.id}`}
                  </CardDescription>
                </div>
              </div>
              <StatusChip tone={user.active ? "healthy" : "critical"}>
                {user.active
                  ? dict.admin.users.statusActive
                  : dict.admin.users.statusSuspended}
              </StatusChip>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {locale === "ar" ? "الدور المعين" : "Assigned Role"}
                </span>
                <StatusChip tone={toneForRole(user.role)}>
                  {dict.roles[user.role].label}
                </StatusChip>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {dict.admin.colGovernorate}
                </span>
                <span className="font-medium text-[var(--text-primary)]">
                  {user.governorate[locale]}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {locale === "ar" ? "الاسم (EN / AR)" : "Names (EN / AR)"}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  {`${user.displayName.en} · ${user.displayName.ar}`}
                </span>
              </div>
            </div>

            {!user.active ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]">
                <p className="font-semibold">
                  {`${dict.admin.providers.suspendedSince}: ${formatAdminTimestamp(user.suspendedAt, locale)}`}
                </p>
                {user.suspendedReason ? (
                  <p className="mt-1">{user.suspendedReason[locale]}</p>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Linked Provider Profile / Application */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-[var(--brand-primary)]" />
              <CardTitle>
                {locale === "ar"
                  ? "الارتباط بملف مقدم الخدمة"
                  : "Linked Provider Records"}
              </CardTitle>
            </div>
            <CardDescription>
              {locale === "ar"
                ? "روابط ملف المركز وطلب الانضمام إن وجدت لهذا الحساب."
                : "Links to associated workshop profile and onboarding application if applicable."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {providerProfile ? (
              <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {providerProfile.workshopName[locale]}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {providerProfile.governorate[locale]}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusChip
                      tone={toneForOnboardingStatus(
                        providerProfile.onboardingStatus,
                      )}
                    >
                      {
                        dict.provider.onboardingStatusLabels[
                          providerProfile.onboardingStatus
                        ]
                      }
                    </StatusChip>
                    {providerProfile.suspended ? (
                      <StatusChip tone="critical">
                        {dict.admin.providers.statusSuspended}
                      </StatusChip>
                    ) : null}
                  </div>
                </div>

                {providerApplication ? (
                  <p className="font-mono text-xs text-[var(--text-muted)]">
                    <span>{dict.admin.colSubmitted}: </span>
                    <span dir="ltr" className="inline-block">
                      {providerApplication.commercialRegRef}
                    </span>
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/${locale}/admin/providers/${encodeURIComponent(providerProfile.id)}`}
                    >
                      <Building2 className="size-3.5" />
                      <span>
                        {locale === "ar"
                          ? "عرض ملف المركز"
                          : "Open Provider Profile"}
                      </span>
                    </Link>
                  </Button>
                  {providerApplication ? (
                    <Button asChild size="sm" variant="ghost">
                      <Link
                        href={`/${locale}/admin/applications/${encodeURIComponent(providerApplication.id)}`}
                      >
                        <FileText className="size-3.5" />
                        <span>{dict.admin.providers.viewApplication}</span>
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                {locale === "ar"
                  ? "لا يوجد ملف مركز صيانة مرتبط بهذا الحساب."
                  : "No Provider workshop profile is linked to this account."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Operational Status & Role Governance */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Suspend / Reactivate Account */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-[var(--brand-primary)]" />
                <CardTitle>
                  {locale === "ar"
                    ? "الحالة التشغيلية للحساب"
                    : "Account Access Control"}
                </CardTitle>
              </div>
              <StatusChip tone="neutral" withDot={false}>
                {isTargetPrivileged
                  ? dict.admin.common.ownerOnlyBadge
                  : dict.admin.common.adminOrOwnerBadge}
              </StatusChip>
            </div>
            <CardDescription>
              {user.active
                ? dict.admin.users.suspendUserDesc
                : dict.admin.users.reactivateUserDesc}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isSelf ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs font-medium text-[var(--status-warning-text)]">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                <span>{dict.admin.users.selfProtectionNote}</span>
              </div>
            ) : isTargetPrivileged && !isActorOwner ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs font-medium text-[var(--status-warning-text)]">
                <Lock className="mt-0.5 size-4 shrink-0" />
                <span>{dict.admin.users.adminBoundaryNote}</span>
              </div>
            ) : isLastActiveOwner ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs font-medium text-[var(--status-warning-text)]">
                <Crown className="mt-0.5 size-4 shrink-0" />
                <span>{dict.admin.users.lastOwnerNote}</span>
              </div>
            ) : null}

            {canManageStatus ? (
              <>
                <FormField
                  id="user-status-reason"
                  label={dict.admin.providers.reasonLabel}
                  required={user.active}
                  error={statusReasonError}
                >
                  <Input
                    id="user-status-reason"
                    value={statusReason}
                    disabled={updatingStatus}
                    onChange={(e) => {
                      setStatusReason(e.target.value);
                      if (statusReasonError) setStatusReasonError(undefined);
                    }}
                    placeholder={dict.admin.providers.reasonPlaceholder}
                    aria-invalid={Boolean(statusReasonError)}
                    aria-describedby={
                      statusReasonError ? "user-status-reason-error" : undefined
                    }
                  />
                </FormField>

                <div>
                  {user.active ? (
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={updatingStatus}
                      onClick={() => handleOpenStatusConfirm("suspend")}
                    >
                      <UserX className="size-4" />
                      <span>{dict.admin.users.suspendUserBtn}</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={updatingStatus}
                      onClick={() => handleOpenStatusConfirm("reactivate")}
                    >
                      <UserCheck className="size-4" />
                      <span>{dict.admin.users.reactivateUserBtn}</span>
                    </Button>
                  )}
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>

        {/* Privileged Role Reassignment (Owner Only) */}
        {isActorOwner ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="size-4 text-[var(--status-warning-dot)]" />
                  <CardTitle>{dict.admin.users.roleSectionTitle}</CardTitle>
                </div>
                <StatusChip tone="warning" withDot={false}>
                  {dict.admin.common.ownerOnlyBadge}
                </StatusChip>
              </div>
              <CardDescription>
                {dict.admin.rolesTableSubtitle}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isSelf ? (
                <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs font-medium text-[var(--status-warning-text)]">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                  <span>{dict.admin.users.selfProtectionNote}</span>
                </div>
              ) : isLastActiveOwner ? (
                <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs font-medium text-[var(--status-warning-text)]">
                  <Crown className="mt-0.5 size-4 shrink-0" />
                  <span>{dict.admin.users.lastOwnerNote}</span>
                </div>
              ) : canReassignRole ? (
                <FormField
                  id="user-role-select"
                  label={locale === "ar" ? "تعيين الدور" : "Reassign Role"}
                >
                  <Select
                    value={user.role}
                    disabled={updatingRole}
                    onValueChange={(nextRole) => {
                      if (nextRole !== user.role) {
                        setPendingRole(nextRole as VeyroRole);
                      }
                    }}
                  >
                    <SelectTrigger
                      id="user-role-select"
                      aria-label={dict.admin.users.roleSectionTitle}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["driver", "provider", "admin", "owner"] as const).map(
                        (role) => (
                          <SelectItem key={role} value={role}>
                            {dict.roles[role].label}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </FormField>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="size-4 text-[var(--text-muted)]" />
                  <CardTitle>{dict.admin.users.roleSectionTitle}</CardTitle>
                </div>
                <StatusChip tone="neutral" withDot={false}>
                  {dict.admin.common.ownerOnlyBadge}
                </StatusChip>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-[var(--text-muted)]">
                {dict.admin.users.adminBoundaryNote}
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Role & Status Audit Events */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>{dict.admin.audit.title}</CardTitle>
          </div>
          <CardDescription>
            {locale === "ar"
              ? "أحداث تغيير الدور والحالة التشغيلية المسجلة لهذا الحساب."
              : "Recorded role and account status audit events for this user."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {relatedAuditEvents.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">
              {dict.admin.overview.emptyActivity}
            </p>
          ) : (
            relatedAuditEvents.map((evt) => (
              <div
                key={evt.id}
                className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--brand-primary)]">
                      {evt.action}
                    </span>
                    <StatusChip tone="neutral" withDot={false}>
                      {dict.roles[evt.actorRole].label}
                    </StatusChip>
                  </div>
                  <span className="text-[var(--text-muted)]">
                    {formatAdminTimestamp(evt.createdAt, locale)}
                  </span>
                </div>
                <p className="text-sm text-[var(--text-primary)]">
                  {evt.summary[locale]}
                </p>
                {evt.metadata?.reason ? (
                  <p className="text-[var(--text-secondary)]">
                    {`${dict.admin.audit.reasonLabel}: ${evt.metadata.reason}`}
                  </p>
                ) : null}
                {evt.metadata?.previousValue || evt.metadata?.nextValue ? (
                  <p className="font-mono text-[var(--text-muted)]">
                    {`${dict.admin.audit.transitionLabel}: ${evt.metadata.previousValue ?? "—"} -> ${evt.metadata.nextValue ?? "—"}`}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Confirm Suspend / Reactivate */}
      <ConfirmDialog
        open={Boolean(statusDialogMode)}
        onOpenChange={(open) => {
          if (!open && !updatingStatus) setStatusDialogMode(null);
        }}
        title={
          statusDialogMode === "suspend"
            ? dict.admin.users.suspendUserTitle
            : dict.admin.users.reactivateUserTitle
        }
        description={
          statusDialogMode === "suspend"
            ? `${dict.admin.users.suspendUserDesc} (${statusReason.trim()})`
            : dict.admin.users.reactivateUserDesc
        }
        confirmLabel={
          statusDialogMode === "suspend"
            ? dict.admin.users.suspendUserBtn
            : dict.admin.users.reactivateUserBtn
        }
        cancelLabel={dict.common.cancel}
        destructive={statusDialogMode === "suspend"}
        isPending={updatingStatus}
        onConfirm={handleConfirmStatusChange}
      />

      {/* Confirm Privileged Role Reassignment */}
      <ConfirmDialog
        open={Boolean(pendingRole)}
        onOpenChange={(open) => {
          if (!open && !updatingRole) setPendingRole(null);
        }}
        title={dict.admin.users.roleUpdateConfirmTitle}
        description={
          pendingRole
            ? dict.admin.users.roleUpdateConfirmDesc
                .replace("{name}", user.displayName[locale])
                .replace("{role}", dict.roles[pendingRole].label)
            : ""
        }
        confirmLabel={dict.common.confirm}
        cancelLabel={dict.common.cancel}
        isPending={updatingRole}
        onConfirm={handleConfirmRoleChange}
      />
    </div>
  );
}
