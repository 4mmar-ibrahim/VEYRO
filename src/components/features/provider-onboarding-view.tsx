"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  MapPin,
  Phone,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
import { ErrorState, LoadingState } from "@/components/shared/states";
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
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import {
  providerService,
  type ProviderProfileUpdateInput,
  type ProviderWorkspaceData,
} from "@/lib/data/services";
import { cn } from "@/lib/utils";
import {
  type FieldErrors,
  validateCommercialRegRef,
  validateMinLength,
} from "@/lib/validation";
import type {
  Locale,
  OnboardingStatus,
  ServiceCategory,
  StatusTone,
  WorkshopMapRegion,
} from "@/types/veyro";

interface ProviderOnboardingViewProps {
  locale: Locale;
  dict: AppDictionary;
}

export type ExtendedOnboardingStatus = OnboardingStatus | "not_submitted";

export interface ProviderWorkshopFormValues {
  workshopNameEn: string;
  workshopNameAr: string;
  primaryCategoryId: string;
  applicantName: string;
  contactPhone: string;
  whatsappNumber: string;
  contactExt: string;
  governorateEn: string;
  governorateAr: string;
  mapRegion: WorkshopMapRegion;
  addressSummaryEn: string;
  addressSummaryAr: string;
  baysCount: string;
  commercialRegRef: string;
  diagnosticCapabilitiesEn: string;
  diagnosticCapabilitiesAr: string;
  bioEn: string;
  bioAr: string;
}

export type ProviderWorkshopField = keyof ProviderWorkshopFormValues;

export const WORKSHOP_MAP_REGIONS: readonly WorkshopMapRegion[] = [
  "cairo_east",
  "cairo_south",
  "giza",
  "alexandria",
] as const;

const VALID_REGION_SET = new Set<string>(WORKSHOP_MAP_REGIONS);

function isDraftOnboardingStatus(status: ExtendedOnboardingStatus): boolean {
  return status === "draft" || status === "not_submitted";
}

export function toneForOnboardingStatus(
  status: ExtendedOnboardingStatus,
): StatusTone {
  switch (status) {
    case "approved":
      return "healthy";
    case "submitted":
    case "under_review":
      return "info";
    case "rejected":
      return "critical";
    case "draft":
    case "not_submitted":
      return "neutral";
  }
}

export function getOnboardingStatusLabel(
  status: ExtendedOnboardingStatus,
  dict: AppDictionary,
): string {
  return dict.provider.onboardingStatusLabels[status];
}

export function formatWorkspaceTimestamp(
  iso: string | undefined,
  locale: Locale,
  fallback: string,
): string {
  if (!iso) return fallback;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function buildWorkshopFormValues(
  workspace: ProviderWorkspaceData,
  locale: Locale,
): ProviderWorkshopFormValues {
  const { profile, application, ownerUser } = workspace;
  const rawRegion = profile.mapRegion;
  const mapRegion: WorkshopMapRegion =
    rawRegion && VALID_REGION_SET.has(rawRegion) ? rawRegion : "cairo_east";

  return {
    workshopNameEn: profile.workshopName.en,
    workshopNameAr: profile.workshopName.ar,
    primaryCategoryId:
      profile.primaryCategoryId ?? application.primaryCategoryId ?? "",
    applicantName:
      application.applicantName ?? ownerUser.displayName[locale] ?? "",
    contactPhone: profile.contactPhone ?? "",
    whatsappNumber: profile.whatsappNumber ?? "",
    contactExt: profile.contactExt,
    governorateEn: profile.governorate.en,
    governorateAr: profile.governorate.ar,
    mapRegion,
    addressSummaryEn: profile.addressSummary.en,
    addressSummaryAr: profile.addressSummary.ar,
    baysCount: String(profile.baysCount),
    commercialRegRef: application.commercialRegRef,
    diagnosticCapabilitiesEn: application.diagnosticCapabilities.en,
    diagnosticCapabilitiesAr: application.diagnosticCapabilities.ar,
    bioEn: profile.bio?.en ?? "",
    bioAr: profile.bio?.ar ?? "",
  };
}

export function areWorkshopFormValuesEqual(
  a: ProviderWorkshopFormValues,
  b: ProviderWorkshopFormValues,
): boolean {
  return (
    a.workshopNameEn === b.workshopNameEn &&
    a.workshopNameAr === b.workshopNameAr &&
    a.primaryCategoryId === b.primaryCategoryId &&
    a.applicantName === b.applicantName &&
    a.contactPhone === b.contactPhone &&
    a.whatsappNumber === b.whatsappNumber &&
    a.contactExt === b.contactExt &&
    a.governorateEn === b.governorateEn &&
    a.governorateAr === b.governorateAr &&
    a.mapRegion === b.mapRegion &&
    a.addressSummaryEn === b.addressSummaryEn &&
    a.addressSummaryAr === b.addressSummaryAr &&
    a.baysCount === b.baysCount &&
    a.commercialRegRef === b.commercialRegRef &&
    a.diagnosticCapabilitiesEn === b.diagnosticCapabilitiesEn &&
    a.diagnosticCapabilitiesAr === b.diagnosticCapabilitiesAr &&
    a.bioEn === b.bioEn &&
    a.bioAr === b.bioAr
  );
}

function isValidPhoneValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\+?[0-9\s\-()]{8,18}$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15;
}

export function validateWorkshopFormValues(
  values: ProviderWorkshopFormValues,
  locale: Locale,
  dict: AppDictionary,
): FieldErrors<ProviderWorkshopField> {
  const v = dict.provider.onboarding.validation;
  const f = dict.provider.onboarding.fields;
  const nextErrors: FieldErrors<ProviderWorkshopField> = {};

  if (values.workshopNameEn.trim().length < 3) {
    nextErrors.workshopNameEn = v.workshopNameEnRequired;
  }
  if (values.workshopNameAr.trim().length < 3) {
    nextErrors.workshopNameAr = v.workshopNameArRequired;
  }
  if (!values.primaryCategoryId.trim()) {
    nextErrors.primaryCategoryId = v.primaryCategoryRequired;
  }
  if (values.applicantName.trim().length < 2) {
    nextErrors.applicantName = v.applicantNameRequired;
  }
  if (!isValidPhoneValue(values.contactPhone)) {
    nextErrors.contactPhone = v.phoneInvalid;
  }
  if (
    values.whatsappNumber.trim().length > 0 &&
    !isValidPhoneValue(values.whatsappNumber)
  ) {
    nextErrors.whatsappNumber = v.whatsappInvalid;
  }
  const extError = validateMinLength(values.contactExt, 3, locale, f.contactExt);
  if (extError) {
    nextErrors.contactExt = extError;
  }
  if (values.governorateEn.trim().length < 2) {
    nextErrors.governorateEn = v.governorateRequired;
  }
  if (values.governorateAr.trim().length < 2) {
    nextErrors.governorateAr = v.governorateRequired;
  }
  if (!VALID_REGION_SET.has(values.mapRegion)) {
    nextErrors.mapRegion =
      locale === "ar"
        ? "يرجى اختيار نطاق التغطية."
        : "Please select a coverage region.";
  }
  if (values.addressSummaryEn.trim().length < 6) {
    nextErrors.addressSummaryEn = v.addressRequired;
  }
  if (
    values.addressSummaryAr.trim().length > 0 &&
    values.addressSummaryAr.trim().length < 6
  ) {
    nextErrors.addressSummaryAr = v.addressRequired;
  }

  const parsedBays = Number(values.baysCount);
  if (
    values.baysCount.trim().length === 0 ||
    !Number.isFinite(parsedBays) ||
    !Number.isInteger(parsedBays) ||
    parsedBays < 1 ||
    parsedBays > 40
  ) {
    nextErrors.baysCount =
      locale === "ar"
        ? "يجب أن يكون عدد مسارات الصيانة رقماً صحيحاً بين 1 و40."
        : "Service bays count must be a whole number between 1 and 40.";
  }

  const regError = validateCommercialRegRef(values.commercialRegRef, locale);
  if (regError) {
    nextErrors.commercialRegRef = v.commercialRegInvalid;
  }

  if (values.diagnosticCapabilitiesEn.trim().length < 8) {
    nextErrors.diagnosticCapabilitiesEn = v.capabilitiesRequired;
  }
  if (
    values.diagnosticCapabilitiesAr.trim().length > 0 &&
    values.diagnosticCapabilitiesAr.trim().length < 8
  ) {
    nextErrors.diagnosticCapabilitiesAr = v.capabilitiesRequired;
  }

  if (values.bioEn.trim().length > 600) {
    nextErrors.bioEn =
      locale === "ar"
        ? "يجب ألا تتجاوز النبذة الإنجليزية 600 حرف."
        : "English bio must be 600 characters or fewer.";
  }
  if (values.bioAr.trim().length > 600) {
    nextErrors.bioAr =
      locale === "ar"
        ? "يجب ألا تتجاوز النبذة العربية 600 حرف."
        : "Arabic bio must be 600 characters or fewer.";
  }

  return nextErrors;
}

export function toProviderProfileUpdateInput(
  values: ProviderWorkshopFormValues,
): ProviderProfileUpdateInput {
  return {
    workshopNameEn: values.workshopNameEn.trim(),
    workshopNameAr: values.workshopNameAr.trim(),
    primaryCategoryId: values.primaryCategoryId.trim() || undefined,
    applicantName: values.applicantName.trim(),
    contactPhone: values.contactPhone.trim(),
    whatsappNumber: values.whatsappNumber.trim() || undefined,
    contactExt: values.contactExt.trim(),
    governorateEn: values.governorateEn.trim(),
    governorateAr: values.governorateAr.trim(),
    mapRegion: values.mapRegion,
    addressSummary: values.addressSummaryEn.trim(),
    addressSummaryAr:
      values.addressSummaryAr.trim() || values.addressSummaryEn.trim(),
    baysCount: Number(values.baysCount),
    commercialRegRef: values.commercialRegRef.trim().toUpperCase(),
    diagnosticCapabilities: values.diagnosticCapabilitiesEn.trim(),
    diagnosticCapabilitiesAr:
      values.diagnosticCapabilitiesAr.trim() ||
      values.diagnosticCapabilitiesEn.trim(),
    bioEn: values.bioEn.trim() || undefined,
    bioAr: values.bioAr.trim() || undefined,
  };
}

const FIELD_INPUT_IDS: Record<ProviderWorkshopField, string> = {
  workshopNameEn: "pw-workshop-name-en",
  workshopNameAr: "pw-workshop-name-ar",
  primaryCategoryId: "pw-primary-category",
  applicantName: "pw-applicant-name",
  contactPhone: "pw-contact-phone",
  whatsappNumber: "pw-whatsapp-number",
  contactExt: "pw-contact-ext",
  governorateEn: "pw-governorate-en",
  governorateAr: "pw-governorate-ar",
  mapRegion: "pw-map-region",
  addressSummaryEn: "pw-address-en",
  addressSummaryAr: "pw-address-ar",
  baysCount: "pw-bays-count",
  commercialRegRef: "pw-commercial-reg",
  diagnosticCapabilitiesEn: "pw-capabilities-en",
  diagnosticCapabilitiesAr: "pw-capabilities-ar",
  bioEn: "pw-bio-en",
  bioAr: "pw-bio-ar",
};

const TEXTAREA_CLASS =
  "flex min-h-[84px] w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-50";

interface ProviderWorkshopFormFieldsProps {
  locale: Locale;
  dict: AppDictionary;
  values: ProviderWorkshopFormValues;
  categories: ServiceCategory[];
  errors: FieldErrors<ProviderWorkshopField>;
  disabled?: boolean;
  errorSummaryRef: React.RefObject<HTMLDivElement | null>;
  onChange: <K extends ProviderWorkshopField>(
    field: K,
    value: ProviderWorkshopFormValues[K],
  ) => void;
}

export function ProviderWorkshopFormFields({
  locale,
  dict,
  values,
  categories,
  errors,
  disabled = false,
  errorSummaryRef,
  onChange,
}: ProviderWorkshopFormFieldsProps) {
  const f = dict.provider.onboarding.fields;
  const v = dict.provider.onboarding.validation;

  const fieldLabels: Record<ProviderWorkshopField, string> = {
    workshopNameEn: f.workshopNameEn,
    workshopNameAr: f.workshopNameAr,
    primaryCategoryId: f.primaryCategory,
    applicantName: f.applicantName,
    contactPhone: f.contactPhone,
    whatsappNumber: f.whatsappNumber,
    contactExt: f.contactExt,
    governorateEn: f.governorateEn,
    governorateAr: f.governorateAr,
    mapRegion: f.mapRegion,
    addressSummaryEn: f.addressSummaryEn,
    addressSummaryAr: f.addressSummaryAr,
    baysCount: f.baysCount,
    commercialRegRef: f.commercialRegRef,
    diagnosticCapabilitiesEn: f.diagnosticCapabilitiesEn,
    diagnosticCapabilitiesAr: f.diagnosticCapabilitiesAr,
    bioEn: f.bioEn,
    bioAr: f.bioAr,
  };

  const errorEntries = (
    Object.entries(errors) as Array<[ProviderWorkshopField, string | undefined]>
  ).filter((entry): entry is [ProviderWorkshopField, string] =>
    Boolean(entry[1]),
  );

  return (
    <div className="space-y-6">
      {errorEntries.length > 0 ? (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-[var(--status-critical-text)] outline-none"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-2 text-sm">
              <p className="font-semibold">{v.fixErrorsSummary}</p>
              <ul className="list-disc space-y-1 ps-5 text-xs">
                {errorEntries.map(([field, message]) => (
                  <li key={field}>
                    <button
                      type="button"
                      onClick={() => {
                        const target = document.getElementById(
                          FIELD_INPUT_IDS[field],
                        );
                        target?.focus();
                      }}
                      className="text-start underline underline-offset-2 hover:opacity-80 cursor-pointer"
                    >
                      <span className="font-semibold">{fieldLabels[field]}:</span>{" "}
                      <span>{message}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {/* Section 1: Workshop Identity & Registration */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>
              {locale === "ar"
                ? "هوية المركز والتسجيل التجاري"
                : "Workshop Identity & Registration"}
            </CardTitle>
          </div>
          <CardDescription>
            {locale === "ar"
              ? "الاسم الثنائي اللغة، التصنيف الرئيسي، السعة التشغيلية، ومرجع السجل التجاري."
              : "Bilingual workshop name, primary category, service bay capacity, and commercial registration reference."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <FormField
            id={FIELD_INPUT_IDS.workshopNameEn}
            label={f.workshopNameEn}
            error={errors.workshopNameEn}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.workshopNameEn}
              dir="ltr"
              disabled={disabled}
              placeholder={f.workshopNameEnPlaceholder}
              value={values.workshopNameEn}
              onChange={(e) => onChange("workshopNameEn", e.target.value)}
              aria-invalid={Boolean(errors.workshopNameEn)}
              aria-describedby={
                errors.workshopNameEn
                  ? `${FIELD_INPUT_IDS.workshopNameEn}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.workshopNameAr}
            label={f.workshopNameAr}
            error={errors.workshopNameAr}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.workshopNameAr}
              dir="rtl"
              disabled={disabled}
              placeholder={f.workshopNameArPlaceholder}
              value={values.workshopNameAr}
              onChange={(e) => onChange("workshopNameAr", e.target.value)}
              aria-invalid={Boolean(errors.workshopNameAr)}
              aria-describedby={
                errors.workshopNameAr
                  ? `${FIELD_INPUT_IDS.workshopNameAr}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.primaryCategoryId}
            label={f.primaryCategory}
            error={errors.primaryCategoryId}
            required
          >
            <Select
              value={values.primaryCategoryId}
              onValueChange={(next) => onChange("primaryCategoryId", next)}
              disabled={disabled || !categories.some((category) => category.active)}
            >
              <SelectTrigger
                id={FIELD_INPUT_IDS.primaryCategoryId}
                aria-invalid={Boolean(errors.primaryCategoryId)}
                aria-describedby={
                  errors.primaryCategoryId
                    ? `${FIELD_INPUT_IDS.primaryCategoryId}-error`
                    : undefined
                }
              >
                <SelectValue placeholder={f.selectCategoryPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                {categories.filter((cat) => cat.active).map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name[locale]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!categories.some((category) => category.active) ? (
              <p className="text-sm text-[var(--text-muted)]">
                {locale === "ar" ? "مفيش تصنيفات متاحة حالياً. تواصل مع الإدارة لتفعيل تصنيف للمركز." : "No categories are available. Ask an administrator to enable a workshop category."}
              </p>
            ) : null}
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id={FIELD_INPUT_IDS.baysCount}
              label={f.baysCount}
              error={errors.baysCount}
              required
            >
              <Input
                id={FIELD_INPUT_IDS.baysCount}
                type="number"
                min={1}
                max={40}
                disabled={disabled}
                value={values.baysCount}
                onChange={(e) => onChange("baysCount", e.target.value)}
                aria-invalid={Boolean(errors.baysCount)}
                aria-describedby={
                  errors.baysCount
                    ? `${FIELD_INPUT_IDS.baysCount}-error`
                    : undefined
                }
              />
            </FormField>

            <FormField
              id={FIELD_INPUT_IDS.commercialRegRef}
              label={f.commercialRegRef}
              error={errors.commercialRegRef}
              required
            >
              <Input
                id={FIELD_INPUT_IDS.commercialRegRef}
                dir="ltr"
                disabled={disabled}
                placeholder={f.commercialRegRefPlaceholder}
                value={values.commercialRegRef}
                onChange={(e) => onChange("commercialRegRef", e.target.value)}
                className="font-mono text-xs"
                aria-invalid={Boolean(errors.commercialRegRef)}
                aria-describedby={
                  errors.commercialRegRef
                    ? `${FIELD_INPUT_IDS.commercialRegRef}-error`
                    : undefined
                }
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Applicant & Direct Contact */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Phone className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>
              {locale === "ar"
                ? "مقدم الطلب وقنوات التواصل المباشر"
                : "Applicant & Direct Contact Channels"}
            </CardTitle>
          </div>
          <CardDescription>
            {locale === "ar"
              ? "بيانات المسؤول عن الطلب وأرقام الهاتف وواتساب والتحويلة الداخلية للمركز."
              : "Primary workshop applicant and verified phone, WhatsApp, and internal desk extension."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <FormField
            id={FIELD_INPUT_IDS.applicantName}
            label={f.applicantName}
            error={errors.applicantName}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.applicantName}
              disabled={disabled}
              placeholder={f.applicantNamePlaceholder}
              value={values.applicantName}
              onChange={(e) => onChange("applicantName", e.target.value)}
              aria-invalid={Boolean(errors.applicantName)}
              aria-describedby={
                errors.applicantName
                  ? `${FIELD_INPUT_IDS.applicantName}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.contactExt}
            label={f.contactExt}
            error={errors.contactExt}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.contactExt}
              dir="ltr"
              disabled={disabled}
              placeholder={f.contactExtPlaceholder}
              value={values.contactExt}
              onChange={(e) => onChange("contactExt", e.target.value)}
              className="font-mono text-xs"
              aria-invalid={Boolean(errors.contactExt)}
              aria-describedby={
                errors.contactExt
                  ? `${FIELD_INPUT_IDS.contactExt}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.contactPhone}
            label={f.contactPhone}
            error={errors.contactPhone}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.contactPhone}
              type="tel"
              dir="ltr"
              disabled={disabled}
              placeholder={f.contactPhonePlaceholder}
              value={values.contactPhone}
              onChange={(e) => onChange("contactPhone", e.target.value)}
              className="font-mono text-xs"
              aria-invalid={Boolean(errors.contactPhone)}
              aria-describedby={
                errors.contactPhone
                  ? `${FIELD_INPUT_IDS.contactPhone}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.whatsappNumber}
            label={f.whatsappNumber}
            error={errors.whatsappNumber}
          >
            <Input
              id={FIELD_INPUT_IDS.whatsappNumber}
              type="tel"
              dir="ltr"
              disabled={disabled}
              placeholder={f.whatsappNumberPlaceholder}
              value={values.whatsappNumber}
              onChange={(e) => onChange("whatsappNumber", e.target.value)}
              className="font-mono text-xs"
              aria-invalid={Boolean(errors.whatsappNumber)}
              aria-describedby={
                errors.whatsappNumber
                  ? `${FIELD_INPUT_IDS.whatsappNumber}-error`
                  : undefined
              }
            />
          </FormField>
        </CardContent>
      </Card>

      {/* Section 3: Operating Location & Coverage Region */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>
              {locale === "ar"
                ? "موقع التشغيل ونطاق التغطية"
                : "Operating Location & Map Region"}
            </CardTitle>
          </div>
          <CardDescription>
            {locale === "ar"
              ? "المحافظة والمنطقة، نطاق التغطية على خريطة مصر، وملخص العنوان ثنائي اللغة."
              : "Bilingual governorate/area, Egypt map region selector, and street address summary."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <FormField
            id={FIELD_INPUT_IDS.mapRegion}
            label={f.mapRegion}
            error={errors.mapRegion}
            required
            className="md:col-span-2"
          >
            <Select
              value={values.mapRegion}
              onValueChange={(next) =>
                onChange("mapRegion", next as WorkshopMapRegion)
              }
              disabled={disabled}
            >
              <SelectTrigger
                id={FIELD_INPUT_IDS.mapRegion}
                aria-invalid={Boolean(errors.mapRegion)}
                aria-describedby={
                  errors.mapRegion
                    ? `${FIELD_INPUT_IDS.mapRegion}-error`
                    : undefined
                }
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WORKSHOP_MAP_REGIONS.map((region) => (
                  <SelectItem key={region} value={region}>
                    {dict.provider.onboarding.regions[region]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.governorateEn}
            label={f.governorateEn}
            error={errors.governorateEn}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.governorateEn}
              dir="ltr"
              disabled={disabled}
              placeholder={f.governorateEnPlaceholder}
              value={values.governorateEn}
              onChange={(e) => onChange("governorateEn", e.target.value)}
              aria-invalid={Boolean(errors.governorateEn)}
              aria-describedby={
                errors.governorateEn
                  ? `${FIELD_INPUT_IDS.governorateEn}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.governorateAr}
            label={f.governorateAr}
            error={errors.governorateAr}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.governorateAr}
              dir="rtl"
              disabled={disabled}
              placeholder={f.governorateArPlaceholder}
              value={values.governorateAr}
              onChange={(e) => onChange("governorateAr", e.target.value)}
              aria-invalid={Boolean(errors.governorateAr)}
              aria-describedby={
                errors.governorateAr
                  ? `${FIELD_INPUT_IDS.governorateAr}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.addressSummaryEn}
            label={f.addressSummaryEn}
            error={errors.addressSummaryEn}
            required
          >
            <Input
              id={FIELD_INPUT_IDS.addressSummaryEn}
              dir="ltr"
              disabled={disabled}
              placeholder={f.addressSummaryPlaceholder}
              value={values.addressSummaryEn}
              onChange={(e) => onChange("addressSummaryEn", e.target.value)}
              aria-invalid={Boolean(errors.addressSummaryEn)}
              aria-describedby={
                errors.addressSummaryEn
                  ? `${FIELD_INPUT_IDS.addressSummaryEn}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.addressSummaryAr}
            label={f.addressSummaryAr}
            error={errors.addressSummaryAr}
          >
            <Input
              id={FIELD_INPUT_IDS.addressSummaryAr}
              dir="rtl"
              disabled={disabled}
              placeholder={f.addressSummaryPlaceholder}
              value={values.addressSummaryAr}
              onChange={(e) => onChange("addressSummaryAr", e.target.value)}
              aria-invalid={Boolean(errors.addressSummaryAr)}
              aria-describedby={
                errors.addressSummaryAr
                  ? `${FIELD_INPUT_IDS.addressSummaryAr}-error`
                  : undefined
              }
            />
          </FormField>
        </CardContent>
      </Card>

      {/* Section 4: Diagnostic Capabilities & Workshop Bio */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Wrench className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>
              {locale === "ar"
                ? "قدرات التشخيص والنبذة التعريفية"
                : "Diagnostic Capabilities & Workshop Bio"}
            </CardTitle>
          </div>
          <CardDescription>
            {locale === "ar"
              ? "تفاصيل الأجهزة والأنظمة المدعومة بالإضافة إلى نبذة اختيارية ثنائية اللغة."
              : "Supported OBD-II/diagnostic tooling and an optional bilingual workshop overview."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <FormField
            id={FIELD_INPUT_IDS.diagnosticCapabilitiesEn}
            label={f.diagnosticCapabilitiesEn}
            error={errors.diagnosticCapabilitiesEn}
            required
          >
            <textarea
              id={FIELD_INPUT_IDS.diagnosticCapabilitiesEn}
              dir="ltr"
              disabled={disabled}
              placeholder={f.diagnosticCapabilitiesPlaceholder}
              value={values.diagnosticCapabilitiesEn}
              onChange={(e) =>
                onChange("diagnosticCapabilitiesEn", e.target.value)
              }
              className={TEXTAREA_CLASS}
              aria-invalid={Boolean(errors.diagnosticCapabilitiesEn)}
              aria-describedby={
                errors.diagnosticCapabilitiesEn
                  ? `${FIELD_INPUT_IDS.diagnosticCapabilitiesEn}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.diagnosticCapabilitiesAr}
            label={f.diagnosticCapabilitiesAr}
            error={errors.diagnosticCapabilitiesAr}
          >
            <textarea
              id={FIELD_INPUT_IDS.diagnosticCapabilitiesAr}
              dir="rtl"
              disabled={disabled}
              placeholder={f.diagnosticCapabilitiesPlaceholder}
              value={values.diagnosticCapabilitiesAr}
              onChange={(e) =>
                onChange("diagnosticCapabilitiesAr", e.target.value)
              }
              className={TEXTAREA_CLASS}
              aria-invalid={Boolean(errors.diagnosticCapabilitiesAr)}
              aria-describedby={
                errors.diagnosticCapabilitiesAr
                  ? `${FIELD_INPUT_IDS.diagnosticCapabilitiesAr}-error`
                  : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.bioEn}
            label={f.bioEn}
            error={errors.bioEn}
          >
            <textarea
              id={FIELD_INPUT_IDS.bioEn}
              dir="ltr"
              disabled={disabled}
              placeholder={f.bioPlaceholder}
              value={values.bioEn}
              onChange={(e) => onChange("bioEn", e.target.value)}
              className={TEXTAREA_CLASS}
              aria-invalid={Boolean(errors.bioEn)}
              aria-describedby={
                errors.bioEn ? `${FIELD_INPUT_IDS.bioEn}-error` : undefined
              }
            />
          </FormField>

          <FormField
            id={FIELD_INPUT_IDS.bioAr}
            label={f.bioAr}
            error={errors.bioAr}
          >
            <textarea
              id={FIELD_INPUT_IDS.bioAr}
              dir="rtl"
              disabled={disabled}
              placeholder={f.bioPlaceholder}
              value={values.bioAr}
              onChange={(e) => onChange("bioAr", e.target.value)}
              className={TEXTAREA_CLASS}
              aria-invalid={Boolean(errors.bioAr)}
              aria-describedby={
                errors.bioAr ? `${FIELD_INPUT_IDS.bioAr}-error` : undefined
              }
            />
          </FormField>
        </CardContent>
      </Card>
    </div>
  );
}

const EMPTY_VALUES: ProviderWorkshopFormValues = {
  workshopNameEn: "",
  workshopNameAr: "",
  primaryCategoryId: "",
  applicantName: "",
  contactPhone: "",
  whatsappNumber: "",
  contactExt: "",
  governorateEn: "",
  governorateAr: "",
  mapRegion: "cairo_east",
  addressSummaryEn: "",
  addressSummaryAr: "",
  baysCount: "4",
  commercialRegRef: "",
  diagnosticCapabilitiesEn: "",
  diagnosticCapabilitiesAr: "",
  bioEn: "",
  bioAr: "",
};

export function ProviderOnboardingView({
  locale,
  dict,
}: ProviderOnboardingViewProps) {
  const { notify } = useFeedback();
  const ArrowIcon = locale === "ar" ? ArrowLeft : ArrowRight;

  const [workspace, setWorkspace] = React.useState<ProviderWorkspaceData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [values, setValues] =
    React.useState<ProviderWorkshopFormValues>(EMPTY_VALUES);
  const [baseline, setBaseline] =
    React.useState<ProviderWorkshopFormValues>(EMPTY_VALUES);
  const [errors, setErrors] = React.useState<
    FieldErrors<ProviderWorkshopField>
  >({});
  const [actionBanner, setActionBanner] = React.useState<{
    tone: "success" | "error";
    title: string;
    description?: string;
  } | null>(null);

  const errorSummaryRef = React.useRef<HTMLDivElement | null>(null);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await providerService.getWorkspace();
      const initial = buildWorkshopFormValues(data, locale);
      setWorkspace(data);
      setValues(initial);
      setBaseline(initial);
      setErrors({});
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

  const isDirty = React.useMemo(
    () => Boolean(workspace) && !areWorkshopFormValuesEqual(values, baseline),
    [baseline, values, workspace],
  );

  React.useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const handleFieldChange = <K extends ProviderWorkshopField>(
    field: K,
    value: ProviderWorkshopFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (actionBanner) {
      setActionBanner(null);
    }
  };

  const handlePersist = async (submitForReview: boolean) => {
    const nextErrors = validateWorkshopFormValues(values, locale, dict);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setActionBanner(null);
      window.requestAnimationFrame(() => {
        errorSummaryRef.current?.focus();
      });
      return;
    }

    setSaving(true);
    setActionBanner(null);
    try {
      await providerService.saveOnboardingProfile(
        toProviderProfileUpdateInput(values),
        submitForReview,
      );
      await loadWorkspace();
      const successTitle = submitForReview
        ? dict.provider.onboarding.toasts.submitted
        : dict.provider.onboarding.toasts.draftSaved;
      setActionBanner({
        tone: "success",
        title: successTitle,
      });
      notify({
        tone: "success",
        title: successTitle,
      });
    } catch (err) {
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setActionBanner({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingState rows={5} />;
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

  const status: ExtendedOnboardingStatus = workspace.application.status;
  const isPending = status === "submitted" || status === "under_review";
  const isApproved = status === "approved";
  const isRejected = status === "rejected";
  const isDraftLike = isDraftOnboardingStatus(status);
  const canSubmit = isDraftLike || isRejected;

  const statusTone = toneForOnboardingStatus(status);
  const statusLabel = getOnboardingStatusLabel(status, dict);

  const bannerConfig = isApproved
    ? {
        border: "border-[var(--status-healthy-border)]",
        bg: "bg-[var(--status-healthy-bg)]",
        text: "text-[var(--status-healthy-text)]",
        Icon: ShieldCheck,
        title: dict.provider.onboarding.banners.approvedTitle,
        description: dict.provider.onboarding.banners.approvedDesc,
      }
    : isPending
      ? {
          border: "border-[var(--status-info-border)]",
          bg: "bg-[var(--status-info-bg)]",
          text: "text-[var(--status-info-text)]",
          Icon: Clock,
          title: dict.provider.onboarding.banners.pendingTitle,
          description: dict.provider.onboarding.banners.pendingDesc,
        }
      : isRejected
        ? {
            border: "border-[var(--status-critical-border)]",
            bg: "bg-[var(--status-critical-bg)]",
            text: "text-[var(--status-critical-text)]",
            Icon: AlertTriangle,
            title: dict.provider.onboarding.banners.rejectedTitle,
            description: dict.provider.onboarding.banners.rejectedDesc,
          }
        : {
            border: "border-[var(--status-warning-border)]",
            bg: "bg-[var(--status-warning-bg)]",
            text: "text-[var(--status-warning-text)]",
            Icon: Sparkles,
            title: dict.provider.onboarding.banners.draftTitle,
            description: dict.provider.onboarding.banners.draftDesc,
          };

  const BannerIcon = bannerConfig.Icon;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {dict.provider.onboarding.onboardingPageTitle}
            </h1>
            <StatusChip tone={statusTone}>{statusLabel}</StatusChip>
            {isDirty ? (
              <StatusChip tone="warning">
                {locale === "ar" ? "تغييرات غير محفوظة" : "Unsaved Changes"}
              </StatusChip>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {dict.provider.onboarding.onboardingPageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider`}>
              {dict.provider.nav.dashboard}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider/profile`}>
              {dict.provider.onboarding.actions.goToProfile}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider/services`}>
              {dict.provider.onboarding.actions.goToServices}
            </Link>
          </Button>
        </div>
      </div>

      {/* Status & Next Action Banner */}
      <Card className={cn(bannerConfig.border, bannerConfig.bg)}>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className={cn("flex items-start gap-3", bannerConfig.text)}>
              <BannerIcon className="mt-0.5 size-5 shrink-0" />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">
                    {bannerConfig.title}
                  </h2>
                  <StatusChip tone={statusTone}>{statusLabel}</StatusChip>
                </div>
                <p className="text-sm leading-relaxed opacity-95">
                  {bannerConfig.description}
                </p>
              </div>
            </div>
          </div>

          {isDraftLike ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-xs text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)]">
                {locale === "ar"
                  ? "متطلبات إرسال طلب الانضمام:"
                  : "Required before submitting for Admin review:"}
              </p>
              <ul className="mt-1.5 grid gap-1 sm:grid-cols-2 list-disc ps-4">
                <li>
                  {locale === "ar"
                    ? "اسم المركز بالإنجليزية والعربية والتصنيف الرئيسي"
                    : "Bilingual workshop name & primary service category"}
                </li>
                <li>
                  {locale === "ar"
                    ? "بيانات مقدم الطلب، الهاتف، والتحويلة الداخلية"
                    : "Applicant name, direct phone, and internal extension"}
                </li>
                <li>
                  {locale === "ar"
                    ? "المحافظة ثنائية اللغة، نطاق الخريطة، والعنوان"
                    : "Bilingual governorate, Egypt map region, and address"}
                </li>
                <li>
                  {locale === "ar"
                    ? "عدد مسارات الصيانة، مرجع السجل التجاري، وقدرات التشخيص"
                    : "Service bays count, commercial registration ref, and capabilities"}
                </li>
              </ul>
            </div>
          ) : null}

          {isPending ? (
            <div className="space-y-3">
              <div className="rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--bg-surface)] p-3.5 text-xs text-[var(--text-secondary)]">
                {dict.provider.revisionClarity.approvalRequiredBeforeSubmit}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href={`/${locale}/provider/services`}>
                    <span>{dict.provider.onboarding.actions.goToServices}</span>
                    <ArrowIcon className="size-3.5" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/${locale}/provider/profile`}>
                    <span>{dict.provider.onboarding.actions.goToProfile}</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}

          {isApproved ? (
            <div className="space-y-3">
              <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--bg-surface)] p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-[var(--text-muted)]">
                    {dict.provider.onboarding.fields.commercialRegRef}
                  </span>
                  <p
                    dir="ltr"
                    className="mt-0.5 inline-block font-mono font-semibold text-[var(--text-primary)]"
                  >
                    {workspace.application.commercialRegRef}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--text-muted)]">
                    {dict.provider.onboarding.submittedAtLabel}
                  </span>
                  <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    {formatWorkspaceTimestamp(
                      workspace.application.submittedAt,
                      locale,
                      dict.provider.onboarding.notSubmittedYet,
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--text-muted)]">
                    {dict.provider.onboarding.reviewedAtLabel}
                  </span>
                  <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    {formatWorkspaceTimestamp(
                      workspace.application.updatedAt,
                      locale,
                      dict.provider.onboarding.notSubmittedYet,
                    )}
                  </p>
                </div>
              </div>

              {workspace.application.reviewerNote ? (
                <div className="rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--bg-surface)] p-3.5 text-sm">
                  <p className="text-xs font-semibold text-[var(--status-healthy-text)]">
                    {dict.provider.onboarding.reviewerNoteLabel}
                  </p>
                  <p className="mt-1 text-[var(--text-primary)]">
                    {workspace.application.reviewerNote[locale]}
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href={`/${locale}/provider/services/new`}>
                    <Plus className="size-3.5" />
                    <span>{dict.provider.dashboard.actionCreateService}</span>
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/${locale}/provider/services`}>
                    <span>{dict.provider.onboarding.actions.goToServices}</span>
                    <ArrowIcon className="size-3.5" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/${locale}/provider/profile`}>
                    <span>{dict.provider.onboarding.actions.goToProfile}</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : null}

          {isRejected ? (
            <div className="space-y-3">
              <div className="rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--bg-surface)] p-4 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--status-critical-text)]">
                  {dict.provider.onboarding.reviewerNoteLabel}
                </p>
                <p className="mt-1 font-medium text-[var(--text-primary)]">
                  {workspace.application.reviewerNote
                    ? workspace.application.reviewerNote[locale]
                    : locale === "ar"
                      ? "راجع الحقول أدناه وحدّث البيانات المطلوبة قبل إعادة الإرسال."
                      : "Please review your workshop details below and update the required fields before resubmitting."}
                </p>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Application Summary Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="size-4 text-[var(--brand-primary)]" />
              <CardTitle>{dict.provider.onboarding.applicationMetaTitle}</CardTitle>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {workspace.application.id}
            </span>
          </div>
          <CardDescription>
            {`${workspace.profile.workshopName[locale]} · ${workspace.ownerUser.displayName[locale]} (${workspace.ownerUser.handle})`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              {dict.provider.dashboard.kpiOnboardingStatus}
            </p>
            <div className="mt-1">
              <StatusChip tone={statusTone}>{statusLabel}</StatusChip>
            </div>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              {dict.provider.onboarding.submittedAtLabel}
            </p>
            <p className="mt-1 font-medium text-[var(--text-primary)]">
              {isDraftLike
                ? dict.provider.onboarding.notSubmittedYet
                : formatWorkspaceTimestamp(
                    workspace.application.submittedAt,
                    locale,
                    dict.provider.onboarding.notSubmittedYet,
                  )}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              {dict.provider.onboarding.reviewedAtLabel}
            </p>
            <p className="mt-1 font-medium text-[var(--text-primary)]">
              {isDraftLike || isPending
                ? dict.provider.onboarding.notSubmittedYet
                : formatWorkspaceTimestamp(
                    workspace.application.updatedAt,
                    locale,
                    dict.provider.onboarding.notSubmittedYet,
                  )}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Inline Feedback Banner after save/submit */}
      {actionBanner ? (
        <Card
          role={actionBanner.tone === "error" ? "alert" : "status"}
          className={
            actionBanner.tone === "success"
              ? "border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)]"
              : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
          }
        >
          <CardContent
            className={cn(
              "flex items-start gap-2.5 p-4 text-sm",
              actionBanner.tone === "success"
                ? "text-[var(--status-healthy-text)]"
                : "text-[var(--status-critical-text)]",
            )}
          >
            {actionBanner.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            )}
            <div>
              <p className="font-semibold">{actionBanner.title}</p>
              {actionBanner.description ? (
                <p className="mt-0.5 text-xs">{actionBanner.description}</p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Onboarding Application Form */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void handlePersist(canSubmit);
        }}
        className="space-y-6"
      >
        <ProviderWorkshopFormFields
          locale={locale}
          dict={dict}
          values={values}
          categories={workspace.categories}
          errors={errors}
          disabled={saving}
          errorSummaryRef={errorSummaryRef}
          onChange={handleFieldChange}
        />

        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[var(--text-muted)]">
              {isDraftLike
                ? locale === "ar"
                  ? "احفظ التعديلات كمسودة أو أرسل الطلب للمراجعة."
                  : "Save changes privately as a draft or submit your application for Admin moderation."
                : isRejected
                  ? locale === "ar"
                    ? "حدّث الحقول المطلوبة ثم أعد إرسال الطلب لمراجعة المشرف."
                    : "Update the requested details and resubmit your application for Admin review."
                  : locale === "ar"
                    ? "تُحدّث التعديلات ملف مركزك وطلب الانضمام دون تغيير حالة المراجعة الحالية."
                    : "Saving updates your workshop profile and application details without altering your active review status."}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant={canSubmit ? "outline" : "primary"}
                disabled={saving}
                onClick={() => void handlePersist(false)}
              >
                <Save className="size-4" />
                <span>
                  {canSubmit
                    ? dict.provider.onboarding.actions.saveDraft
                    : dict.provider.onboarding.actions.saveProfile}
                </span>
              </Button>

              {canSubmit ? (
                <Button type="submit" disabled={saving}>
                  <Send className="size-4" />
                  <span>
                    {isRejected
                      ? dict.provider.onboarding.actions.resubmitApplication
                      : dict.provider.onboarding.actions.submitApplication}
                  </span>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
