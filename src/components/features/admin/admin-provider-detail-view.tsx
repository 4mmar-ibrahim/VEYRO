"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  FileText,
  Info,
  PauseCircle,
  PlayCircle,
  UserCheck,
  Wrench,
} from "lucide-react";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
import {
  buildDetailHrefWithReturn,
  formatAdminTimestamp,
  resolveSafeBackHref,
  toneForOnboardingStatus,
  toneForServiceStatus,
} from "@/components/features/admin/admin-list-utils";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { hasPermission } from "@/lib/auth/permissions";
import { DataLayerError } from "@/lib/data/rules";
import {
  adminService,
  type AdminProviderDetailData,
} from "@/lib/data/services";
import type { Locale } from "@/types/veyro";

interface AdminProviderDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  providerId: string;
}

const TEXTAREA_CLASS =
  "flex min-h-[92px] w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-50";

export function AdminProviderDetailView({
  locale,
  dict,
  providerId,
}: AdminProviderDetailViewProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const backHref = resolveSafeBackHref(
    searchParams.get("from"),
    `/${locale}/admin/providers`,
    locale,
  );

  const [data, setData] = React.useState<AdminProviderDetailData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<{
    code?: string;
    message: string;
  } | null>(null);

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);
  const [actionBanner, setActionBanner] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await adminService.getProviderDetail(providerId);
      setData(result);
    } catch (err) {
      if (err instanceof DataLayerError) {
        setLoadError({
          code: err.code,
          message: err.localizedMessage[locale],
        });
      } else {
        setLoadError({
          message: dict.states.errorDesc,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale, providerId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (loadError?.code === "NOT_FOUND") {
    return (
      <NotFoundState
        title={dict.states.notFoundTitle}
        description={loadError.message}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
      />
    );
  }

  if (loadError || !data) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError?.message ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const {
    actor,
    profile,
    application,
    owner,
    services,
    categories,
    relatedAuditEvents,
  } = data;

  const isSuspended = Boolean(profile.suspended);
  const nextSuspendState = !isSuspended;
  const canModerate = hasPermission(actor.role, "admin:moderate_applications");
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const currentSearchString = searchParams.toString();

  const openConfirmModal = () => {
    setReasonError(null);
    setSubmitError(null);
    setConfirmOpen(true);
  };

  const handleConfirmSuspension = async () => {
    if (isPending) return;
    setReasonError(null);
    setSubmitError(null);

    const trimmed = reason.trim();
    if (nextSuspendState && !trimmed) {
      setReasonError(dict.admin.common.reasonRequired);
      return;
    }

    setIsPending(true);
    try {
      const updated = await adminService.setProviderSuspension(
        profile.id,
        nextSuspendState,
        reason,
        { expectedUpdatedAt: profile.updatedAt },
      );
      await loadData();
      setConfirmOpen(false);
      setReason("");
      const statusText = updated.suspended
        ? dict.admin.providers.statusSuspended
        : dict.admin.providers.statusActive;
      const msg = `${updated.workshopName[locale]} — ${statusText}`;
      setActionBanner(msg);
      notify({
        tone: "success",
        title: msg,
        description: updated.suspended
          ? undefined
          : dict.admin.providers.reactivationPolicyBanner,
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
      setIsPending(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={profile.workshopName[locale]}
        subtitle={dict.admin.providers.detailSubtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.providers, href: backHref },
          { label: dict.admin.providers.detailTitle },
        ]}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
        actions={
          <>
            <StatusChip tone={isSuspended ? "critical" : "healthy"}>
              {isSuspended
                ? dict.admin.providers.statusSuspended
                : dict.admin.providers.statusActive}
            </StatusChip>
            <StatusChip
              tone={toneForOnboardingStatus(profile.onboardingStatus)}
            >
              {dict.provider.onboardingStatusLabels[profile.onboardingStatus]}
            </StatusChip>
            {canModerate ? (
              <Button
                type="button"
                variant={isSuspended ? "primary" : "destructive"}
                size="sm"
                onClick={openConfirmModal}
              >
                {isSuspended ? (
                  <>
                    <PlayCircle className="size-4" />
                    <span>{dict.admin.providers.reactivateBtn}</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="size-4" />
                    <span>{dict.admin.providers.suspendBtn}</span>
                  </>
                )}
              </Button>
            ) : null}
          </>
        }
      />

      {actionBanner ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-3.5 text-sm text-[var(--status-healthy-text)]"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>{actionBanner}</span>
        </div>
      ) : null}

      {/* Explicit Reactivation Policy Banner */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 text-sm text-[var(--status-info-text)]"
      >
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>{dict.admin.providers.reactivationPolicyBanner}</span>
      </div>

      {/* Suspension Status Banner if suspended */}
      {isSuspended ? (
        <div
          role="alert"
          className="space-y-1 rounded-[var(--radius-lg)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-sm text-[var(--status-critical-text)]"
        >
          <p className="font-semibold">
            {dict.admin.providers.statusSuspended}
            {profile.suspendedAt
              ? ` · ${dict.admin.providers.suspendedSince}: ${formatAdminTimestamp(profile.suspendedAt, locale)}`
              : ""}
          </p>
          {profile.suspendedReason?.[locale] ? (
            <p>
              {dict.admin.providers.reasonLabel}:{" "}
              {profile.suspendedReason[locale]}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Workshop Profile & Related Links */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-[var(--brand-primary)]" />
              <span>{dict.admin.applications.sectionProfile}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.provider.onboarding.fields.workshopNameEn}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {profile.workshopName.en}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.provider.onboarding.fields.workshopNameAr}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {profile.workshopName.ar}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.colGovernorate}
                </p>
                <p className="mt-1 text-sm text-[var(--text-primary)]">
                  {profile.governorate[locale]}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.colBays}
                </p>
                <p className="mt-1 font-mono text-sm tabular-nums text-[var(--text-primary)]">
                  {profile.baysCount}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.colSubmitted}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 inline-block font-mono text-sm text-[var(--text-primary)]"
                >
                  {application?.commercialRegRef ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.applications.phoneLabel}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 inline-block font-mono text-sm text-[var(--text-primary)]"
                >
                  {profile.contactPhone || "—"}
                  {profile.contactExt ? ` (${profile.contactExt})` : ""}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.provider.onboarding.fields.addressSummaryEn}
                </p>
                <p className="mt-1 text-sm text-[var(--text-primary)]">
                  {profile.addressSummary[locale]}
                </p>
              </div>
              {profile.bio?.[locale] ? (
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.applications.bioLabel}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {profile.bio[locale]}
                  </p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Linked Records */}
        <Card>
          <CardHeader>
            <CardTitle>{dict.admin.applications.sectionContact}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)]">
                {dict.admin.applications.applicantLabel}
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {owner?.displayName[locale] ?? profile.ownerUserId}
              </p>
              {owner?.handle ? (
                <p
                  dir="ltr"
                  className="inline-block font-mono text-xs text-[var(--text-muted)]"
                >
                  {owner.handle.startsWith("@") ? owner.handle : `@${owner.handle}`}
                </p>
              ) : null}
            </div>

            <div>
              <p className="text-xs font-medium text-[var(--text-muted)]">
                {dict.admin.applications.whatsappLabel}
              </p>
              <p
                dir="ltr"
                className="mt-1 inline-block font-mono text-sm text-[var(--text-primary)]"
              >
                {profile.whatsappNumber || "—"}
              </p>
            </div>

            <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
              {application ? (
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link
                    href={buildDetailHrefWithReturn(
                      `/${locale}/admin/applications/${application.id}`,
                      pathname,
                      currentSearchString,
                    )}
                  >
                    <FileText className="size-4" />
                    <span>{dict.admin.providers.viewApplication}</span>
                  </Link>
                </Button>
              ) : null}

              {owner ? (
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link
                    href={buildDetailHrefWithReturn(
                      `/${locale}/admin/users/${owner.id}`,
                      pathname,
                      currentSearchString,
                    )}
                  >
                    <UserCheck className="size-4" />
                    <span>{dict.admin.providers.viewOwnerAccount}</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Linked Workshop Services */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wrench className="size-4 text-[var(--brand-primary)]" />
            <span>{dict.admin.providers.linkedServicesTitle}</span>
          </CardTitle>
          <CardDescription>
            {dict.admin.providers.totalServices}: {services.length}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {services.length === 0 ? (
            <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
              {dict.admin.providers.noServices}
            </p>
          ) : (
            <div className="space-y-2.5">
              {services.map((svc) => {
                const cat = categoryById.get(svc.categoryId);
                const moderationHref = buildDetailHrefWithReturn(
                  `/${locale}/admin/moderation/${svc.id}`,
                  pathname,
                  currentSearchString,
                );
                return (
                  <div
                    key={svc.id}
                    className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {svc.title[locale]}
                        </span>
                        <StatusChip tone={toneForServiceStatus(svc.status)}>
                          {dict.provider.statusLabels[svc.status]}
                        </StatusChip>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                        {cat ? <span>{cat.name[locale]}</span> : null}
                        <span className="font-mono font-semibold text-[var(--text-secondary)]">
                          {svc.priceEgp} {dict.common.egpUnit}
                        </span>
                        <span className="font-mono">
                          {svc.estimatedMinutes} {dict.common.minutesUnit}
                        </span>
                      </div>
                    </div>

                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="shrink-0 self-start sm:self-center"
                    >
                      <Link href={moderationHref}>
                        <span>{dict.common.viewDetails}</span>
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Related Audit Timeline */}
      <Card>
        <CardHeader>
          <CardTitle>{dict.admin.auditTitle}</CardTitle>
          <CardDescription>{dict.admin.auditSubtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          {relatedAuditEvents.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">
              {dict.admin.overview.emptyActivity}
            </p>
          ) : (
            <div className="space-y-2.5">
              {relatedAuditEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[var(--brand-primary)]">
                      {evt.action}
                    </span>
                    <div className="flex items-center gap-2">
                      <StatusChip tone="neutral" withDot={false}>
                        {dict.roles[evt.actorRole].label}
                      </StatusChip>
                      <span className="text-[var(--text-muted)]">
                        {formatAdminTimestamp(evt.createdAt, locale)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-primary)]">
                    {evt.summary[locale]}
                  </p>
                  {evt.metadata?.reason ? (
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {dict.admin.audit.reasonLabel}: {evt.metadata.reason}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Suspend / Reactivate Confirmation Dialog */}
      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (isPending) return;
          setConfirmOpen(open);
        }}
      >
        <DialogContent closeLabel={dict.common.close}>
          <DialogHeader>
            <DialogTitle>
              {nextSuspendState
                ? dict.admin.providers.suspendConfirmTitle
                : dict.admin.providers.reactivateConfirmTitle}
            </DialogTitle>
            <DialogDescription>
              {nextSuspendState
                ? dict.admin.providers.suspendConfirmDesc
                : dict.admin.providers.reactivateConfirmDesc}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-3">
            {submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            ) : null}

            <FormField
              id="provider-suspension-reason"
              label={dict.admin.providers.reasonLabel}
              required={nextSuspendState}
              error={reasonError ?? undefined}
            >
              <textarea
                id="provider-suspension-reason"
                value={reason}
                disabled={isPending}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError && e.target.value.trim()) {
                    setReasonError(null);
                  }
                }}
                placeholder={dict.admin.providers.reasonPlaceholder}
                className={TEXTAREA_CLASS}
              />
            </FormField>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setConfirmOpen(false)}
            >
              {dict.admin.common.cancelChanges}
            </Button>
            <Button
              type="button"
              variant={nextSuspendState ? "destructive" : "primary"}
              disabled={isPending}
              onClick={() => void handleConfirmSuspension()}
            >
              {nextSuspendState
                ? dict.admin.providers.suspendBtn
                : dict.admin.providers.reactivateBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
