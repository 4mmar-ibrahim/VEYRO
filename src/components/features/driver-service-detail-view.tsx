"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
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
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import {
  publicServicesService,
  type PublicServiceListing,
} from "@/lib/data/services";
import type { Locale } from "@/types/veyro";

interface DriverServiceDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  serviceId: string;
}

export function DriverServiceDetailView({
  locale,
  dict,
  serviceId,
}: DriverServiceDetailViewProps) {
  const servicesDict = dict.driver.services;
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  const [listing, setListing] = React.useState<PublicServiceListing | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [errorCode, setErrorCode] = React.useState<"NOT_FOUND" | "OTHER" | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const loadDetail = React.useCallback(async () => {
    setLoading(true);
    setErrorCode(null);
    setErrorMessage(null);
    try {
      const data = await publicServicesService.getPublishedServiceById(serviceId);
      setListing(data);
    } catch (err) {
      if (err instanceof DataLayerError && err.code === "NOT_FOUND") {
        setErrorCode("NOT_FOUND");
        setErrorMessage(err.localizedMessage[locale]);
      } else {
        setErrorCode("OTHER");
        setErrorMessage(servicesDict.errorDesc);
      }
    } finally {
      setLoading(false);
    }
  }, [locale, serviceId, servicesDict.errorDesc]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (errorCode === "NOT_FOUND") {
    return (
      <NotFoundState
        code="404"
        title={servicesDict.notFoundTitle}
        description={servicesDict.notFoundDesc}
        backHref={`/${locale}/driver/workshops`}
        backLabel={servicesDict.backToDirectory}
      />
    );
  }

  if (errorCode === "OTHER" || !listing) {
    return (
      <ErrorState
        title={servicesDict.errorTitle}
        description={errorMessage ?? servicesDict.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadDetail()}
      />
    );
  }

  const { providerProfile, approvedRevision, category, service } = listing;
  const showContactButtons = listing.directoryShowContactButtons !== false;
  const sanitizedPhone =
    providerProfile.contactPhone?.trim().replace(/[^\d+]/g, "") ?? "";
  const sanitizedWhatsapp =
    providerProfile.whatsappNumber?.trim().replace(/\D/g, "") ?? "";

  const formattedRevisionDate = approvedRevision
    ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
        dateStyle: "medium",
      }).format(new Date(approvedRevision.createdAt))
    : null;

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm">
          <Link href={`/${locale}/driver/workshops`}>
            <BackIcon className="size-4" />
            <span>{servicesDict.backToDirectory}</span>
          </Link>
        </Button>
        <Button asChild size="sm">
          <Link href={"/" + locale + "/driver/bookings/new?serviceId=" + encodeURIComponent(listing.id)}>
            {locale === "ar" ? "احجز الخدمة" : "Book service"}
          </Link>
        </Button>
      </div>

      {/* Hero Service Card */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {category ? (
                <StatusChip tone="info" withDot={false}>
                  {category.name[locale]}
                </StatusChip>
              ) : null}
              <StatusChip tone="healthy">
                <Sparkles className="size-3" />
                <span>
                  {servicesDict.approvedRevisionBadge}
                  {approvedRevision ? ` v${approvedRevision.version}` : ""}
                </span>
              </StatusChip>
              <StatusChip tone="healthy">
                <ShieldCheck className="size-3" />
                <span>{servicesDict.verifiedContactBadge}</span>
              </StatusChip>
            </div>

            <div className="text-end">
              <p className="text-xs text-[var(--text-muted)]">
                {servicesDict.priceLabel}
              </p>
              <p className="text-2xl font-bold text-[var(--brand-primary)] tabular-nums">
                {listing.priceEgpSnapshot} {dict.common.egpUnit}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <CardTitle className="text-xl sm:text-2xl">
              {listing.titleSnapshot[locale]}
            </CardTitle>
            <CardDescription className="text-sm">
              {service.description[locale]}
            </CardDescription>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Approved Revision Details */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wrench className="size-4 text-[var(--brand-primary)]" />
              <span>{servicesDict.serviceOverviewTitle}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <dt className="text-xs text-[var(--text-muted)]">
                  {servicesDict.priceLabel}
                </dt>
                <dd className="mt-1 text-base font-semibold text-[var(--text-primary)] tabular-nums">
                  {listing.priceEgpSnapshot} {dict.common.egpUnit}
                </dd>
              </div>

              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <dt className="text-xs text-[var(--text-muted)]">
                  {servicesDict.durationLabel}
                </dt>
                <dd className="mt-1 flex items-center gap-1.5 text-base font-semibold text-[var(--text-primary)] tabular-nums">
                  <Clock className="size-4 text-[var(--brand-primary)]" />
                  <span>
                    {service.estimatedMinutes} {dict.common.minutesUnit}
                  </span>
                </dd>
              </div>

              {approvedRevision ? (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:col-span-2">
                  <dt className="text-xs text-[var(--text-muted)]">
                    {servicesDict.revisionLabel}
                  </dt>
                  <dd className="mt-1 space-y-1">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {servicesDict.approvedRevisionBadge} v
                      {approvedRevision.version}
                      {formattedRevisionDate ? ` · ${formattedRevisionDate}` : ""}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {approvedRevision.changeNote[locale]}
                    </p>
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="rounded-[var(--radius-md)] border border-[var(--brand-soft-border)] bg-[var(--brand-soft)]/40 p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {servicesDict.publishedOnlyNotice}
            </div>
          </CardContent>
        </Card>

        {/* Workshop Profile & Verified Contact */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-[var(--brand-primary)]" />
              <span>{servicesDict.workshopProfileTitle}</span>
            </CardTitle>
            <CardDescription>
              {providerProfile.workshopName[locale]}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="text-[var(--text-muted)]">
                  {servicesDict.governorateLabel}
                </dt>
                <dd className="text-end font-medium text-[var(--text-primary)]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5 text-[var(--brand-primary)]" />
                    {providerProfile.governorate[locale]}
                  </span>
                  {providerProfile.mapRegion ? (
                    <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                      {servicesDict.regions[providerProfile.mapRegion]}
                    </span>
                  ) : null}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="shrink-0 text-[var(--text-muted)]">
                  {servicesDict.addressLabel}
                </dt>
                <dd className="text-end font-medium text-[var(--text-primary)]">
                  {providerProfile.addressSummary[locale]}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="text-[var(--text-muted)]">
                  {servicesDict.baysLabel}
                </dt>
                <dd className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {providerProfile.baysCount}
                </dd>
              </div>
            </dl>

            {/* Verified Contact Section */}
            <div className="space-y-3 pt-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {servicesDict.contactSectionTitle}
              </h3>

              {!showContactButtons ? (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3 text-xs leading-relaxed text-[var(--status-info-text)]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {locale === "ar"
                      ? "تم إخفاء أزرار الاتصال والواتساب المباشرة للمراكز مؤقتاً وفق إعدادات المنصة."
                      : "Direct workshop Call and WhatsApp actions are temporarily hidden by platform settings."}
                  </span>
                </div>
              ) : (
                <>
                  {sanitizedPhone ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                      <div>
                        <p className="text-xs text-[var(--text-muted)]">
                          {servicesDict.phoneLabel}
                        </p>
                        <p
                          dir="ltr"
                          className="text-sm font-semibold text-[var(--text-primary)] tabular-nums"
                        >
                          {providerProfile.contactPhone}
                        </p>
                      </div>
                      <Button asChild size="sm">
                        <a href={`tel:${sanitizedPhone}`}>
                          <Phone className="size-3.5" />
                          <span>{servicesDict.callAction}</span>
                        </a>
                      </Button>
                    </div>
                  ) : (
                    <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--text-muted)]">
                      {servicesDict.noPhoneNotice}
                    </p>
                  )}

                  {sanitizedWhatsapp ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                      <div>
                        <p className="text-xs text-[var(--text-muted)]">
                          {servicesDict.whatsappLabel}
                        </p>
                        <p
                          dir="ltr"
                          className="text-sm font-semibold text-[var(--text-primary)] tabular-nums"
                        >
                          {providerProfile.whatsappNumber}
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={`https://wa.me/${sanitizedWhatsapp}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-3.5" />
                          <span>{servicesDict.whatsappAction}</span>
                        </a>
                      </Button>
                    </div>
                  ) : (
                    <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--text-muted)]">
                      {servicesDict.noWhatsappNotice}
                    </p>
                  )}
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
