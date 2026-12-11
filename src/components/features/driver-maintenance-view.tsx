"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Bell,
  Calendar,
  Car,
  CheckCircle2,
  Eye,
  Gauge,
  Pencil,
  Plus,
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
import { Input } from "@/components/ui/input";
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
  type DriverMaintenanceWorkspaceData,
} from "@/lib/data/services";
import type { FieldErrors } from "@/lib/validation";
import type {
  Locale,
  MaintenanceRecord,
  MaintenanceReminder,
  StatusTone,
} from "@/types/veyro";
import { formatDistance } from "./driver-dashboard";

interface DriverMaintenanceViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type RecordField = "title" | "serviceDateIso" | "mileageKm" | "costEgp";
type ReminderField = "title" | "targetMileageKm" | "dueDateIso";

interface RecordFormValues {
  title: string;
  serviceDateIso: string;
  mileageKm: string;
  costEgp: string;
  workshopName: string;
  notes: string;
}

interface ReminderFormValues {
  title: string;
  triggerType: "mileage" | "date";
  targetMileageKm: string;
  dueDateIso: string;
  notes: string;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidIsoDate(value: string): boolean {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function getReminderBadge(
  reminder: MaintenanceReminder,
  vehicleMileageKm: number,
  todayIso: string,
  m: AppDictionary["driver"]["maintenance"],
): { tone: StatusTone; label: string } {
  if (reminder.status === "completed") {
    return { tone: "healthy", label: m.statusCompleted };
  }

  if (
    reminder.triggerType === "mileage" &&
    typeof reminder.targetMileageKm === "number"
  ) {
    if (vehicleMileageKm >= reminder.targetMileageKm) {
      return { tone: "critical", label: m.overdueBadge };
    }
    if (reminder.targetMileageKm - vehicleMileageKm <= 1000) {
      return { tone: "warning", label: m.dueSoonBadge };
    }
    return { tone: "info", label: m.statusActive };
  }

  if (reminder.triggerType === "date" && reminder.dueDateIso) {
    if (reminder.dueDateIso < todayIso) {
      return { tone: "critical", label: m.overdueBadge };
    }
    const diffDays = Math.ceil(
      (Date.parse(`${reminder.dueDateIso}T00:00:00Z`) -
        Date.parse(`${todayIso}T00:00:00Z`)) /
        86_400_000,
    );
    if (diffDays >= 0 && diffDays <= 7) {
      return { tone: "warning", label: m.dueSoonBadge };
    }
  }

  return { tone: "info", label: m.statusActive };
}

function filterErrors<T extends string>(
  raw: FieldErrors<T>,
): FieldErrors<T> {
  return Object.fromEntries(
    Object.entries(raw).filter(([, value]) => Boolean(value)),
  ) as FieldErrors<T>;
}

const TEXTAREA_CLASSES =
  "flex min-h-[84px] w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-start text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-50";

export function DriverMaintenanceView({
  locale,
  dict,
}: DriverMaintenanceViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const rawVehicleId = searchParams.get("vehicleId");
  const requestedVehicleId =
    rawVehicleId && rawVehicleId.trim().length > 0
      ? rawVehicleId.trim()
      : undefined;

  const m = dict.driver.maintenance;

  const [workspace, setWorkspace] =
    React.useState<DriverMaintenanceWorkspaceData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorCode, setErrorCode] = React.useState<
    "NOT_FOUND" | "FORBIDDEN" | "OTHER" | null
  >(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Record dialog state
  const [recordDialogOpen, setRecordDialogOpen] = React.useState(false);
  const [editingRecord, setEditingRecord] =
    React.useState<MaintenanceRecord | null>(null);
  const [recordValues, setRecordValues] = React.useState<RecordFormValues>({
    title: "",
    serviceDateIso: getTodayIsoDate(),
    mileageKm: "",
    costEgp: "",
    workshopName: "",
    notes: "",
  });
  const [recordErrors, setRecordErrors] = React.useState<
    FieldErrors<RecordField>
  >({});
  const [recordSubmitError, setRecordSubmitError] = React.useState<
    string | null
  >(null);
  const [savingRecord, setSavingRecord] = React.useState(false);

  // Record delete confirm state
  const [recordToDelete, setRecordToDelete] =
    React.useState<MaintenanceRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = React.useState(false);

  // Reminder dialog state
  const [reminderDialogOpen, setReminderDialogOpen] = React.useState(false);
  const [editingReminder, setEditingReminder] =
    React.useState<MaintenanceReminder | null>(null);
  const [reminderValues, setReminderValues] =
    React.useState<ReminderFormValues>({
      title: "",
      triggerType: "mileage",
      targetMileageKm: "",
      dueDateIso: getTodayIsoDate(),
      notes: "",
    });
  const [reminderErrors, setReminderErrors] = React.useState<
    FieldErrors<ReminderField>
  >({});
  const [reminderSubmitError, setReminderSubmitError] = React.useState<
    string | null
  >(null);
  const [savingReminder, setSavingReminder] = React.useState(false);

  // Reminder complete & delete confirm states
  const [reminderToComplete, setReminderToComplete] =
    React.useState<MaintenanceReminder | null>(null);
  const [completingReminder, setCompletingReminder] = React.useState(false);
  const [reminderToDelete, setReminderToDelete] =
    React.useState<MaintenanceReminder | null>(null);
  const [deletingReminder, setDeletingReminder] = React.useState(false);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    setErrorCode(null);
    setErrorMessage(null);
    try {
      const data = await driverService.getMaintenanceWorkspace(
        requestedVehicleId,
      );
      setWorkspace(data);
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
        setErrorMessage(m.errorDesc);
      }
    } finally {
      setLoading(false);
    }
  }, [locale, m.errorDesc, requestedVehicleId]);

  React.useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const selectedVehicle = React.useMemo(() => {
    if (!workspace || !workspace.selectedVehicleId) return null;
    return (
      workspace.vehicles.find((v) => v.id === workspace.selectedVehicleId) ??
      null
    );
  }, [workspace]);

  const handleVehicleChange = (nextVehicleId: string) => {
    if (nextVehicleId === workspace?.selectedVehicleId) return;
    router.replace(`/${locale}/driver/maintenance?vehicleId=${nextVehicleId}`);
  };

  const openCreateRecordDialog = () => {
    setEditingRecord(null);
    setRecordValues({
      title: "",
      serviceDateIso: getTodayIsoDate(),
      mileageKm: selectedVehicle ? String(selectedVehicle.mileageKm) : "",
      costEgp: "",
      workshopName: "",
      notes: "",
    });
    setRecordErrors({});
    setRecordSubmitError(null);
    setRecordDialogOpen(true);
  };

  const openEditRecordDialog = (record: MaintenanceRecord) => {
    setEditingRecord(record);
    setRecordValues({
      title: record.title,
      serviceDateIso: record.serviceDateIso,
      mileageKm: String(record.mileageKm),
      costEgp: record.costEgp !== undefined ? String(record.costEgp) : "",
      workshopName: record.workshopName ?? "",
      notes: record.notes ?? "",
    });
    setRecordErrors({});
    setRecordSubmitError(null);
    setRecordDialogOpen(true);
  };

  const handleSaveRecord = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedVehicle) return;

    setRecordSubmitError(null);
    const nextErrors: FieldErrors<RecordField> = {};

    if (recordValues.title.trim().length === 0) {
      nextErrors.title = m.validationTitleRequired;
    }
    if (!isValidIsoDate(recordValues.serviceDateIso)) {
      nextErrors.serviceDateIso = m.validationDateRequired;
    }

    const mileageRaw = recordValues.mileageKm.trim();
    const parsedMileage = mileageRaw === "" ? NaN : Number(mileageRaw);
    if (!Number.isFinite(parsedMileage) || parsedMileage < 0) {
      nextErrors.mileageKm = m.validationMileageInvalid;
    }

    const costRaw = recordValues.costEgp.trim();
    let parsedCost: number | undefined;
    if (costRaw !== "") {
      const candidateCost = Number(costRaw);
      if (!Number.isFinite(candidateCost) || candidateCost < 0) {
        nextErrors.costEgp =
          locale === "ar"
            ? "يرجى إدخال تكلفة صالحة غير سالبة."
            : "Please enter a valid non-negative cost.";
      } else {
        parsedCost = candidateCost;
      }
    }

    const cleanedErrors = filterErrors(nextErrors);
    setRecordErrors(cleanedErrors);
    if (Object.keys(cleanedErrors).length > 0) {
      return;
    }

    setSavingRecord(true);
    try {
      const payload = {
        vehicleId: selectedVehicle.id,
        title: recordValues.title.trim(),
        serviceDateIso: recordValues.serviceDateIso.trim(),
        mileageKm: parsedMileage,
        costEgp: parsedCost,
        workshopName: recordValues.workshopName.trim() || undefined,
        notes: recordValues.notes.trim() || undefined,
      };

      const saved = editingRecord
        ? await driverService.updateMaintenanceRecord(editingRecord.id, payload)
        : await driverService.createMaintenanceRecord(payload);

      setRecordDialogOpen(false);
      await loadWorkspace();
      notify({
        tone: "success",
        title: editingRecord ? m.recordUpdatedToast : m.recordCreatedToast,
        description: saved.title,
      });
    } catch (err) {
      const msg =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setRecordSubmitError(msg);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: msg,
      });
    } finally {
      setSavingRecord(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!recordToDelete) return;
    setDeletingRecord(true);
    try {
      await driverService.removeMaintenanceRecord(recordToDelete.id);
      const removedTitle = recordToDelete.title;
      setRecordToDelete(null);
      await loadWorkspace();
      notify({
        tone: "success",
        title: m.recordRemovedToast,
        description: removedTitle,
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
      setDeletingRecord(false);
    }
  };

  const openCreateReminderDialog = () => {
    setEditingReminder(null);
    setReminderValues({
      title: "",
      triggerType: "mileage",
      targetMileageKm: selectedVehicle
        ? String(selectedVehicle.mileageKm + 5000)
        : "",
      dueDateIso: getTodayIsoDate(),
      notes: "",
    });
    setReminderErrors({});
    setReminderSubmitError(null);
    setReminderDialogOpen(true);
  };

  const openEditReminderDialog = (reminder: MaintenanceReminder) => {
    setEditingReminder(reminder);
    setReminderValues({
      title: reminder.title,
      triggerType: reminder.triggerType,
      targetMileageKm:
        reminder.targetMileageKm !== undefined
          ? String(reminder.targetMileageKm)
          : "",
      dueDateIso: reminder.dueDateIso ?? getTodayIsoDate(),
      notes: reminder.notes ?? "",
    });
    setReminderErrors({});
    setReminderSubmitError(null);
    setReminderDialogOpen(true);
  };

  const handleSaveReminder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedVehicle) return;

    setReminderSubmitError(null);
    const nextErrors: FieldErrors<ReminderField> = {};

    if (reminderValues.title.trim().length === 0) {
      nextErrors.title = m.validationTitleRequired;
    }

    let parsedTargetMileage: number | undefined;
    let validDueDate: string | undefined;

    if (reminderValues.triggerType === "mileage") {
      const targetRaw = reminderValues.targetMileageKm.trim();
      if (targetRaw === "") {
        nextErrors.targetMileageKm = m.validationTargetMileageRequired;
      } else {
        const candidateMileage = Number(targetRaw);
        if (!Number.isFinite(candidateMileage) || candidateMileage < 0) {
          nextErrors.targetMileageKm = m.validationMileageInvalid;
        } else {
          parsedTargetMileage = candidateMileage;
        }
      }
    } else if (!isValidIsoDate(reminderValues.dueDateIso)) {
      nextErrors.dueDateIso = m.validationDueDateRequired;
    } else {
      validDueDate = reminderValues.dueDateIso.trim();
    }

    const cleanedErrors = filterErrors(nextErrors);
    setReminderErrors(cleanedErrors);
    if (Object.keys(cleanedErrors).length > 0) {
      return;
    }

    setSavingReminder(true);
    try {
      const payload = {
        vehicleId: selectedVehicle.id,
        title: reminderValues.title.trim(),
        triggerType: reminderValues.triggerType,
        targetMileageKm:
          reminderValues.triggerType === "mileage"
            ? parsedTargetMileage
            : undefined,
        dueDateIso:
          reminderValues.triggerType === "date" ? validDueDate : undefined,
        notes: reminderValues.notes.trim() || undefined,
      };

      const saved = editingReminder
        ? await driverService.updateMaintenanceReminder(
            editingReminder.id,
            payload,
          )
        : await driverService.createMaintenanceReminder(payload);

      setReminderDialogOpen(false);
      await loadWorkspace();
      notify({
        tone: "success",
        title: editingReminder
          ? m.reminderUpdatedToast
          : m.reminderCreatedToast,
        description: saved.title,
      });
    } catch (err) {
      const msg =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setReminderSubmitError(msg);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: msg,
      });
    } finally {
      setSavingReminder(false);
    }
  };

  const handleConfirmCompleteReminder = async () => {
    if (!reminderToComplete) return;
    setCompletingReminder(true);
    try {
      const completed = await driverService.completeMaintenanceReminder(
        reminderToComplete.id,
      );
      setReminderToComplete(null);
      await loadWorkspace();
      notify({
        tone: "success",
        title: m.reminderCompletedToast,
        description: completed.title,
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
      setCompletingReminder(false);
    }
  };

  const handleConfirmDeleteReminder = async () => {
    if (!reminderToDelete) return;
    setDeletingReminder(true);
    try {
      await driverService.removeMaintenanceReminder(reminderToDelete.id);
      const removedTitle = reminderToDelete.title;
      setReminderToDelete(null);
      await loadWorkspace();
      notify({
        tone: "success",
        title: m.reminderRemovedToast,
        description: removedTitle,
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
      setDeletingReminder(false);
    }
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (errorCode === "NOT_FOUND") {
    return (
      <EmptyState
        title={dict.driver.vehicleDetail.notFoundTitle}
        description={dict.driver.vehicleDetail.notFoundDesc}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href={`/${locale}/driver/vehicles`}>
                {dict.driver.vehicleDetail.backToGarage}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/${locale}/driver/maintenance`}>{m.title}</Link>
            </Button>
          </div>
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
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href={`/${locale}/driver/vehicles`}>
                {dict.driver.vehicleDetail.backToGarage}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/${locale}/driver/maintenance`}>{m.title}</Link>
            </Button>
          </div>
        }
      />
    );
  }

  if (errorCode === "OTHER" || !workspace) {
    return (
      <ErrorState
        title={m.errorTitle}
        description={errorMessage ?? m.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  if (workspace.vehicles.length === 0 || !selectedVehicle) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {m.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{m.subtitle}</p>
        </div>

        <EmptyState
          icon={<Car className="size-5 text-[var(--brand-primary)]" />}
          title={m.noVehiclesTitle}
          description={m.noVehiclesDesc}
          action={
            <Button asChild>
              <Link href={`/${locale}/driver/vehicles/new`}>
                <Plus className="size-4" />
                <span>{m.addVehicleAction}</span>
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const todayIso = getTodayIsoDate();
  const distanceUnit = workspace.preferences.distanceUnit;

  return (
    <div className="space-y-6">
      {/* Header & Vehicle Selector */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {m.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{m.subtitle}</p>
        </div>

        <div className="flex flex-col gap-1.5 sm:min-w-[280px]">
          <Label htmlFor="maintenance-vehicle-select">
            {m.vehicleSelectorLabel}
          </Label>
          <Select
            value={selectedVehicle.id}
            onValueChange={handleVehicleChange}
          >
            <SelectTrigger id="maintenance-vehicle-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {workspace.vehicles.map((vehicle) => (
                <SelectItem key={vehicle.id} value={vehicle.id}>
                  {`${vehicle.makeModel} (${vehicle.year})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Selected Vehicle Context Bar */}
      <Card className="bg-[var(--bg-surface-subtle)]">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <Car className="size-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  {`${selectedVehicle.makeModel} (${selectedVehicle.year})`}
                </span>
                {selectedVehicle.nickname ? (
                  <StatusChip tone="info" withDot={false}>
                    {selectedVehicle.nickname}
                  </StatusChip>
                ) : null}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Gauge className="size-3.5" />
                  {formatDistance(
                    selectedVehicle.mileageKm,
                    distanceUnit,
                    locale,
                    dict,
                  )}
                </span>
                {selectedVehicle.plateNumber ? (
                  <span>
                    {`${dict.driver.plateLabel}: ${selectedVehicle.plateNumber}`}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/driver/vehicles/${selectedVehicle.id}`}>
              <Eye className="size-3.5" />
              <span>{dict.driver.viewVehicle}</span>
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Maintenance Reminders Section */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {m.remindersTitle}
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              {m.remindersSubtitle}
            </p>
          </div>
          <Button type="button" size="sm" onClick={openCreateReminderDialog}>
            <Plus className="size-4" />
            <span>{m.addReminderAction}</span>
          </Button>
        </div>

        {workspace.reminders.length === 0 ? (
          <EmptyState
            icon={<Bell className="size-5 text-[var(--brand-primary)]" />}
            title={m.emptyRemindersTitle}
            description={m.emptyRemindersDesc}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openCreateReminderDialog}
              >
                <Plus className="size-4" />
                <span>{m.addReminderAction}</span>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {workspace.reminders.map((reminder) => {
              const badge = getReminderBadge(
                reminder,
                selectedVehicle.mileageKm,
                todayIso,
                m,
              );
              const isCompleted = reminder.status === "completed";

              return (
                <Card key={reminder.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <CardTitle className="text-base">
                        {reminder.title}
                      </CardTitle>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusChip tone="neutral" withDot={false}>
                          {reminder.triggerType === "mileage"
                            ? m.triggerMileage
                            : m.triggerDate}
                        </StatusChip>
                        <StatusChip tone={badge.tone}>{badge.label}</StatusChip>
                      </div>
                    </div>
                    <CardDescription className="flex flex-wrap items-center gap-3 pt-1">
                      {reminder.triggerType === "mileage" &&
                      typeof reminder.targetMileageKm === "number" ? (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Gauge className="size-3.5" />
                          {formatDistance(
                            reminder.targetMileageKm,
                            distanceUnit,
                            locale,
                            dict,
                          )}
                        </span>
                      ) : reminder.dueDateIso ? (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="size-3.5" />
                          {reminder.dueDateIso}
                        </span>
                      ) : null}

                      {isCompleted && reminder.completedAt ? (
                        <span className="text-xs text-[var(--text-muted)]">
                          {`${m.completedAtLabel}: ${reminder.completedAt.slice(0, 10)}`}
                        </span>
                      ) : null}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-3 pt-0">
                    {reminder.notes ? (
                      <p className="text-sm text-[var(--text-secondary)]">
                        {reminder.notes}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {!isCompleted ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setReminderToComplete(reminder)}
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span>{m.completeReminderAction}</span>
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditReminderDialog(reminder)}
                        >
                          <Pencil className="size-3.5" />
                          <span>{m.editAction}</span>
                        </Button>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setReminderToDelete(reminder)}
                        className="text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)]"
                      >
                        <Trash2 className="size-3.5" />
                        <span>{m.deleteAction}</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Maintenance Records Section */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {m.recordsTitle}
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              {m.recordsSubtitle}
            </p>
          </div>
          <Button type="button" size="sm" onClick={openCreateRecordDialog}>
            <Plus className="size-4" />
            <span>{m.addRecordAction}</span>
          </Button>
        </div>

        {workspace.records.length === 0 ? (
          <EmptyState
            icon={<Wrench className="size-5 text-[var(--brand-primary)]" />}
            title={m.emptyRecordsTitle}
            description={m.emptyRecordsDesc}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openCreateRecordDialog}
              >
                <Plus className="size-4" />
                <span>{m.addRecordAction}</span>
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {workspace.records.map((record) => (
              <Card key={record.id}>
                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5 text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {record.title}
                      </h3>
                      {record.costEgp !== undefined ? (
                        <StatusChip tone="neutral" withDot={false}>
                          {`${record.costEgp.toLocaleString(locale)} ${dict.common.egpUnit}`}
                        </StatusChip>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="size-3.5" />
                        {record.serviceDateIso}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Gauge className="size-3.5" />
                        {formatDistance(
                          record.mileageKm,
                          distanceUnit,
                          locale,
                          dict,
                        )}
                      </span>
                      {record.workshopName ? (
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="size-3.5" />
                          {record.workshopName}
                        </span>
                      ) : null}
                    </div>

                    {record.notes ? (
                      <p className="pt-1 text-sm text-[var(--text-secondary)]">
                        {record.notes}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditRecordDialog(record)}
                    >
                      <Pencil className="size-3.5" />
                      <span>{m.editAction}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setRecordToDelete(record)}
                      className="text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)]"
                    >
                      <Trash2 className="size-3.5" />
                      <span>{m.deleteAction}</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Maintenance Record Dialog */}
      <Dialog
        open={recordDialogOpen}
        onOpenChange={(open) => {
          if (!savingRecord) setRecordDialogOpen(open);
        }}
      >
        <DialogContent
          closeLabel={dict.common.close}
          className="max-h-[90vh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>
              {editingRecord ? m.editRecordTitle : m.createRecordTitle}
            </DialogTitle>
            <DialogDescription>
              {`${selectedVehicle.makeModel} (${selectedVehicle.year})`}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleSaveRecord(e)}
            noValidate
            className="mt-4 space-y-4"
          >
            {Object.keys(recordErrors).length > 0 || recordSubmitError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>
                  {recordSubmitError ?? dict.driver.vehicleForm.validationSummary}
                </span>
              </div>
            ) : null}

            <FormField
              id="mnt-rec-title"
              label={m.fieldTitle}
              error={recordErrors.title}
              required
            >
              <Input
                id="mnt-rec-title"
                value={recordValues.title}
                onChange={(e) =>
                  setRecordValues((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder={m.fieldTitlePlaceholder}
                aria-invalid={Boolean(recordErrors.title)}
                aria-describedby={
                  recordErrors.title ? "mnt-rec-title-error" : undefined
                }
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="mnt-rec-date"
                label={m.fieldServiceDate}
                error={recordErrors.serviceDateIso}
                required
              >
                <Input
                  id="mnt-rec-date"
                  type="date"
                  value={recordValues.serviceDateIso}
                  onChange={(e) =>
                    setRecordValues((prev) => ({
                      ...prev,
                      serviceDateIso: e.target.value,
                    }))
                  }
                  aria-invalid={Boolean(recordErrors.serviceDateIso)}
                  aria-describedby={
                    recordErrors.serviceDateIso
                      ? "mnt-rec-date-error"
                      : undefined
                  }
                />
              </FormField>

              <FormField
                id="mnt-rec-mileage"
                label={m.fieldMileage}
                error={recordErrors.mileageKm}
                required
              >
                <Input
                  id="mnt-rec-mileage"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={recordValues.mileageKm}
                  onChange={(e) =>
                    setRecordValues((prev) => ({
                      ...prev,
                      mileageKm: e.target.value,
                    }))
                  }
                  aria-invalid={Boolean(recordErrors.mileageKm)}
                  aria-describedby={
                    recordErrors.mileageKm
                      ? "mnt-rec-mileage-error"
                      : undefined
                  }
                />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="mnt-rec-cost"
                label={m.fieldCost}
                error={recordErrors.costEgp}
              >
                <Input
                  id="mnt-rec-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={recordValues.costEgp}
                  onChange={(e) =>
                    setRecordValues((prev) => ({
                      ...prev,
                      costEgp: e.target.value,
                    }))
                  }
                  aria-invalid={Boolean(recordErrors.costEgp)}
                  aria-describedby={
                    recordErrors.costEgp ? "mnt-rec-cost-error" : undefined
                  }
                />
              </FormField>

              <FormField id="mnt-rec-workshop" label={m.fieldWorkshop}>
                <Input
                  id="mnt-rec-workshop"
                  value={recordValues.workshopName}
                  onChange={(e) =>
                    setRecordValues((prev) => ({
                      ...prev,
                      workshopName: e.target.value,
                    }))
                  }
                  placeholder={m.fieldWorkshopPlaceholder}
                />
              </FormField>
            </div>

            <FormField id="mnt-rec-notes" label={m.fieldNotes}>
              <textarea
                id="mnt-rec-notes"
                value={recordValues.notes}
                onChange={(e) =>
                  setRecordValues((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder={m.fieldNotesPlaceholder}
                className={TEXTAREA_CLASSES}
              />
            </FormField>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingRecord}
                onClick={() => setRecordDialogOpen(false)}
              >
                {dict.common.cancel}
              </Button>
              <Button type="submit" disabled={savingRecord}>
                {editingRecord ? m.saveRecordAction : m.createRecordAction}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Maintenance Reminder Dialog */}
      <Dialog
        open={reminderDialogOpen}
        onOpenChange={(open) => {
          if (!savingReminder) setReminderDialogOpen(open);
        }}
      >
        <DialogContent
          closeLabel={dict.common.close}
          className="max-h-[90vh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>
              {editingReminder ? m.editReminderTitle : m.createReminderTitle}
            </DialogTitle>
            <DialogDescription>
              {`${selectedVehicle.makeModel} (${selectedVehicle.year})`}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleSaveReminder(e)}
            noValidate
            className="mt-4 space-y-4"
          >
            {Object.keys(reminderErrors).length > 0 || reminderSubmitError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>
                  {reminderSubmitError ??
                    dict.driver.vehicleForm.validationSummary}
                </span>
              </div>
            ) : null}

            <FormField
              id="mnt-rem-title"
              label={m.fieldTitle}
              error={reminderErrors.title}
              required
            >
              <Input
                id="mnt-rem-title"
                value={reminderValues.title}
                onChange={(e) =>
                  setReminderValues((prev) => ({
                    ...prev,
                    title: e.target.value,
                  }))
                }
                placeholder={m.fieldTitlePlaceholder}
                aria-invalid={Boolean(reminderErrors.title)}
                aria-describedby={
                  reminderErrors.title ? "mnt-rem-title-error" : undefined
                }
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="mnt-rem-trigger"
                label={m.fieldTriggerType}
                required
              >
                <Select
                  value={reminderValues.triggerType}
                  onValueChange={(value: "mileage" | "date") => {
                    setReminderValues((prev) => ({
                      ...prev,
                      triggerType: value,
                    }));
                    setReminderErrors((prev) => {
                      const next = { ...prev };
                      delete next.targetMileageKm;
                      delete next.dueDateIso;
                      return next;
                    });
                  }}
                >
                  <SelectTrigger id="mnt-rem-trigger">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mileage">{m.triggerMileage}</SelectItem>
                    <SelectItem value="date">{m.triggerDate}</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              {reminderValues.triggerType === "mileage" ? (
                <FormField
                  id="mnt-rem-target-mileage"
                  label={m.fieldTargetMileage}
                  error={reminderErrors.targetMileageKm}
                  required
                >
                  <Input
                    id="mnt-rem-target-mileage"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={reminderValues.targetMileageKm}
                    onChange={(e) =>
                      setReminderValues((prev) => ({
                        ...prev,
                        targetMileageKm: e.target.value,
                      }))
                    }
                    aria-invalid={Boolean(reminderErrors.targetMileageKm)}
                    aria-describedby={
                      reminderErrors.targetMileageKm
                        ? "mnt-rem-target-mileage-error"
                        : undefined
                    }
                  />
                </FormField>
              ) : (
                <FormField
                  id="mnt-rem-due-date"
                  label={m.fieldDueDate}
                  error={reminderErrors.dueDateIso}
                  required
                >
                  <Input
                    id="mnt-rem-due-date"
                    type="date"
                    value={reminderValues.dueDateIso}
                    onChange={(e) =>
                      setReminderValues((prev) => ({
                        ...prev,
                        dueDateIso: e.target.value,
                      }))
                    }
                    aria-invalid={Boolean(reminderErrors.dueDateIso)}
                    aria-describedby={
                      reminderErrors.dueDateIso
                        ? "mnt-rem-due-date-error"
                        : undefined
                    }
                  />
                </FormField>
              )}
            </div>

            <FormField id="mnt-rem-notes" label={m.fieldNotes}>
              <textarea
                id="mnt-rem-notes"
                value={reminderValues.notes}
                onChange={(e) =>
                  setReminderValues((prev) => ({
                    ...prev,
                    notes: e.target.value,
                  }))
                }
                placeholder={m.fieldNotesPlaceholder}
                className={TEXTAREA_CLASSES}
              />
            </FormField>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingReminder}
                onClick={() => setReminderDialogOpen(false)}
              >
                {dict.common.cancel}
              </Button>
              <Button type="submit" disabled={savingReminder}>
                {editingReminder
                  ? m.saveReminderAction
                  : m.createReminderAction}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Record */}
      <ConfirmDialog
        open={Boolean(recordToDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingRecord) setRecordToDelete(null);
        }}
        title={m.deleteRecordConfirmTitle}
        description={m.deleteRecordConfirmDesc}
        confirmLabel={m.deleteRecordConfirmAction}
        cancelLabel={dict.common.cancel}
        destructive
        isPending={deletingRecord}
        onConfirm={handleConfirmDeleteRecord}
      />

      {/* Confirm Complete Reminder */}
      <ConfirmDialog
        open={Boolean(reminderToComplete)}
        onOpenChange={(open) => {
          if (!open && !completingReminder) setReminderToComplete(null);
        }}
        title={m.completeConfirmTitle}
        description={m.completeConfirmDesc}
        confirmLabel={m.completeConfirmAction}
        cancelLabel={dict.common.cancel}
        isPending={completingReminder}
        onConfirm={handleConfirmCompleteReminder}
      />

      {/* Confirm Delete Reminder */}
      <ConfirmDialog
        open={Boolean(reminderToDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingReminder) setReminderToDelete(null);
        }}
        title={m.deleteReminderConfirmTitle}
        description={m.deleteReminderConfirmDesc}
        confirmLabel={m.deleteReminderConfirmAction}
        cancelLabel={dict.common.cancel}
        destructive
        isPending={deletingReminder}
        onConfirm={handleConfirmDeleteReminder}
      />
    </div>
  );
}
