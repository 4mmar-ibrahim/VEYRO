"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  Bot,
  Car,
  CheckCircle2,
  Download,
  FileText,
  Gauge,
  Info,
  Printer,
  ShieldAlert,
  Thermometer,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { driverService, type DriverScanDetailData } from "@/lib/data/services";
import type { Locale } from "@/types/veyro";
import { formatDistance } from "./driver-dashboard";

interface DriverReportDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  scanId: string;
}

/**
 * Generates and downloads a structured diagnostic JSON report file for an owned scan.
 */
export async function downloadScanReportJson(scanId: string): Promise<string> {
  const payload = await driverService.buildScanReportExport(scanId);
  const serialized = JSON.stringify(payload, null, 2);
  const filename = `veyro-report-${scanId}.json`;
  const blob = new Blob([serialized], {
    type: "application/json;charset=utf-8",
  });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return filename;
}

export function DriverReportDetailView({
  locale,
  dict,
  scanId,
}: DriverReportDetailViewProps) {
  const { notify } = useFeedback();
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  const [detail, setDetail] = React.useState<DriverScanDetailData | null>(null);
  const [generatedAtLabel, setGeneratedAtLabel] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [downloading, setDownloading] = React.useState(false);
  const [errorCode, setErrorCode] = React.useState<
    "NOT_FOUND" | "FORBIDDEN" | "OTHER" | null
  >(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const loadDetail = React.useCallback(async () => {
    setLoading(true);
    setErrorCode(null);
    setErrorMessage(null);
    try {
      const data = await driverService.getScanById(scanId);
      setDetail(data);
      setGeneratedAtLabel(new Date().toLocaleString(locale));
    } catch (err) {
      if (err instanceof DataLayerError) {
        setErrorCode(
          err.code === "NOT_FOUND" || err.code === "FORBIDDEN"
            ? err.code
            : "OTHER",
        );
        setErrorMessage(err.localizedMessage[locale]);
      } else {
        setErrorCode("OTHER");
        setErrorMessage(dict.driver.reports.errorDesc);
      }
    } finally {
      setLoading(false);
    }
  }, [dict.driver.reports.errorDesc, locale, scanId]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleDownloadJson = async () => {
    setDownloading(true);
    try {
      const filename = await downloadScanReportJson(scanId);
      notify({
        tone: "success",
        title: dict.driver.reports.jsonDownloadedToast,
        description: filename,
      });
    } catch (err) {
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description:
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : dict.driver.reports.errorDesc,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (errorCode === "NOT_FOUND") {
    return (
      <EmptyState
        icon={<FileText className="size-5" />}
        title={dict.driver.reports.notFoundTitle}
        description={dict.driver.reports.notFoundDesc}
        action={
          <Button asChild>
            <Link href={`/${locale}/driver/reports`}>
              {dict.driver.reports.backToReports}
            </Link>
          </Button>
        }
      />
    );
  }

  if (errorCode === "FORBIDDEN") {
    return (
      <EmptyState
        icon={<ShieldAlert className="size-5 text-[var(--status-warning-dot)]" />}
        title={dict.driver.reports.forbiddenTitle}
        description={dict.driver.reports.forbiddenDesc}
        action={
          <Button asChild>
            <Link href={`/${locale}/driver/reports`}>
              {dict.driver.reports.backToReports}
            </Link>
          </Button>
        }
      />
    );
  }

  if (errorCode === "OTHER" || !detail) {
    return (
      <ErrorState
        title={dict.driver.reports.errorTitle}
        description={errorMessage ?? dict.driver.reports.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadDetail()}
      />
    );
  }

  const {
    ownerUser,
    scan,
    vehicle,
    preferences,
    allowAiDiagnosticHandoff = true,
  } = detail;

  return (
    <div className="space-y-6">
      {/* Screen-only action bar hidden during print/PDF export */}
      <div
        data-print-hidden="true"
        className="print-hidden flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/driver/reports`}>
              <BackIcon className="size-3.5" />
              <span>{dict.driver.reports.backToReports}</span>
            </Link>
          </Button>
          <p className="text-xs text-[var(--text-muted)]">
            {dict.driver.reports.printHint}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/driver/scans/${scan.id}`}>
              <Activity className="size-3.5" />
              <span>{dict.driver.reports.inspectScanAction}</span>
            </Link>
          </Button>
          {allowAiDiagnosticHandoff ? (
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/${locale}/driver/assistant?scanId=${scan.id}&vehicleId=${scan.vehicleId}`}
              >
                <Bot className="size-3.5" />
                <span>{dict.driver.diagnostics.result.askAi}</span>
              </Link>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={downloading}
            onClick={() => void handleDownloadJson()}
          >
            <Download className="size-3.5" />
            <span>{dict.driver.reports.downloadJsonAction}</span>
          </Button>
          <Button type="button" size="sm" onClick={handlePrint}>
            <Printer className="size-3.5" />
            <span>{dict.driver.reports.printReportAction}</span>
          </Button>
        </div>
      </div>

      {/* Printable diagnostic report sheet */}
      <article className="printable-report space-y-6 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-start shadow-[var(--shadow-sm)] sm:p-8">
        {/* Report Header & Schema Metadata */}
        <section className="print-avoid-break border-b border-[var(--border-subtle)] pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-[var(--radius-sm)] bg-[var(--brand-soft)] px-2 py-0.5 text-xs font-bold tracking-wide text-[var(--brand-primary)]">
                  {dict.brand.name}
                </span>
                <StatusChip tone={scan.status}>
                  {scan.statusLabel[locale]}
                </StatusChip>
                {scan.isSimulated ? (
                  <StatusChip tone="info" withDot={false}>
                    {dict.driver.diagnostics.simulatedTag}
                  </StatusChip>
                ) : null}
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {dict.driver.reports.detailTitle}
              </h1>
              <p className="text-sm text-[var(--text-muted)]">
                {dict.driver.reports.detailSubtitle}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-xs sm:min-w-72">
              <div>
                <dt className="text-[var(--text-muted)]">
                  {dict.driver.reports.reportVersionLabel}
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                  1.0
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">
                  {dict.driver.reports.generatedByLabel}
                </dt>
                <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                  {ownerUser.displayName[locale]}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">
                  {dict.driver.reports.exportedAtLabel}
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--text-secondary)]">
                  {generatedAtLabel || scan.scannedAt[locale]}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">ID</dt>
                <dd
                  dir="ltr"
                  className="mt-0.5 inline-block font-mono text-[var(--text-secondary)]"
                >
                  {scan.id}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Vehicle Information */}
        <section className="print-avoid-break space-y-3">
          <div className="flex items-center gap-2">
            <Car className="size-4 text-[var(--brand-primary)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {dict.driver.reports.vehicleSectionTitle}
            </h2>
          </div>

          <dl className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                {dict.driver.reports.vehicleLabel}
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {vehicle
                  ? `${vehicle.makeModel} (${vehicle.year})`
                  : scan.vehicleId}
              </dd>
              {vehicle?.nickname || vehicle?.trim ? (
                <dd className="text-xs text-[var(--text-muted)]">
                  {[vehicle.nickname, vehicle.trim].filter(Boolean).join(" · ")}
                </dd>
              ) : null}
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                {dict.driver.reports.plateLabel}
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                {vehicle?.plateNumber ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                {dict.driver.reports.vinLabel}
              </dt>
              <dd
                dir="ltr"
                className="mt-0.5 inline-block font-mono text-xs text-[var(--text-primary)]"
              >
                {vehicle?.vinMasked ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                {dict.driver.reports.mileageLabel}
              </dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-[var(--text-primary)]">
                {vehicle
                  ? formatDistance(
                      vehicle.mileageKm,
                      preferences.distanceUnit,
                      locale,
                      dict,
                    )
                  : "—"}
              </dd>
              {vehicle?.fuelType ? (
                <dd className="text-xs text-[var(--text-muted)]">
                  {vehicle.fuelType[locale]}
                </dd>
              ) : null}
            </div>
          </dl>
        </section>

        {/* Scan Metadata, Recorded Readings & Recommendation */}
        <section className="print-avoid-break space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="size-4 text-[var(--brand-primary)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {dict.driver.reports.scanSectionTitle}
            </h2>
          </div>

          <dl className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                {dict.driver.reports.sourceLabel}
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {dict.driver.diagnostics.sourceLabels[scan.sourceType]}
              </dd>
              <dd className="text-xs text-[var(--text-muted)]">
                {scan.adapterName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                {dict.driver.reports.dateLabel}
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {scan.scannedAt[locale]}
              </dd>
              <dd className="font-mono text-xs text-[var(--text-muted)]">
                {scan.createdAtIso}
              </dd>
            </div>
          </dl>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {dict.driver.reports.telemetrySectionTitle}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <p className="text-xs text-[var(--text-muted)]">
                  {dict.driver.reports.findingsCountLabel}
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[var(--text-primary)]">
                  {scan.dtcCount}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                  <Gauge className="size-3.5" />
                  <span>RPM</span>
                </p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--text-primary)]">
                  {scan.readings
                    ? typeof scan.readings.rpm?.value === "number"
                      ? `${scan.readings.rpm.value} ${scan.readings.rpm.unit}`
                      : dict.driver.diagnostics.unavailableReading
                    : typeof scan.rpm === "number"
                      ? `${scan.rpm} rpm`
                      : dict.driver.diagnostics.unavailableReading}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                  <BatteryCharging className="size-3.5" />
                  <span>{dict.driver.batteryLabel}</span>
                </p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--text-primary)]">
                  {scan.readings
                    ? typeof scan.readings.batteryVoltage?.value === "number"
                      ? `${scan.readings.batteryVoltage.value.toFixed(1)} V`
                      : dict.driver.diagnostics.unavailableReading
                    : scan.batteryVoltage && scan.batteryVoltage !== "—"
                      ? scan.batteryVoltage
                      : dict.driver.diagnostics.unavailableReading}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                  <Thermometer className="size-3.5" />
                  <span>{dict.driver.coolantLabel}</span>
                </p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--text-primary)]">
                  {scan.readings
                    ? typeof scan.readings.coolantTempC?.value === "number"
                      ? `${scan.readings.coolantTempC.value} ${scan.readings.coolantTempC.unit}`
                      : dict.driver.diagnostics.unavailableReading
                    : scan.coolantTempC > 0
                      ? `${scan.coolantTempC} °C`
                      : dict.driver.diagnostics.unavailableReading}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] p-4 text-sm">
            <p className="text-xs font-semibold text-[var(--brand-primary)]">
              {dict.driver.reports.recommendationLabel}
            </p>
            <p className="mt-1 leading-relaxed text-[var(--text-primary)]">
              {scan.recommendation[locale]}
            </p>
          </div>
        </section>

        {/* Diagnostic Findings & Sample Explanations */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {dict.driver.reports.findingsSectionTitle}
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {`${scan.codes.length} ${dict.common.dtcUnit}`}
            </span>
          </div>

          {scan.codes.length === 0 ? (
            <div className="print-avoid-break flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-4 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--status-healthy-dot)]" />
              <div>
                <p className="font-semibold text-[var(--text-primary)]">
                  {dict.driver.reports.noFindingsTitle}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {dict.driver.reports.noFindingsDesc}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {scan.codes.map((dtc) => (
                <div
                  key={dtc.code}
                  className="print-avoid-break rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        dir="ltr"
                        className="font-mono text-base font-bold text-[var(--text-primary)]"
                      >
                        {dtc.code}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {dtc.system[locale]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--text-muted)]">
                        {dict.driver.reports.severityLabel}:
                      </span>
                      <StatusChip tone={dtc.severity}>
                        {dict.driver.diagnostics.severityLabels[dtc.severity]}
                      </StatusChip>
                    </div>
                  </div>
                  <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                    {dtc.description[locale]}
                  </p>
                  {dtc.sampleExplanation ? (
                    <p className="mt-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {dtc.sampleExplanation[locale]}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Educational & Demo Disclaimer */}
        <section className="print-avoid-break border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-start gap-2 text-xs text-[var(--text-muted)]">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <div>
              <p className="font-semibold text-[var(--text-secondary)]">
                {dict.driver.reports.disclaimerLabel}
              </p>
              <p className="mt-0.5 leading-relaxed">
                {dict.driver.diagnostics.result.sampleDisclaimer}
              </p>
            </div>
          </div>
        </section>
      </article>
    </div>
  );
}
