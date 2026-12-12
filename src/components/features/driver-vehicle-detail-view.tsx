"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bluetooth,
  BluetoothOff,
  CheckCircle2,
  Pencil,
  Play,
  ShieldAlert,
  Trash2,
  Wrench,
} from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { isApiMode } from "@/lib/data/repository-mode";
import { VehicleRegistrationPanel } from "./vehicle-registration-panel";
import {
  driverService,
  type DriverVehicleDetailData,
} from "@/lib/data/services";
import type { Locale } from "@/types/veyro";
import { formatDistance } from "./driver-dashboard";

interface DriverVehicleDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  vehicleId: string;
}

export function DriverVehicleDetailView({
  locale,
  dict,
  vehicleId,
}: DriverVehicleDetailViewProps) {
  const router = useRouter();
  const { notify } = useFeedback();
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  const [detail, setDetail] = React.useState<DriverVehicleDetailData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [errorCode, setErrorCode] = React.useState<
    "NOT_FOUND" | "FORBIDDEN" | "OTHER" | null
  >(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [settingActive, setSettingActive] = React.useState(false);
  const [removeOpen, setRemoveOpen] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);

  const loadDetail = React.useCallback(async () => {
    setLoading(true);
    setErrorCode(null);
    setErrorMessage(null);
    try {
      const data = await driverService.getVehicleById(vehicleId);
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
  }, [dict.states.errorDesc, locale, vehicleId]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (errorCode === "NOT_FOUND") {
    return (
      <EmptyState
        title={dict.driver.vehicleDetail.notFoundTitle}
        description={dict.driver.vehicleDetail.notFoundDesc}
        action={
          <Button asChild>
            <Link href={`/${locale}/driver/vehicles`}>
              {dict.driver.vehicleDetail.backToGarage}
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
        title={dict.driver.vehicleDetail.forbiddenTitle}
        description={dict.driver.vehicleDetail.forbiddenDesc}
        action={
          <Button asChild>
            <Link href={`/${locale}/driver/vehicles`}>
              {dict.driver.vehicleDetail.backToGarage}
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

  const { vehicle, scans, isActive, preferences } = detail;

  const handleSetActive = async () => {
    setSettingActive(true);
    try {
      await driverService.setActiveVehicle(vehicle.id);
      await loadDetail();
      notify({
        tone: "success",
        title: dict.driver.garage.activeSelectedToast,
        description: vehicle.makeModel,
      });
    } finally {
      setSettingActive(false);
    }
  };

  const handleConfirmRemove = async () => {
    setRemoving(true);
    try {
      const res = await driverService.removeVehicle(vehicle.id);
      notify({
        tone: "success",
        title: dict.driver.garage.removedToastTitle,
        description:
          res.removedScanCount > 0
            ? dict.driver.garage.removedScansNote.replace(
                "{count}",
                String(res.removedScanCount),
              )
            : vehicle.makeModel,
      });
      router.push(`/${locale}/driver/vehicles`);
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
      setRemoving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {vehicle.nickname ? (
              <StatusChip tone="info" withDot={false}>
                {vehicle.nickname}
              </StatusChip>
            ) : null}
            {isActive ? (
              <StatusChip tone="healthy">
                {dict.driver.garage.activeBadge}
              </StatusChip>
            ) : null}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {`${vehicle.makeModel} (${vehicle.year})`}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {`${vehicle.trim ? `${vehicle.trim} · ` : ""}${vehicle.fuelType[locale]}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/driver/vehicles`}>
              <BackIcon className="size-4" />
              <span>{dict.driver.vehicleDetail.backToGarage}</span>
            </Link>
          </Button>
          {!isActive ? (
            <Button
              type="button"
              size="sm"
              disabled={settingActive}
              onClick={() => void handleSetActive()}
            >
              <CheckCircle2 className="size-3.5" />
              <span>{dict.driver.garage.setActive}</span>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/driver/vehicles/${vehicle.id}/edit`}>
              <Pencil className="size-3.5" />
              <span>{dict.driver.garage.editAction}</span>
            </Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setRemoveOpen(true)}
            className="text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)]"
          >
            <Trash2 className="size-3.5" />
            <span>{dict.driver.garage.removeAction}</span>
          </Button>
        </div>
      </div>

      {isApiMode() && <VehicleRegistrationPanel vehicleId={vehicle.id} locale={locale} />}

      {/* Specs & Entry Points */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>{dict.driver.vehicleDetail.specsTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.vehicleForm.fieldMake}
                </dt>
                <dd className="mt-0.5 font-semibold">{vehicle.make}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.vehicleForm.fieldModel}
                </dt>
                <dd className="mt-0.5 font-semibold">{vehicle.model}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.vehicleForm.fieldYear}
                </dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {vehicle.year}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.mileageLabel}
                </dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {formatDistance(
                    vehicle.mileageKm,
                    preferences.distanceUnit,
                    locale,
                    dict,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.plateLabel}
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {vehicle.plateNumber || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.obdLabel}
                </dt>
                <dd className="mt-0.5">
                  <StatusChip tone={vehicle.obdPaired ? "healthy" : "neutral"}>
                    {vehicle.obdPaired ? (
                      <span className="inline-flex items-center gap-1">
                        <Bluetooth className="size-3" />
                        {dict.driver.obdConnected}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <BluetoothOff className="size-3" />
                        {dict.driver.obdDisconnected}
                      </span>
                    )}
                  </StatusChip>
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-[var(--text-muted)]">
                  {dict.driver.vinLabel}
                </dt>
                <dd
                  dir="ltr"
                  className="mt-0.5 inline-block font-mono text-xs text-[var(--text-secondary)]"
                >
                  {vehicle.vinMasked || "—"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* Diagnostics & Maintenance Entry Points */}
        <div className="space-y-4 lg:col-span-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="size-4 text-[var(--brand-primary)]" />
                  <CardTitle>
                    {dict.driver.vehicleDetail.diagnosticsEntryTitle}
                  </CardTitle>
                </div>
                <StatusChip
                  tone={vehicle.latestScan ? vehicle.latestScan.status : "neutral"}
                >
                  {vehicle.latestScan
                    ? vehicle.latestScan.statusLabel[locale]
                    : dict.driver.neverScannedBadge}
                </StatusChip>
              </div>
              <CardDescription>
                {dict.driver.vehicleDetail.diagnosticsEntryDesc}
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href={`/${locale}/driver/scans?vehicleId=${vehicle.id}`}>
                  <Play className="size-3.5" />
                  <span>{dict.driver.startScan}</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={`/${locale}/driver/scans?vehicleId=${vehicle.id}`}>
                  <span>{dict.driver.viewScanHistory}</span>
                </Link>
              </Button>
            </CardFooter>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wrench className="size-4 text-[var(--brand-primary)]" />
                  <CardTitle>
                    {dict.driver.vehicleDetail.maintenanceEntryTitle}
                  </CardTitle>
                </div>
                <StatusChip tone="healthy">
                  {dict.common.available}
                </StatusChip>
              </div>
              <CardDescription>
                {dict.driver.maintenance.subtitle}
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button asChild variant="outline" size="sm">
                <Link href={`/${locale}/driver/maintenance?vehicleId=${vehicle.id}`}>
                  <span>{dict.driver.nav.maintenance}</span>
                </Link>
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>

      {/* Vehicle Scan History */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {dict.driver.vehicleDetail.historyTitle}
        </h2>
        {scans.length === 0 ? (
          <EmptyState
            icon={<Activity className="size-5 text-[var(--text-muted)]" />}
            title={dict.driver.neverScannedTitle}
            description={dict.driver.neverScannedDesc}
          />
        ) : (
          <div className="space-y-3">
            {scans.map((scan) => (
              <Card key={scan.id}>
                <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusChip tone={scan.status}>
                        {scan.statusLabel[locale]}
                      </StatusChip>
                      <span className="text-xs text-[var(--text-muted)]">
                        {`${scan.scannedAt[locale]} · ${scan.adapterName}`}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                      {scan.recommendation[locale]}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      {`${scan.dtcCount} ${dict.common.dtcUnit} · ${scan.batteryVoltage}`}
                    </span>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/${locale}/driver/scans/${scan.id}`}>
                        <span>{dict.driver.diagnostics.history.viewResult}</span>
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={dict.driver.garage.removeConfirmTitle}
        description={
          vehicle.scanCount > 0
            ? dict.driver.garage.removeConfirmWithHistory.replace(
                "{count}",
                String(vehicle.scanCount),
              )
            : dict.driver.garage.removeConfirmNoHistory
        }
        confirmLabel={dict.driver.garage.removeAction}
        cancelLabel={dict.common.cancel}
        destructive
        isPending={removing}
        onConfirm={handleConfirmRemove}
      />
    </div>
  );
}
