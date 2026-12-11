"use client";

import * as React from "react";
import Link from "next/link";
import {
  Car,
  CheckCircle2,
  Eye,
  Gauge,
  Pencil,
  Plus,
  Trash2,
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
import { driverService, type DriverWorkspaceData } from "@/lib/data/services";
import type { Locale, VehicleWithLatestScan } from "@/types/veyro";
import { formatDistance } from "./driver-dashboard";

interface DriverGarageViewProps {
  locale: Locale;
  dict: AppDictionary;
}

export function DriverGarageView({ locale, dict }: DriverGarageViewProps) {
  const { notify } = useFeedback();
  const [workspace, setWorkspace] = React.useState<DriverWorkspaceData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [settingActiveId, setSettingActiveId] = React.useState<string | null>(
    null,
  );
  const [vehicleToRemove, setVehicleToRemove] =
    React.useState<VehicleWithLatestScan | null>(null);
  const [removing, setRemoving] = React.useState(false);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await driverService.getWorkspace();
      setWorkspace(data);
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
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleSetActive = async (vehicle: VehicleWithLatestScan) => {
    setSettingActiveId(vehicle.id);
    try {
      await driverService.setActiveVehicle(vehicle.id);
      await loadWorkspace();
      notify({
        tone: "success",
        title: dict.driver.garage.activeSelectedToast,
        description: vehicle.makeModel,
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
      setSettingActiveId(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!vehicleToRemove) return;
    setRemoving(true);
    try {
      const res = await driverService.removeVehicle(vehicleToRemove.id);
      await loadWorkspace();
      notify({
        tone: "success",
        title: dict.driver.garage.removedToastTitle,
        description:
          res.removedScanCount > 0
            ? dict.driver.garage.removedScansNote.replace(
                "{count}",
                String(res.removedScanCount),
              )
            : vehicleToRemove.makeModel,
      });
      setVehicleToRemove(null);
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

  if (loading) {
    return <LoadingState rows={4} />;
  }

  if (loadError || !workspace) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {dict.driver.garage.title}
            </h1>
            <StatusChip tone="neutral" withDot={false}>
              {`${workspace.vehicles.length} / ${workspace.platformSettings.maxVehiclesPerDriver}`}
            </StatusChip>
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {dict.driver.garage.subtitle}
          </p>
        </div>

        <Button asChild>
          <Link href={`/${locale}/driver/vehicles/new`}>
            <Plus className="size-4" />
            <span>{dict.driver.addVehicle}</span>
          </Link>
        </Button>
      </div>

      {workspace.vehicles.length === 0 ? (
        <EmptyState
          icon={<Car className="size-5 text-[var(--brand-primary)]" />}
          title={dict.driver.garage.emptyTitle}
          description={dict.driver.garage.emptyDesc}
          action={
            <Button asChild>
              <Link href={`/${locale}/driver/vehicles/new`}>
                <Plus className="size-4" />
                <span>{dict.driver.addVehicle}</span>
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {workspace.vehicles.map((vehicle) => {
            const isActive = vehicle.id === workspace.activeVehicleId;
            return (
              <Card
                key={vehicle.id}
                className={
                  isActive
                    ? "border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]"
                    : undefined
                }
              >
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      {vehicle.nickname ? (
                        <p className="text-xs font-semibold text-[var(--brand-primary)]">
                          {vehicle.nickname}
                        </p>
                      ) : null}
                      <CardTitle>{vehicle.makeModel}</CardTitle>
                      <CardDescription>
                        {`${vehicle.year}${vehicle.trim ? ` · ${vehicle.trim}` : ""} · ${vehicle.fuelType[locale]}`}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isActive ? (
                        <StatusChip tone="info">
                          {dict.driver.garage.activeBadge}
                        </StatusChip>
                      ) : null}
                      <StatusChip
                        tone={vehicle.latestScan ? vehicle.latestScan.status : "neutral"}
                      >
                        {vehicle.latestScan
                          ? vehicle.latestScan.statusLabel[locale]
                          : dict.driver.neverScannedBadge}
                      </StatusChip>
                    </div>
                  </div>
                </CardHeader>

                <CardContent>
                  <dl className="grid grid-cols-3 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-xs">
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {dict.driver.mileageLabel}
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-1 font-semibold tabular-nums">
                        <Gauge className="size-3 text-[var(--text-muted)]" />
                        <span>
                          {formatDistance(
                            vehicle.mileageKm,
                            workspace.preferences.distanceUnit,
                            locale,
                            dict,
                          )}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {dict.driver.plateLabel}
                      </dt>
                      <dd className="mt-0.5 font-semibold">
                        {vehicle.plateNumber || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {dict.driver.garage.scansCountLabel}
                      </dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                        {vehicle.scanCount}
                      </dd>
                    </div>
                  </dl>
                </CardContent>

                <CardFooter className="flex flex-wrap justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    {!isActive ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={settingActiveId === vehicle.id}
                        onClick={() => void handleSetActive(vehicle)}
                      >
                        <CheckCircle2 className="size-3.5" />
                        <span>{dict.driver.garage.setActive}</span>
                      </Button>
                    ) : null}
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/${locale}/driver/vehicles/${vehicle.id}`}>
                        <Eye className="size-3.5" />
                        <span>{dict.driver.viewVehicle}</span>
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/${locale}/driver/vehicles/${vehicle.id}/edit`}>
                        <Pencil className="size-3.5" />
                        <span>{dict.driver.garage.editAction}</span>
                      </Link>
                    </Button>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setVehicleToRemove(vehicle)}
                    className="text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)]"
                  >
                    <Trash2 className="size-3.5" />
                    <span>{dict.driver.garage.removeAction}</span>
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(vehicleToRemove)}
        onOpenChange={(open) => {
          if (!open) setVehicleToRemove(null);
        }}
        title={dict.driver.garage.removeConfirmTitle}
        description={
          vehicleToRemove
            ? vehicleToRemove.scanCount > 0
              ? dict.driver.garage.removeConfirmWithHistory.replace(
                  "{count}",
                  String(vehicleToRemove.scanCount),
                )
              : dict.driver.garage.removeConfirmNoHistory
            : ""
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
