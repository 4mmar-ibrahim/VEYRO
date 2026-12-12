"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Save, ShieldAlert } from "lucide-react";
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
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { VehicleRemoveButton } from "./vehicle-remove-button";
import { driverService, type DriverVehicleDetailData } from "@/lib/data/services";
import {
  type FieldErrors,
  validateIntegerRange,
  validateMinLength,
  validateOptionalMinLength,
  validateOptionalVin,
} from "@/lib/validation";
import type { Locale, LocalizedText } from "@/types/veyro";

interface VehicleFormProps {
  locale: Locale;
  dict: AppDictionary;
  mode: "create" | "edit";
  vehicleId?: string;
}

type VehicleField =
  | "nickname"
  | "make"
  | "model"
  | "year"
  | "trim"
  | "mileageKm"
  | "plateNumber"
  | "vinMasked";

const FUEL_OPTIONS: Array<{ key: string; label: (d: AppDictionary) => string; value: LocalizedText }> = [
  {
    key: "gas92",
    label: (d) => d.driver.vehicleForm.fuelGas92,
    value: { en: "Gasoline 92", ar: "بنزين ٩٢" },
  },
  {
    key: "gas95",
    label: (d) => d.driver.vehicleForm.fuelGas95,
    value: { en: "Gasoline 95", ar: "بنزين ٩٥" },
  },
  {
    key: "diesel",
    label: (d) => d.driver.vehicleForm.fuelDiesel,
    value: { en: "Diesel", ar: "سولار" },
  },
  {
    key: "hybrid",
    label: (d) => d.driver.vehicleForm.fuelHybrid,
    value: { en: "Hybrid", ar: "هايبرد" },
  },
  {
    key: "electric",
    label: (d) => d.driver.vehicleForm.fuelElectric,
    value: { en: "Electric", ar: "كهرباء" },
  },
];

export function VehicleForm({
  locale,
  dict,
  mode,
  vehicleId,
}: VehicleFormProps) {
  const router = useRouter();
  const { notify } = useFeedback();
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  const [savedVehicle, setSavedVehicle] = React.useState<DriverVehicleDetailData["vehicle"] | null>(null);
  const [loading, setLoading] = React.useState(mode === "edit");
  const [loadErrorCode, setLoadErrorCode] = React.useState<
    "NOT_FOUND" | "FORBIDDEN" | "OTHER" | null
  >(null);
  const [loadErrorMessage, setLoadErrorMessage] = React.useState<string | null>(
    null,
  );

  // Form fields (preserved across validation errors)
  const [nickname, setNickname] = React.useState("");
  const [make, setMake] = React.useState("");
  const [model, setModel] = React.useState("");
  const [year, setYear] = React.useState("2022");
  const [trim, setTrim] = React.useState("");
  const [mileageKm, setMileageKm] = React.useState("");
  const [fuelKey, setFuelKey] = React.useState("gas92");
  const [plateNumber, setPlateNumber] = React.useState("");
  const [vinMasked, setVinMasked] = React.useState("");
  const [obdPaired, setObdPaired] = React.useState(false);
  const [setAsActive, setSetAsActive] = React.useState(mode === "create");

  const [errors, setErrors] = React.useState<FieldErrors<VehicleField>>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const loadExisting = React.useCallback(async () => {
    if (mode !== "edit" || !vehicleId) return;
    setLoading(true);
    setLoadErrorCode(null);
    setLoadErrorMessage(null);
    try {
      const detail = await driverService.getVehicleById(vehicleId);
      const v = detail.vehicle;
      setSavedVehicle(v);
      setNickname(v.nickname ?? "");
      setMake(v.make);
      setModel(v.model);
      setYear(String(v.year));
      setTrim(v.trim ?? "");
      setMileageKm(String(v.mileageKm));
      const matchedFuel = FUEL_OPTIONS.find(
        (opt) => opt.value.en === v.fuelType.en,
      );
      setFuelKey(matchedFuel?.key ?? "gas92");
      setPlateNumber(v.plateNumber ?? "");
      setVinMasked(v.vinMasked ?? "");
      setObdPaired(v.obdPaired);
      setSetAsActive(detail.isActive);
    } catch (err) {
      if (err instanceof DataLayerError) {
        setLoadErrorCode(
          err.code === "NOT_FOUND" || err.code === "FORBIDDEN"
            ? err.code
            : "OTHER",
        );
        setLoadErrorMessage(err.localizedMessage[locale]);
      } else {
        setLoadErrorCode("OTHER");
        setLoadErrorMessage(dict.states.errorDesc);
      }
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale, mode, vehicleId]);

  React.useEffect(() => {
    void loadExisting();
  }, [loadExisting]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const nextErrors: FieldErrors<VehicleField> = {};
    nextErrors.nickname = validateOptionalMinLength(
      nickname,
      2,
      40,
      locale,
      dict.driver.vehicleForm.fieldNickname,
    );
    nextErrors.make = validateMinLength(
      make,
      2,
      locale,
      dict.driver.vehicleForm.fieldMake,
    );
    nextErrors.model = validateMinLength(
      model,
      1,
      locale,
      dict.driver.vehicleForm.fieldModel,
    );
    const parsedYear = Number(year);
    nextErrors.year = validateIntegerRange(
      parsedYear,
      1980,
      2027,
      locale,
      dict.driver.vehicleForm.fieldYear,
    );
    nextErrors.trim = validateOptionalMinLength(
      trim,
      2,
      40,
      locale,
      dict.driver.vehicleForm.fieldTrim,
    );
    const parsedMileage = mileageKm.trim() === "" ? NaN : Number(mileageKm);
    nextErrors.mileageKm = validateIntegerRange(
      parsedMileage,
      0,
      2000000,
      locale,
      dict.driver.vehicleForm.fieldMileage,
    );
    nextErrors.plateNumber = validateOptionalMinLength(
      plateNumber,
      3,
      24,
      locale,
      dict.driver.vehicleForm.fieldPlate,
    );
    nextErrors.vinMasked = validateOptionalVin(vinMasked, locale);

    const cleanedErrors = Object.fromEntries(
      Object.entries(nextErrors).filter(([, value]) => Boolean(value)),
    ) as FieldErrors<VehicleField>;

    setErrors(cleanedErrors);
    if (Object.keys(cleanedErrors).length > 0) {
      return;
    }

    const fuel =
      FUEL_OPTIONS.find((opt) => opt.key === fuelKey)?.value ??
      FUEL_OPTIONS[0]!.value;

    setSubmitting(true);
    try {
      const payload = {
        nickname,
        make,
        model,
        year: parsedYear,
        trim,
        plateNumber,
        vinMasked,
        mileageKm: parsedMileage,
        fuelType: fuel,
        obdPaired,
        setAsActive,
      };

      const saved =
        mode === "edit" && vehicleId
          ? await driverService.updateVehicle(vehicleId, payload)
          : await driverService.createVehicle(payload);

      notify({
        tone: "success",
        title:
          mode === "edit"
            ? dict.driver.vehicleForm.updatedToast
            : dict.driver.vehicleForm.createdToast,
        description: saved.makeModel,
      });

      router.push(`/${locale}/driver/vehicles/${saved.id}`);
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
      setSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadErrorCode === "NOT_FOUND") {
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

  if (loadErrorCode === "FORBIDDEN") {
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

  if (loadErrorCode === "OTHER") {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadErrorMessage ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadExisting()}
      />
    );
  }

  const hasValidationErrors = Object.keys(errors).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {mode === "edit"
              ? dict.driver.vehicleForm.editTitle
              : dict.driver.vehicleForm.createTitle}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {mode === "edit"
              ? dict.driver.vehicleForm.editSubtitle
              : dict.driver.vehicleForm.createSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link
              href={
                mode === "edit" && vehicleId
                  ? `/${locale}/driver/vehicles/${vehicleId}`
                  : `/${locale}/driver/vehicles`
              }
            >
              <BackIcon className="size-4" />
              <span>{dict.common.back}</span>
            </Link>
          </Button>
          {mode === "edit" && savedVehicle && savedVehicle.id === vehicleId ? (
            <VehicleRemoveButton
              locale={locale}
              dict={dict}
              vehicle={savedVehicle}
              disabled={submitting}
            />
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {mode === "edit"
              ? dict.driver.vehicleForm.editTitle
              : dict.driver.vehicleForm.createTitle}
          </CardTitle>
          <CardDescription>{dict.common.demoNotice}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="space-y-5"
          >
            {hasValidationErrors || submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3.5 text-sm text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{submitError ?? dict.driver.vehicleForm.validationSummary}</span>
              </div>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              <FormField
                id="veh-nickname"
                label={dict.driver.vehicleForm.fieldNickname}
                hint={dict.driver.vehicleForm.fieldNicknameHint}
                error={errors.nickname}
              >
                <Input
                  id="veh-nickname"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  aria-invalid={Boolean(errors.nickname)}
                  aria-describedby={
                    errors.nickname ? "veh-nickname-error" : "veh-nickname-hint"
                  }
                />
              </FormField>

              <FormField
                id="veh-fuel"
                label={dict.driver.vehicleForm.fieldFuelType}
                required
              >
                <Select value={fuelKey} onValueChange={setFuelKey}>
                  <SelectTrigger id="veh-fuel">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FUEL_OPTIONS.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key}>
                        {opt.label(dict)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                id="veh-make"
                label={dict.driver.vehicleForm.fieldMake}
                error={errors.make}
                required
              >
                <Input
                  id="veh-make"
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                  aria-invalid={Boolean(errors.make)}
                  aria-describedby={errors.make ? "veh-make-error" : undefined}
                />
              </FormField>

              <FormField
                id="veh-model"
                label={dict.driver.vehicleForm.fieldModel}
                error={errors.model}
                required
              >
                <Input
                  id="veh-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  aria-invalid={Boolean(errors.model)}
                  aria-describedby={errors.model ? "veh-model-error" : undefined}
                />
              </FormField>

              <FormField
                id="veh-year"
                label={dict.driver.vehicleForm.fieldYear}
                error={errors.year}
                required
              >
                <Input
                  id="veh-year"
                  type="number"
                  min={1980}
                  max={2027}
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  aria-invalid={Boolean(errors.year)}
                  aria-describedby={errors.year ? "veh-year-error" : undefined}
                />
              </FormField>

              <FormField
                id="veh-mileage"
                label={dict.driver.vehicleForm.fieldMileage}
                error={errors.mileageKm}
                required
              >
                <Input
                  id="veh-mileage"
                  type="number"
                  min={0}
                  max={2000000}
                  value={mileageKm}
                  onChange={(e) => setMileageKm(e.target.value)}
                  aria-invalid={Boolean(errors.mileageKm)}
                  aria-describedby={
                    errors.mileageKm ? "veh-mileage-error" : undefined
                  }
                />
              </FormField>

              <FormField
                id="veh-trim"
                label={dict.driver.vehicleForm.fieldTrim}
                error={errors.trim}
              >
                <Input
                  id="veh-trim"
                  value={trim}
                  onChange={(e) => setTrim(e.target.value)}
                  aria-invalid={Boolean(errors.trim)}
                  aria-describedby={errors.trim ? "veh-trim-error" : undefined}
                />
              </FormField>

              <FormField
                id="veh-plate"
                label={dict.driver.vehicleForm.fieldPlate}
                error={errors.plateNumber}
              >
                <Input
                  id="veh-plate"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  aria-invalid={Boolean(errors.plateNumber)}
                  aria-describedby={
                    errors.plateNumber ? "veh-plate-error" : undefined
                  }
                />
              </FormField>

              <FormField
                id="veh-vin"
                label={dict.driver.vehicleForm.fieldVin}
                hint={dict.driver.vehicleForm.fieldVinHint}
                error={errors.vinMasked}
                className="md:col-span-2"
              >
                <Input
                  id="veh-vin"
                  dir="ltr"
                  value={vinMasked}
                  onChange={(e) => setVinMasked(e.target.value)}
                  className="font-mono text-xs"
                  aria-invalid={Boolean(errors.vinMasked)}
                  aria-describedby={
                    errors.vinMasked ? "veh-vin-error" : "veh-vin-hint"
                  }
                />
              </FormField>
            </div>

            <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={obdPaired}
                  onChange={(e) => setObdPaired(e.target.checked)}
                  className="size-4 accent-[var(--brand-primary)]"
                />
                <span>{dict.driver.vehicleForm.fieldObdPaired}</span>
              </label>

              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={setAsActive}
                  onChange={(e) => setSetAsActive(e.target.checked)}
                  className="size-4 accent-[var(--brand-primary)]"
                />
                <span>{dict.driver.vehicleForm.fieldSetActive}</span>
              </label>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Button asChild variant="outline">
                <Link
                  href={
                    mode === "edit" && vehicleId
                      ? `/${locale}/driver/vehicles/${vehicleId}`
                      : `/${locale}/driver/vehicles`
                  }
                >
                  {dict.common.cancel}
                </Link>
              </Button>
              <Button type="submit" disabled={submitting}>
                <Save className="size-4" />
                <span>
                  {mode === "edit"
                    ? dict.driver.vehicleForm.saveAction
                    : dict.driver.vehicleForm.createAction}
                </span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
