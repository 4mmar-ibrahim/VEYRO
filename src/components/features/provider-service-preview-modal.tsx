"use client";

import * as React from "react";
import {
  Building2,
  Clock,
  Eye,
  Globe,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Tag,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import type {
  Locale,
  LocalizedText,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  StatusTone,
} from "@/types/veyro";

export interface ProviderServicePreviewData {
  title: LocalizedText;
  description: LocalizedText;
  categoryName: LocalizedText | null;
  priceEgp: number;
  estimatedMinutes: number;
  pricingNote?: LocalizedText;
  governorate?: LocalizedText;
  addressSummary?: LocalizedText;
  contactPhone?: string;
  whatsappNumber?: string;
  imageUrl?: string;
  workshopName: LocalizedText;
  status: ServiceLifecycleStatus | ServiceModerationStatus;
}

export interface ProviderServicePreviewModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  dict: AppDictionary;
  preview: ProviderServicePreviewData;
  liveApprovedPreview?: ProviderServicePreviewData | null;
}

function toneForPreviewStatus(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
): StatusTone {
  switch (status) {
    case "published":
    case "approved":
      return "healthy";
    case "pending_review":
      return "info";
    case "changes_requested":
      return "warning";
    case "suspended":
      return "critical";
    case "draft":
    case "unpublished":
    default:
      return "neutral";
  }
}

export function ProviderServicePreviewModal({
  open,
  onClose,
  locale,
  dict,
  preview,
  liveApprovedPreview = null,
}: ProviderServicePreviewModalProps) {
  const pm = dict.provider.previewModal;
  const rc = dict.provider.revisionClarity;
  const statusLabels = dict.provider.statusLabels;

  const [viewMode, setViewMode] = React.useState<"working" | "live">("working");
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setViewMode("working");
      setImgError(false);
    }
  }, [open, preview, liveApprovedPreview]);

  const showingLiveApproved = Boolean(liveApprovedPreview && viewMode === "live");
  const active =
    showingLiveApproved && liveApprovedPreview ? liveApprovedPreview : preview;

  React.useEffect(() => {
    setImgError(false);
  }, [active.imageUrl]);

  const isPublicLive =
    showingLiveApproved ||
    (!liveApprovedPreview &&
      (active.status === "published" || active.status === "approved"));

  const statusLabel =
    statusLabels[active.status as keyof typeof statusLabels] ?? active.status;

  const sanitizedPhone =
    active.contactPhone?.trim().replace(/[^\d+]/g, "") ?? "";
  const sanitizedWhatsapp =
    active.whatsappNumber?.trim().replace(/\D/g, "") ?? "";

  const hasLocation = Boolean(
    active.governorate?.[locale] || active.addressSummary?.[locale],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={pm.closePreview}
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <Eye className="size-4" />
            </span>
            <DialogTitle>{pm.title}</DialogTitle>
          </div>
          <DialogDescription>{pm.previewModeBanner}</DialogDescription>
        </DialogHeader>

        {/* Live vs Private Working Revision Toggle */}
        {liveApprovedPreview ? (
          <div className="mt-3 flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {pm.comparingLiveVsDraft}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={viewMode === "working" ? "primary" : "outline"}
                onClick={() => setViewMode("working")}
              >
                <Lock className="size-3.5" />
                <span>{pm.switchToDraftPreview}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === "live" ? "primary" : "outline"}
                onClick={() => setViewMode("live")}
              >
                <Globe className="size-3.5" />
                <span>{pm.switchToLivePreview}</span>
              </Button>
            </div>
          </div>
        ) : null}

        {/* Directory-style Listing Preview Card */}
        <div className="mt-4 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]">
          {/* Media Header */}
          <div className="relative h-44 w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
            {active.imageUrl && !imgError ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={active.imageUrl}
                alt={active.title[locale]}
                className="h-full w-full object-cover"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                <Wrench className="size-8 text-[var(--brand-primary)]" />
                <span className="text-xs font-medium">
                  {active.workshopName[locale]}
                </span>
              </div>
            )}

            <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {active.categoryName ? (
                  <StatusChip
                    tone="info"
                    withDot={false}
                    className="shadow-sm backdrop-blur-sm"
                  >
                    <Tag className="size-3" />
                    <span>{active.categoryName[locale]}</span>
                  </StatusChip>
                ) : null}
              </div>

              <StatusChip
                tone={isPublicLive ? "healthy" : "warning"}
                className="shadow-sm backdrop-blur-sm"
              >
                {isPublicLive ? (
                  <Sparkles className="size-3" />
                ) : (
                  <Lock className="size-3" />
                )}
                <span>{isPublicLive ? pm.approvedBadge : pm.draftBadge}</span>
              </StatusChip>
            </div>
          </div>

          {/* Listing Body */}
          <div className="space-y-4 p-5">
            {/* Visibility + Status Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip tone={toneForPreviewStatus(active.status)}>
                  {statusLabel}
                </StatusChip>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
                  {isPublicLive ? (
                    <>
                      <Globe className="size-3.5 text-[var(--status-healthy-text)]" />
                      <span>{rc.publicDirectoryLive}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="size-3.5 text-[var(--status-warning-text)]" />
                      <span>{rc.privateNotListed}</span>
                    </>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <Building2 className="size-3.5 text-[var(--brand-primary)]" />
                <span>{active.workshopName[locale]}</span>
              </div>
            </div>

            {/* Title & Description */}
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold leading-snug text-[var(--text-primary)]">
                {active.title[locale]}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {active.description[locale]}
              </p>
            </div>

            {/* Pricing & Duration Grid */}
            <div className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {pm.priceLabel}
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {`${active.priceEgp} ${dict.common.egpUnit}`}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {pm.durationLabel}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-base font-semibold tabular-nums text-[var(--text-primary)]">
                  <Clock className="size-4 text-[var(--brand-primary)]" />
                  <span>{`${active.estimatedMinutes} ${dict.common.minutesUnit}`}</span>
                </p>
              </div>
              {active.pricingNote?.[locale] ? (
                <div className="border-t border-[var(--border-subtle)] pt-2.5 sm:col-span-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    {active.pricingNote[locale]}
                  </p>
                </div>
              ) : null}
            </div>

            {/* Location */}
            {hasLocation ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-sm">
                <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {pm.locationLabel}
                  </p>
                  {active.governorate?.[locale] ? (
                    <p className="font-medium text-[var(--text-primary)]">
                      {active.governorate[locale]}
                    </p>
                  ) : null}
                  {active.addressSummary?.[locale] ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {active.addressSummary[locale]}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Direct Contact Preview */}
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {pm.directContactTitle}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {sanitizedPhone ? (
                  <Button asChild variant="primary" size="sm">
                    <a href={`tel:${sanitizedPhone}`}>
                      <Phone className="size-4" />
                      <span>{`${pm.callAction} · ${active.contactPhone}`}</span>
                    </a>
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" disabled>
                    <Phone className="size-4" />
                    <span>{dict.driver.services.noPhoneNotice}</span>
                  </Button>
                )}

                {sanitizedWhatsapp ? (
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={`https://wa.me/${sanitizedWhatsapp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="size-4 text-[var(--status-healthy-text)]" />
                      <span>{`${pm.whatsappAction} · ${active.whatsappNumber}`}</span>
                    </a>
                  </Button>
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">
                    {pm.noWhatsappNote}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {pm.closePreview}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
