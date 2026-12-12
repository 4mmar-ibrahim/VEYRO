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
  Clock,
  Cpu,
  FileSpreadsheet,
  Gauge,
  History,
  Info,
  Play,
  ShieldAlert,
  Thermometer,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { driverService, type DriverScanDetailData } from "@/lib/data/services";
import type { Locale } from "@/types/veyro";

interface DriverScanResultViewProps {
  locale: Locale;
  dict: AppDictionary;
  scanId: string;
}

export function DriverScanResultView({
  locale,
  dict,
  scanId,
}: DriverScanResultViewProps) {
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;
  const [detail, setDetail] = React.useState<DriverScanDetailData | null>(null);
  const [loading, setLoading] = React.useState(true);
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
        setErrorMessage(dict.states.errorDesc);
      }
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale, scanId]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (errorCode === "NOT_FOUND") {
    return (
      <EmptyState
        title={dict.driver.diagnostics.result.notFoundTitle}
        description={dict.driver.diagnostics.result.notFoundDesc}
        action={
          <Button asChild>
            <Link href={`/${locale}/driver/scans`}>
              {dict.driver.diagnostics.result.backToHistory}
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
        title={dict.driver.diagnostics.result.forbiddenTitle}
        description={dict.driver.diagnostics.result.forbiddenDesc}
        action={
          <Button asChild>
            <Link href={`/${locale}/driver/scans`}>
              {dict.driver.diagnostics.result.backToHistory}
            </Link>
          </Button>
        }
      />
    );
  }

  if (errorCode === "OTHER" || !detail) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={errorMessage ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadDetail()}
      />
    );
  }

  const { scan, vehicle, allowAiDiagnosticHandoff = true } = detail;
  const isAr = locale === "ar";
  const vehicleTitle = vehicle
    ? `${vehicle.makeModel} (${vehicle.year})`
    : scan.vehicleId;
  const rpmDisplay = scan.readings
    ? typeof scan.readings.rpm?.value === "number"
      ? `${scan.readings.rpm.value} ${scan.readings.rpm.unit}`
      : dict.driver.diagnostics.unavailableReading
    : typeof scan.rpm === "number"
      ? `${scan.rpm} rpm`
      : dict.driver.diagnostics.unavailableReading;
  const batteryDisplay = scan.readings
    ? typeof scan.readings.batteryVoltage?.value === "number"
      ? `${scan.readings.batteryVoltage.value.toFixed(1)} V`
      : dict.driver.diagnostics.unavailableReading
    : scan.batteryVoltage && scan.batteryVoltage !== "—"
      ? scan.batteryVoltage
      : dict.driver.diagnostics.unavailableReading;
  const coolantDisplay = scan.readings
    ? typeof scan.readings.coolantTempC?.value === "number"
      ? `${scan.readings.coolantTempC.value} ${scan.readings.coolantTempC.unit}`
      : dict.driver.diagnostics.unavailableReading
    : scan.coolantTempC > 0
      ? `${scan.coolantTempC} °C`
      : dict.driver.diagnostics.unavailableReading;

  return (
    <div className="space-y-4">
      {/* Slim Top Breadcrumb Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/${locale}/driver/scans`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
        >
          <BackIcon className="size-3.5 shrink-0" />
          <History className="size-3.5 shrink-0" />
          <span>{dict.driver.diagnostics.result.backToHistory}</span>
        </Link>

        <Link
          href={`/${locale}/driver/vehicles`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
        >
          <Car className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
          <span>{dict.driver.diagnostics.result.backToGarage}</span>
        </Link>
      </div>

      {/* Unified Scan Result Hero Card */}
      <div className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:p-7">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007bff] to-[#0056d6] text-white shadow-xs">
              <Car className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusChip tone={scan.status}>
                  {scan.statusLabel[locale]}
                </StatusChip>
                <StatusChip tone="neutral" withDot={false}>
                  {dict.driver.diagnostics.savedSnapshotBadge}
                </StatusChip>
                {scan.isSimulated ? (
                  <StatusChip tone="info" withDot={false}>
                    {dict.driver.diagnostics.simulatedTag}
                  </StatusChip>
                ) : null}
              </div>
              <h1 className="mt-1.5 truncate text-lg font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                {vehicleTitle}
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                  <Cpu className="size-3.5 text-[var(--brand-primary)]" />
                  <span>{scan.adapterName}</span>
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  <span>{scan.scannedAt[locale]}</span>
                </span>
              </p>
            </div>
          </div>

          {/* Clean Organized Action Buttons (Full primary CTA + 2 equal secondary buttons) */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {allowAiDiagnosticHandoff ? (
              <Button
                asChild
                size="sm"
                className="h-10 w-full rounded-xl px-4 text-xs font-bold shadow-[var(--shadow-sm)] sm:w-auto"
              >
                <Link
                  href={`/${locale}/driver/assistant?scanId=${scan.id}&vehicleId=${scan.vehicleId}`}
                >
                  <Bot className="size-4" />
                  <span>{dict.driver.diagnostics.result.askAi}</span>
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled
                className="h-10 w-full rounded-xl px-4 text-xs font-bold sm:w-auto"
              >
                <Bot className="size-4" />
                <span>{dict.driver.diagnostics.result.askAi}</span>
              </Button>
            )}

            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-10 flex-1 rounded-xl px-3 text-xs font-bold sm:flex-initial sm:px-3.5"
              >
                <Link href={`/${locale}/driver/reports/${scan.id}`}>
                  <FileSpreadsheet className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                  <span className="whitespace-nowrap">
                    {dict.driver.reports.viewReportAction}
                  </span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-10 shrink-0 rounded-xl px-3.5 text-xs font-bold"
              >
                <Link href={`/${locale}/driver/scans?vehicleId=${scan.vehicleId}`}>
                  <Play className="size-3.5 shrink-0 text-[var(--brand-primary)]" />
                  <span className="whitespace-nowrap">
                    {dict.driver.diagnostics.result.scanAgain}
                  </span>
                </Link>
              </Button>
            </div>
          </div>
        </div>

        {/* Compact Info Badges Strip (No raw ISO timestamps cluttering mobile top screen) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/75 pt-3 text-[11px] text-[var(--text-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--text-secondary)]">
              {dict.driver.diagnostics.result.sourceLabel}:
            </span>
            <span className="rounded-lg bg-[var(--bg-surface-muted)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
              {dict.driver.diagnostics.sourceLabels[scan.sourceType]}
            </span>
          </div>
          <span
            dir="ltr"
            title={scan.createdAtIso}
            className="rounded-lg bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)]"
          >
            {scan.id}
          </span>
        </div>
      </div>

      {!allowAiDiagnosticHandoff ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-xs font-medium text-[var(--status-warning-text)]"
        >
          <Info className="size-4 shrink-0" />
          <span>{dict.driver.diagnostics.result.askAiDisabledByAdmin}</span>
        </div>
      ) : null}

      {/* Recorded Telemetry & Recommendation (Front & Center) */}
      <Card className="rounded-3xl">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                <Activity className="size-4" />
              </span>
              <CardTitle className="text-base">
                {dict.driver.diagnostics.result.telemetryTitle}
              </CardTitle>
            </div>
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {isAr ? "لقطة القراءة" : "Snapshot"}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
              <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                {dict.driver.codesDetectedLabel}
              </p>
              <p className="mt-1 text-xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {scan.dtcCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                <Gauge className="size-3.5 text-[var(--brand-primary)]" />
                <span>RPM</span>
              </p>
              <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {rpmDisplay}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                <BatteryCharging className="size-3.5 text-emerald-500" />
                <span>{dict.driver.batteryLabel}</span>
              </p>
              <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {batteryDisplay}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                <Thermometer className="size-3.5 text-amber-500" />
                <span>{dict.driver.coolantLabel}</span>
              </p>
              <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {coolantDisplay}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--brand-soft-border)] bg-gradient-to-br from-[#eef6ff] to-[var(--bg-surface)] p-4 text-sm dark:from-blue-500/12 dark:to-slate-900">
            <p className="text-xs font-extrabold text-[var(--brand-primary)]">
              {dict.driver.recommendationLabel}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm">
              {scan.recommendation[locale]}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Diagnostic Codes & Sample Explanations */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {dict.driver.diagnostics.result.codesTitle}
          </h2>
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Info className="size-3.5" />
            <span>{dict.driver.diagnostics.result.sampleDisclaimer}</span>
          </div>
        </div>

        {scan.codes.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="size-5 text-[var(--status-healthy-dot)]" />}
            title={dict.driver.diagnostics.result.noCodesTitle}
            description={dict.driver.diagnostics.result.noCodesDesc}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {scan.codes.map((dtc) => (
              <Card key={dtc.code}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span dir="ltr" className="font-mono text-base font-bold">
                        {dtc.code}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {dtc.system[locale]}
                      </span>
                    </div>
                    <StatusChip tone={dtc.severity}>
                      {dict.driver.diagnostics.severityLabels[dtc.severity]}
                    </StatusChip>
                  </div>
                  <CardTitle className="text-sm font-medium text-[var(--text-primary)]">
                    {dtc.description[locale]}
                  </CardTitle>
                </CardHeader>
                {dtc.sampleExplanation ? (
                  <CardContent className="pt-0">
                    <p className="rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {dtc.sampleExplanation[locale]}
                    </p>
                  </CardContent>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
