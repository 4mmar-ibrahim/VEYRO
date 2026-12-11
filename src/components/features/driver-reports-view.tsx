"use client";

import * as React from "react";
import Link from "next/link";
import {
  Car,
  Download,
  FileText,
  Info,
  Play,
  Plus,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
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
import {
  driverService,
  type DriverEligibleReportsData,
  type DriverWorkspaceData,
} from "@/lib/data/services";
import type { Locale } from "@/types/veyro";
import { downloadScanReportJson } from "./driver-report-detail-view";

interface DriverReportsViewProps {
  locale: Locale;
  dict: AppDictionary;
}

export function DriverReportsView({ locale, dict }: DriverReportsViewProps) {
  const { notify } = useFeedback();

  const [reportsData, setReportsData] =
    React.useState<DriverEligibleReportsData | null>(null);
  const [workspace, setWorkspace] = React.useState<DriverWorkspaceData | null>(
    null,
  );
  const [selectedVehicleId, setSelectedVehicleId] = React.useState<string>("all");
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const loadReports = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [eligible, driverWorkspace] = await Promise.all([
        driverService.getEligibleReports(),
        driverService.getWorkspace(),
      ]);
      setReportsData(eligible);
      setWorkspace(driverWorkspace);
    } catch (err) {
      setLoadError(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.driver.reports.errorDesc,
      );
    } finally {
      setLoading(false);
    }
  }, [dict.driver.reports.errorDesc, locale]);

  React.useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleDownloadJson = async (scanId: string) => {
    setDownloadingId(scanId);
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
      setDownloadingId(null);
    }
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError || !reportsData || !workspace) {
    return (
      <ErrorState
        title={dict.driver.reports.errorTitle}
        description={loadError ?? dict.driver.reports.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadReports()}
      />
    );
  }

  const { reports } = reportsData;
  const { vehicles } = workspace;

  const filteredReports =
    selectedVehicleId === "all"
      ? reports
      : reports.filter((row) => row.scan.vehicleId === selectedVehicleId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {dict.driver.reports.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {dict.driver.reports.subtitle}
          </p>
        </div>

        <Button asChild variant="outline">
          <Link href={`/${locale}/driver/scans`}>
            <Play className="size-4" />
            <span>{dict.driver.reports.runScanAction}</span>
          </Link>
        </Button>
      </div>

      {/* Ownership & eligibility notice */}
      <div className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <Info className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
        <p className="leading-relaxed">{dict.driver.reports.eligibleNotice}</p>
      </div>

      {vehicles.length === 0 && reports.length === 0 ? (
        <EmptyState
          icon={<Car className="size-5" />}
          title={dict.driver.noVehiclesTitle}
          description={dict.driver.noVehiclesDesc}
          action={
            <Button asChild>
              <Link href={`/${locale}/driver/vehicles/new`}>
                <Plus className="size-4" />
                <span>{dict.driver.addVehicle}</span>
              </Link>
            </Button>
          }
        />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-5" />}
          title={dict.driver.reports.emptyTitle}
          description={dict.driver.reports.emptyDesc}
          action={
            <Button asChild>
              <Link href={`/${locale}/driver/scans`}>
                <Play className="size-4" />
                <span>{dict.driver.reports.runScanAction}</span>
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full space-y-1.5 sm:max-w-sm">
                <Label htmlFor="reports-vehicle-filter">
                  {dict.driver.reports.vehicleFilterLabel}
                </Label>
                <Select
                  value={selectedVehicleId}
                  onValueChange={setSelectedVehicleId}
                >
                  <SelectTrigger id="reports-vehicle-filter">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {dict.driver.reports.allVehiclesOption}
                    </SelectItem>
                    {vehicles.map((vehicle) => (
                      <SelectItem key={vehicle.id} value={vehicle.id}>
                        {vehicle.nickname
                          ? `${vehicle.nickname} — ${vehicle.makeModel} (${vehicle.year})`
                          : `${vehicle.makeModel} (${vehicle.year})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {`${filteredReports.length} / ${reports.length}`}
              </p>
            </CardContent>
          </Card>

          {filteredReports.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title={dict.driver.reports.emptyTitle}
              description={dict.driver.reports.emptyDesc}
              action={
                <Button asChild>
                  <Link
                    href={`/${locale}/driver/scans?vehicleId=${selectedVehicleId}`}
                  >
                    <Play className="size-4" />
                    <span>{dict.driver.reports.runScanAction}</span>
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredReports.map(({ scan, vehicle }) => {
                const vehicleTitle = vehicle
                  ? vehicle.nickname
                    ? `${vehicle.nickname} — ${vehicle.makeModel} (${vehicle.year})`
                    : `${vehicle.makeModel} (${vehicle.year})`
                  : scan.vehicleId;

                return (
                  <Card key={scan.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusChip tone={scan.status}>
                              {scan.statusLabel[locale]}
                            </StatusChip>
                            <StatusChip
                              tone={scan.isSimulated ? "info" : "neutral"}
                              withDot={false}
                            >
                              {dict.driver.diagnostics.sourceLabels[scan.sourceType]}
                            </StatusChip>
                            <span className="font-mono text-xs text-[var(--text-muted)]">
                              {`${scan.dtcCount} ${dict.common.dtcUnit}`}
                            </span>
                          </div>
                          <CardTitle className="text-base">
                            {vehicleTitle}
                          </CardTitle>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={downloadingId === scan.id}
                            onClick={() => void handleDownloadJson(scan.id)}
                          >
                            <Download className="size-3.5" />
                            <span>{dict.driver.reports.downloadJsonAction}</span>
                          </Button>
                          <Button asChild size="sm">
                            <Link href={`/${locale}/driver/reports/${scan.id}`}>
                              <FileText className="size-3.5" />
                              <span>{dict.driver.reports.viewReportAction}</span>
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="pt-0">
                      <dl className="grid gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs sm:grid-cols-3">
                        <div>
                          <dt className="text-[var(--text-muted)]">
                            {dict.driver.reports.sourceLabel}
                          </dt>
                          <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                            {scan.adapterName}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--text-muted)]">
                            {dict.driver.reports.dateLabel}
                          </dt>
                          <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                            {scan.scannedAt[locale]}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[var(--text-muted)]">
                            {dict.driver.reports.plateLabel}
                          </dt>
                          <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                            {vehicle?.plateNumber ?? "—"}
                          </dd>
                        </div>
                      </dl>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
