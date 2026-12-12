"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  FileWarning,
  ImagePlus,
  Info,
  Lock,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  ProviderServicePreviewModal,
  type ProviderServicePreviewData,
} from "@/components/features/provider-service-preview-modal";
import {
  DEFAULT_SERVICE_IMAGE_URL,
  getPresetLabelFromDict,
  isPresetServiceImageUrl,
  readServiceImageFile,
  SERVICE_MEDIA_PRESETS,
  validateServiceImageInput,
} from "@/components/features/provider-service-media";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
  type ProviderServiceDetailData,
  type ProviderWorkspaceData,
} from "@/lib/data/services";
import { cn } from "@/lib/utils";
import { type FieldErrors, validateIntegerRange, validateMinLength } from "@/lib/validation";
import type {
  Locale,
  ProviderProfile,
  ProviderService,
  ServiceCategory,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  ServiceRevision,
  StatusTone,
} from "@/types/veyro";

interface ProviderServiceEditorProps {
  locale: Locale;
  dict: AppDictionary;
  mode: "create" | "edit";
  serviceId?: string;
}

type EditorField =
  | "categoryId"
  | "titleEn"
  | "titleAr"
  | "descriptionEn"
  | "descriptionAr"
  | "priceEgp"
  | "estimatedMinutes"
  | "contactPhone"
  | "whatsappNumber"
  | "imageUrl";

interface ServiceFormState {
  categoryId: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceEgp: string;
  estimatedMinutes: string;
  pricingNoteEn: string;
  pricingNoteAr: string;
  governorateEn: string;
  governorateAr: string;
  addressSummaryEn: string;
  addressSummaryAr: string;
  contactPhone: string;
  whatsappNumber: string;
  imageUrl: string;
  changeNoteEn: string;
  changeNoteAr: string;
}

const EMPTY_FORM: ServiceFormState = {
  categoryId: "",
  titleEn: "",
  titleAr: "",
  descriptionEn: "",
  descriptionAr: "",
  priceEgp: "350",
  estimatedMinutes: "45",
  pricingNoteEn: "",
  pricingNoteAr: "",
  governorateEn: "",
  governorateAr: "",
  addressSummaryEn: "",
  addressSummaryAr: "",
  contactPhone: "",
  whatsappNumber: "",
  imageUrl: DEFAULT_SERVICE_IMAGE_URL,
  changeNoteEn: "",
  changeNoteAr: "",
};

function makeClientRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `req_${Date.now().toString(36)}_${rand}`;
}

function serializeForm(form: ServiceFormState): string {
  return JSON.stringify(form);
}

function statusTone(status: ServiceLifecycleStatus | ServiceModerationStatus): StatusTone {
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

function statusLabel(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
  dict: AppDictionary,
): string {
  switch (status) {
    case "draft":
      return dict.provider.statusLabels.draft;
    case "pending_review":
      return dict.provider.statusLabels.pending_review;
    case "changes_requested":
      return dict.provider.statusLabels.changes_requested;
    case "published":
      return dict.provider.statusLabels.published;
    case "approved":
      return dict.provider.statusLabels.approved;
    case "suspended":
      return dict.provider.statusLabels.suspended;
    case "unpublished":
      return dict.provider.statusLabels.unpublished;
  }
}

function buildInitialCreateForm(workspace: ProviderWorkspaceData): ServiceFormState {
  const { profile, categories } = workspace;
  const preferredCat =
    profile.primaryCategoryId &&
    categories.some((c) => c.active && c.id === profile.primaryCategoryId)
      ? profile.primaryCategoryId
      : (categories.find((c) => c.active)?.id ?? "");

  return {
    ...EMPTY_FORM,
    categoryId: preferredCat,
    governorateEn: profile.governorate.en,
    governorateAr: profile.governorate.ar,
    addressSummaryEn: profile.addressSummary.en,
    addressSummaryAr: profile.addressSummary.ar,
    contactPhone: profile.contactPhone ?? "",
    whatsappNumber: profile.whatsappNumber ?? "",
    imageUrl: DEFAULT_SERVICE_IMAGE_URL,
  };
}

function buildInitialEditForm(detail: ProviderServiceDetailData): ServiceFormState {
  const { profile, service, currentRevision } = detail;
  const isEditingApprovedSnapshot =
    Boolean(service.approvedRevisionId) &&
    currentRevision?.id === service.approvedRevisionId;

  return {
    categoryId: currentRevision?.categoryIdSnapshot ?? service.categoryId,
    titleEn: currentRevision?.titleSnapshot.en ?? service.title.en,
    titleAr: currentRevision?.titleSnapshot.ar ?? service.title.ar,
    descriptionEn:
      currentRevision?.descriptionSnapshot?.en ?? service.description.en,
    descriptionAr:
      currentRevision?.descriptionSnapshot?.ar ?? service.description.ar,
    priceEgp: String(currentRevision?.priceEgpSnapshot ?? service.priceEgp),
    estimatedMinutes: String(
      currentRevision?.estimatedMinutesSnapshot ?? service.estimatedMinutes,
    ),
    pricingNoteEn:
      currentRevision?.pricingNoteSnapshot?.en ?? service.pricingNote?.en ?? "",
    pricingNoteAr:
      currentRevision?.pricingNoteSnapshot?.ar ?? service.pricingNote?.ar ?? "",
    governorateEn:
      currentRevision?.governorateSnapshot?.en ??
      service.governorate?.en ??
      profile.governorate.en,
    governorateAr:
      currentRevision?.governorateSnapshot?.ar ??
      service.governorate?.ar ??
      profile.governorate.ar,
    addressSummaryEn:
      currentRevision?.addressSnapshot?.en ??
      service.addressSummary?.en ??
      profile.addressSummary.en,
    addressSummaryAr:
      currentRevision?.addressSnapshot?.ar ??
      service.addressSummary?.ar ??
      profile.addressSummary.ar,
    contactPhone:
      currentRevision?.contactPhoneSnapshot ??
      service.contactPhone ??
      profile.contactPhone ??
      "",
    whatsappNumber:
      currentRevision?.whatsappNumberSnapshot ??
      service.whatsappNumber ??
      profile.whatsappNumber ??
      "",
    imageUrl:
      currentRevision?.imageUrlSnapshot ??
      service.imageUrl ??
      DEFAULT_SERVICE_IMAGE_URL,
    changeNoteEn: isEditingApprovedSnapshot
      ? ""
      : (currentRevision?.changeNote.en ?? ""),
    changeNoteAr: isEditingApprovedSnapshot
      ? ""
      : (currentRevision?.changeNote.ar ?? ""),
  };
}

function validateOptionalPhone(
  value: string,
  locale: Locale,
  dict: AppDictionary,
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!/^[+\d][\d\s-]{6,18}$/.test(trimmed)) {
    return dict.provider.serviceEditor.validation.phoneInvalid;
  }
  const digitCount = trimmed.replace(/\D/g, "").length;
  if (digitCount < 7 || digitCount > 15) {
    return locale === "ar"
      ? "يجب أن يحتوي الرقم على 7 إلى 15 رقماً."
      : "Phone number must contain between 7 and 15 digits.";
  }
  return undefined;
}

export function ProviderServiceEditor({
  locale,
  dict,
  mode,
  serviceId,
}: ProviderServiceEditorProps) {
  const router = useRouter();
  const { notify } = useFeedback();
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [accessError, setAccessError] = React.useState<{
    kind: "FORBIDDEN" | "NOT_FOUND" | "ERROR";
    message: string;
  } | null>(null);

  const [profile, setProfile] = React.useState<ProviderProfile | null>(null);
  const [categories, setCategories] = React.useState<ServiceCategory[]>([]);
  const [service, setService] = React.useState<ProviderService | null>(null);
  const [currentRevision, setCurrentRevision] =
    React.useState<ServiceRevision | null>(null);
  const [approvedRevision, setApprovedRevision] =
    React.useState<ServiceRevision | null>(null);
  const [activeServiceId, setActiveServiceId] = React.useState<
    string | undefined
  >(serviceId);

  const [form, setForm] = React.useState<ServiceFormState>(EMPTY_FORM);
  const [baselineSerialized, setBaselineSerialized] = React.useState<string>(
    serializeForm(EMPTY_FORM),
  );
  const [customImageInput, setCustomImageInput] = React.useState("");
  const [errors, setErrors] = React.useState<FieldErrors<EditorField>>({});
  const [submitServerError, setSubmitServerError] = React.useState<
    string | null
  >(null);

  const [savingDraft, setSavingDraft] = React.useState(false);
  const [submittingReview, setSubmittingReview] = React.useState(false);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = React.useState(false);

  // Stable clientRequestId per distinct draft state; regenerated only on meaningful edit or success.
  const [clientRequestId, setClientRequestId] = React.useState<string>(() =>
    makeClientRequestId(),
  );

  const isDirty = React.useMemo(
    () => serializeForm(form) !== baselineSerialized,
    [form, baselineSerialized],
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setAccessError(null);
    try {
      if (mode === "edit") {
        if (!serviceId) {
          setAccessError({
            kind: "NOT_FOUND",
            message: dict.provider.serviceEditor.errors.notFoundDesc,
          });
          return;
        }
        const detail = await providerService.getServiceDetailForOwner(serviceId);
        setProfile(detail.profile);
        setCategories(detail.categories);
        setService(detail.service);
        setCurrentRevision(detail.currentRevision);
        setApprovedRevision(detail.approvedRevision);
        setActiveServiceId(detail.service.id);

        const initialForm = buildInitialEditForm(detail);
        setForm(initialForm);
        setBaselineSerialized(serializeForm(initialForm));
        setCustomImageInput(
          isPresetServiceImageUrl(initialForm.imageUrl)
            ? ""
            : initialForm.imageUrl,
        );
        setClientRequestId(makeClientRequestId());
      } else {
        const workspace = await providerService.getWorkspace();
        setProfile(workspace.profile);
        setCategories(workspace.categories);
        setService(null);
        setCurrentRevision(null);
        setApprovedRevision(null);
        setActiveServiceId(undefined);

        const initialForm = buildInitialCreateForm(workspace);
        setForm(initialForm);
        setBaselineSerialized(serializeForm(initialForm));
        setCustomImageInput("");
        setClientRequestId(makeClientRequestId());
      }
    } catch (err) {
      if (err instanceof DataLayerError) {
        if (err.code === "FORBIDDEN") {
          setAccessError({
            kind: "FORBIDDEN",
            message: err.localizedMessage[locale],
          });
        } else if (err.code === "NOT_FOUND") {
          setAccessError({
            kind: "NOT_FOUND",
            message: err.localizedMessage[locale],
          });
        } else {
          setAccessError({
            kind: "ERROR",
            message: err.localizedMessage[locale],
          });
        }
      } else {
        setAccessError({
          kind: "ERROR",
          message: dict.states.errorDesc,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [
    dict.provider.serviceEditor.errors.notFoundDesc,
    dict.states.errorDesc,
    locale,
    mode,
    serviceId,
  ]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  // Warn before browser unload / tab close when form has unsaved edits.
  React.useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty]);

  const updateField = <K extends keyof ServiceFormState>(
    key: K,
    value: ServiceFormState[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setClientRequestId(makeClientRequestId());
    setSubmitServerError(null);
    if (key in errors) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key as EditorField];
        return next;
      });
    }
  };

  const validateForm = (): boolean => {
    const nextErrors: FieldErrors<EditorField> = {};

    if (!categories.some((category) => category.active && category.id === form.categoryId)) {
      nextErrors.categoryId = dict.provider.serviceEditor.validation.categoryRequired;
    }

    const titleEnErr = validateMinLength(
      form.titleEn,
      3,
      locale,
      dict.provider.serviceEditor.fields.titleEn,
    );
    if (titleEnErr) {
      nextErrors.titleEn = dict.provider.serviceEditor.validation.titleEnRequired;
    }

    const titleArErr = validateMinLength(
      form.titleAr,
      3,
      locale,
      dict.provider.serviceEditor.fields.titleAr,
    );
    if (titleArErr) {
      nextErrors.titleAr = dict.provider.serviceEditor.validation.titleArRequired;
    }

    if (form.descriptionEn.trim().length < 10) {
      nextErrors.descriptionEn =
        dict.provider.serviceEditor.validation.descriptionRequired;
    }

    if (form.descriptionAr.trim().length < 10) {
      nextErrors.descriptionAr =
        dict.provider.serviceEditor.validation.descriptionRequired;
    }

    const parsedPrice = Number(form.priceEgp);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 50 || parsedPrice > 100000) {
      nextErrors.priceEgp = dict.provider.serviceEditor.validation.priceInvalid;
    }

    const parsedMinutes = Number(form.estimatedMinutes);
    const minutesRangeErr = validateIntegerRange(
      parsedMinutes,
      10,
      720,
      locale,
      dict.provider.serviceEditor.fields.estimatedMinutes,
    );
    if (minutesRangeErr) {
      nextErrors.estimatedMinutes =
        dict.provider.serviceEditor.validation.minutesInvalid;
    }

    const phoneErr = validateOptionalPhone(form.contactPhone, locale, dict);
    if (phoneErr) {
      nextErrors.contactPhone = phoneErr;
    }

    const whatsappErr = validateOptionalPhone(form.whatsappNumber, locale, dict);
    if (whatsappErr) {
      nextErrors.whatsappNumber = whatsappErr;
    }

    const imgCheck = validateServiceImageInput(form.imageUrl, locale, dict);
    if (!imgCheck.valid) {
      nextErrors.imageUrl = imgCheck.error;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const buildPayload = () => ({
    serviceId: activeServiceId,
    categoryId: form.categoryId,
    titleEn: form.titleEn.trim(),
    titleAr: form.titleAr.trim(),
    descriptionEn: form.descriptionEn.trim(),
    descriptionAr: form.descriptionAr.trim(),
    priceEgp: Number(form.priceEgp),
    estimatedMinutes: Number(form.estimatedMinutes),
    governorateEn: form.governorateEn.trim() || undefined,
    governorateAr: form.governorateAr.trim() || undefined,
    addressSummaryEn: form.addressSummaryEn.trim() || undefined,
    addressSummaryAr: form.addressSummaryAr.trim() || undefined,
    contactPhone: form.contactPhone.trim() || undefined,
    whatsappNumber: form.whatsappNumber.trim() || undefined,
    imageUrl: form.imageUrl.trim() || undefined,
    pricingNoteEn: form.pricingNoteEn.trim() || undefined,
    pricingNoteAr: form.pricingNoteAr.trim() || undefined,
    changeNoteEn: form.changeNoteEn.trim() || undefined,
    changeNoteAr: form.changeNoteAr.trim() || undefined,
  });

  const handleSelectPreset = (presetUrl: string) => {
    setCustomImageInput("");
    updateField("imageUrl", presetUrl);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.imageUrl;
      return next;
    });
  };

  const handleApplyCustomUrl = (rawValue: string) => {
    setCustomImageInput(rawValue);
    const trimmed = rawValue.trim();
    if (!trimmed) {
      updateField("imageUrl", DEFAULT_SERVICE_IMAGE_URL);
      return;
    }
    const check = validateServiceImageInput(trimmed, locale, dict);
    if (!check.valid) {
      setErrors((prev) => ({ ...prev, imageUrl: check.error }));
      updateField("imageUrl", trimmed);
      return;
    }
    updateField("imageUrl", check.normalized ?? trimmed);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const result = await readServiceImageFile(file, locale, dict);
    if (!result.ok) {
      setErrors((prev) => ({ ...prev, imageUrl: result.error }));
      return;
    }
    setCustomImageInput("");
    updateField("imageUrl", result.dataUrl);
  };

  const handleSaveDraft = async () => {
    if (savingDraft || submittingReview) return;
    setSubmitServerError(null);
    if (!validateForm()) return;

    setSavingDraft(true);
    try {
      const res = await providerService.saveServiceDraft(buildPayload());
      setService(res.service);
      setCurrentRevision(res.revision);
      setActiveServiceId(res.service.id);
      setBaselineSerialized(serializeForm(form));
      setClientRequestId(makeClientRequestId());

      notify({
        tone: "success",
        title: dict.provider.serviceEditor.toasts.draftSaved,
      });

      if (mode === "create") {
        router.replace(`/${locale}/provider/services/${res.service.id}/edit`);
      }
    } catch (err) {
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setSubmitServerError(message);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (savingDraft || submittingReview) return;
    setSubmitServerError(null);
    if (!profile || profile.onboardingStatus !== "approved") return;
    if (service?.status === "suspended") return;
    if (!validateForm()) return;

    setSubmittingReview(true);
    try {
      const res = await providerService.submitServiceForReview({
        ...buildPayload(),
        clientRequestId,
      });
      setService(res.service);
      setCurrentRevision(res.revision);
      setActiveServiceId(res.service.id);
      setBaselineSerialized(serializeForm(form));
      setClientRequestId(makeClientRequestId());

      notify({
        tone: "success",
        title: dict.provider.serviceEditor.toasts.submitted,
      });
      router.push(`/${locale}/provider/services/${res.service.id}/review`);
    } catch (err) {
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setSubmitServerError(message);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleCancelClick = () => {
    if (isDirty) {
      setDiscardDialogOpen(true);
      return;
    }
    router.push(`/${locale}/provider/services`);
  };

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (accessError?.kind === "FORBIDDEN") {
    return (
      <Card className="border-[var(--status-critical-border)]">
        <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-[var(--status-critical-bg)] text-[var(--status-critical-text)]">
            <ShieldAlert className="size-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {dict.provider.serviceEditor.errors.forbiddenTitle}
            </h1>
            <p className="max-w-md text-sm text-[var(--text-muted)]">
              {dict.provider.serviceEditor.errors.forbiddenDesc}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href={`/${locale}/provider/services`}>
              <BackIcon className="size-4" />
              <span>{dict.provider.serviceEditor.backToServices}</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (accessError?.kind === "NOT_FOUND") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
            <FileWarning className="size-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {dict.provider.serviceEditor.errors.notFoundTitle}
            </h1>
            <p className="max-w-md text-sm text-[var(--text-muted)]">
              {dict.provider.serviceEditor.errors.notFoundDesc}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href={`/${locale}/provider/services`}>
              <BackIcon className="size-4" />
              <span>{dict.provider.serviceEditor.backToServices}</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (accessError || !profile) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={accessError?.message ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const isOnboardingApproved = profile.onboardingStatus === "approved";
  const activeCategories = categories.filter((category) => category.active);
  const isSuspended = service?.status === "suspended";
  const isEditingPublished =
    service?.status === "published" && Boolean(approvedRevision);
  const selectedCategory =
    categories.find((c) => c.id === form.categoryId) ?? null;

  const currentImageValidation = validateServiceImageInput(
    form.imageUrl,
    locale,
    dict,
  );
  const safePreviewImage =
    currentImageValidation.valid && currentImageValidation.normalized
      ? currentImageValidation.normalized
      : DEFAULT_SERVICE_IMAGE_URL;

  const draftPreviewData: ProviderServicePreviewData = {
    title: {
      en: form.titleEn.trim() || (service?.title.en ?? "Untitled Service"),
      ar: form.titleAr.trim() || (service?.title.ar ?? "خدمة بدون عنوان"),
    },
    description: {
      en: form.descriptionEn.trim() || service?.description.en || "—",
      ar: form.descriptionAr.trim() || service?.description.ar || "—",
    },
    categoryName: selectedCategory ? selectedCategory.name : null,
    priceEgp: Number.isFinite(Number(form.priceEgp)) ? Number(form.priceEgp) : 0,
    estimatedMinutes: Number.isFinite(Number(form.estimatedMinutes))
      ? Number(form.estimatedMinutes)
      : 0,
    pricingNote:
      form.pricingNoteEn.trim() || form.pricingNoteAr.trim()
        ? {
            en: (form.pricingNoteEn.trim() || form.pricingNoteAr.trim()),
            ar: (form.pricingNoteAr.trim() || form.pricingNoteEn.trim()),
          }
        : undefined,
    governorate: {
      en: form.governorateEn.trim() || profile.governorate.en,
      ar: form.governorateAr.trim() || profile.governorate.ar,
    },
    addressSummary: {
      en: form.addressSummaryEn.trim() || profile.addressSummary.en,
      ar: form.addressSummaryAr.trim() || profile.addressSummary.ar,
    },
    contactPhone: form.contactPhone.trim() || undefined,
    whatsappNumber: form.whatsappNumber.trim() || undefined,
    imageUrl: safePreviewImage,
    workshopName: profile.workshopName,
    status: currentRevision?.moderationStatus ?? service?.status ?? "draft",
  };

  const liveApprovedPreview: ProviderServicePreviewData | null =
    isEditingPublished && approvedRevision
      ? {
          title: approvedRevision.titleSnapshot,
          description:
            approvedRevision.descriptionSnapshot ?? service!.description,
          categoryName:
            categories.find(
              (c) =>
                c.id ===
                (approvedRevision.categoryIdSnapshot ?? service!.categoryId),
            )?.name ?? null,
          priceEgp: approvedRevision.priceEgpSnapshot,
          estimatedMinutes:
            approvedRevision.estimatedMinutesSnapshot ??
            service!.estimatedMinutes,
          pricingNote:
            approvedRevision.pricingNoteSnapshot ?? service!.pricingNote,
          governorate:
            approvedRevision.governorateSnapshot ??
            service!.governorate ??
            profile.governorate,
          addressSummary:
            approvedRevision.addressSnapshot ??
            service!.addressSummary ??
            profile.addressSummary,
          contactPhone:
            approvedRevision.contactPhoneSnapshot ?? service!.contactPhone,
          whatsappNumber:
            approvedRevision.whatsappNumberSnapshot ?? service!.whatsappNumber,
          imageUrl:
            approvedRevision.imageUrlSnapshot ??
            service!.imageUrl ??
            DEFAULT_SERVICE_IMAGE_URL,
          workshopName: profile.workshopName,
          status: "approved",
        }
      : null;

  const errorEntries = Object.entries(errors).filter(([, v]) => Boolean(v));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="-ms-2">
              <Link href={`/${locale}/provider/services`}>
                <BackIcon className="size-4" />
                <span>{dict.provider.serviceEditor.backToServices}</span>
              </Link>
            </Button>
            {service ? (
              <StatusChip tone={statusTone(service.status)}>
                {statusLabel(service.status, dict)}
              </StatusChip>
            ) : (
              <StatusChip tone="neutral">
                {dict.provider.statusLabels.draft}
              </StatusChip>
            )}
            {currentRevision ? (
              <StatusChip tone="neutral" withDot={false}>
                {`${dict.provider.revisionClarity.revisionBadge} v${currentRevision.version}`}
              </StatusChip>
            ) : null}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {mode === "edit"
              ? dict.provider.serviceEditor.editTitle
              : dict.provider.serviceEditor.createTitle}
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-muted)]">
            {mode === "edit"
              ? dict.provider.serviceEditor.editSubtitle
              : dict.provider.serviceEditor.createSubtitle}
          </p>
        </div>

        {service ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider/services/${service.id}/review`}>
              {dict.provider.servicesList.reviewStatus}
            </Link>
          </Button>
        ) : null}
      </div>

      {/* Workshop Suspension Banner */}
      {profile?.suspended ? (
        <Card className="border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]">
          <CardContent className="flex items-start gap-3 p-4 text-sm text-[var(--status-critical-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {dict.provider.revisionClarity.workshopSuspendedTitle}
              </p>
              <p className="text-xs text-[var(--text-primary)]">
                {dict.provider.revisionClarity.workshopSuspendedDesc}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Onboarding Approval Gate Banner */}
      {!isOnboardingApproved ? (
        <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 text-sm text-[var(--status-warning-text)]">
              <Lock className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {dict.provider.revisionClarity.approvalRequiredBeforeSubmit}
                </p>
                <p className="text-xs opacity-90">
                  {dict.provider.revisionClarity.providerCannotSelfApprove}
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={`/${locale}/provider/onboarding`}>
                {dict.provider.dashboard.actionViewOnboarding}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Suspended Notice */}
      {isSuspended ? (
        <Card className="border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]">
          <CardContent className="flex items-start gap-3 p-4 text-sm text-[var(--status-critical-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{dict.provider.serviceEditor.errors.suspendedNotice}</span>
          </CardContent>
        </Card>
      ) : null}

      {/* Published Live Version Protection Banner */}
      {isEditingPublished && approvedRevision ? (
        <Card className="border-[var(--status-info-border)] bg-[var(--status-info-bg)]">
          <CardContent className="flex flex-col gap-2 p-4 text-sm text-[var(--status-info-text)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {`${dict.provider.revisionClarity.liveVersionPreserved} (v${approvedRevision.version} · ${approvedRevision.priceEgpSnapshot} ${dict.common.egpUnit})`}
                </p>
                <p className="text-xs leading-relaxed opacity-90">
                  {dict.provider.revisionClarity.liveVersionPreservedDesc}{" "}
                  {dict.provider.revisionClarity.providerCannotSelfApprove}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPreviewOpen(true)}
            >
              <Eye className="size-3.5" />
              <span>{dict.provider.previewModal.switchToLivePreview}</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
          <CardContent className="flex items-start gap-2.5 p-3.5 text-xs text-[var(--text-muted)]">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
            <span>
              {dict.provider.revisionClarity.privateDraftNote}{" "}
              {dict.provider.revisionClarity.providerCannotSelfApprove}
            </span>
          </CardContent>
        </Card>
      )}

      {/* Validation & Server Error Summary */}
      {(errorEntries.length > 0 || submitServerError) && (
        <Card
          role="alert"
          className="border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
        >
          <CardContent className="space-y-2 p-4 text-sm text-[var(--status-critical-text)]">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="size-4 shrink-0" />
              <span>{dict.provider.serviceEditor.validation.summaryTitle}</span>
            </div>
            {submitServerError ? (
              <p className="text-xs font-medium">{submitServerError}</p>
            ) : null}
            {errorEntries.length > 0 ? (
              <ul className="list-disc space-y-1 ps-5 text-xs">
                {errorEntries.map(([field, msg]) => (
                  <li key={field}>{msg}</li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Section 1: Basic Info & Category */}
      <Card>
        <CardHeader>
          <CardTitle>{dict.provider.serviceEditor.sections.basicInfo}</CardTitle>
          <CardDescription>
            {profile.workshopName[locale]}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField
            id="service-category"
            label={dict.provider.serviceEditor.fields.category}
            required
            error={errors.categoryId}
          >
            <Select
              value={form.categoryId}
              onValueChange={(value) => updateField("categoryId", value)}
              disabled={activeCategories.length === 0}
            >
              <SelectTrigger id="service-category">
                <SelectValue
                  placeholder={
                    dict.provider.onboarding.fields.selectCategoryPlaceholder
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {activeCategories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name[locale]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {activeCategories.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                {locale === "ar" ? "مفيش تصنيفات متاحة حالياً. تواصل مع الإدارة لتفعيل تصنيف قبل حفظ الخدمة." : "No categories are available. Ask an administrator to enable one before saving a service."}
              </p>
            ) : null}
          </FormField>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              id="service-title-en"
              label={dict.provider.serviceEditor.fields.titleEn}
              required
              error={errors.titleEn}
            >
              <Input
                id="service-title-en"
                dir="ltr"
                value={form.titleEn}
                onChange={(e) => updateField("titleEn", e.target.value)}
                placeholder={dict.provider.serviceEditor.fields.titleEnPlaceholder}
              />
            </FormField>

            <FormField
              id="service-title-ar"
              label={dict.provider.serviceEditor.fields.titleAr}
              required
              error={errors.titleAr}
            >
              <Input
                id="service-title-ar"
                dir="rtl"
                value={form.titleAr}
                onChange={(e) => updateField("titleAr", e.target.value)}
                placeholder={dict.provider.serviceEditor.fields.titleArPlaceholder}
              />
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              id="service-desc-en"
              label={dict.provider.serviceEditor.fields.descriptionEn}
              required
              error={errors.descriptionEn}
            >
              <textarea
                id="service-desc-en"
                dir="ltr"
                rows={4}
                value={form.descriptionEn}
                onChange={(e) => updateField("descriptionEn", e.target.value)}
                placeholder={
                  dict.provider.serviceEditor.fields.descriptionPlaceholder
                }
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </FormField>

            <FormField
              id="service-desc-ar"
              label={dict.provider.serviceEditor.fields.descriptionAr}
              required
              error={errors.descriptionAr}
            >
              <textarea
                id="service-desc-ar"
                dir="rtl"
                rows={4}
                value={form.descriptionAr}
                onChange={(e) => updateField("descriptionAr", e.target.value)}
                placeholder={
                  dict.provider.serviceEditor.fields.descriptionPlaceholder
                }
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Pricing & Duration */}
      <Card>
        <CardHeader>
          <CardTitle>
            {dict.provider.serviceEditor.sections.pricingDuration}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="service-price-egp"
              label={dict.provider.serviceEditor.fields.priceEgp}
              required
              error={errors.priceEgp}
            >
              <Input
                id="service-price-egp"
                type="number"
                min={50}
                max={100000}
                step={10}
                value={form.priceEgp}
                onChange={(e) => updateField("priceEgp", e.target.value)}
              />
            </FormField>

            <FormField
              id="service-estimated-minutes"
              label={dict.provider.serviceEditor.fields.estimatedMinutes}
              required
              error={errors.estimatedMinutes}
            >
              <Input
                id="service-estimated-minutes"
                type="number"
                min={10}
                max={720}
                step={5}
                value={form.estimatedMinutes}
                onChange={(e) =>
                  updateField("estimatedMinutes", e.target.value)
                }
              />
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              id="service-pricing-note-en"
              label={dict.provider.serviceEditor.fields.pricingNoteEn}
            >
              <Input
                id="service-pricing-note-en"
                dir="ltr"
                value={form.pricingNoteEn}
                onChange={(e) => updateField("pricingNoteEn", e.target.value)}
                placeholder={
                  dict.provider.serviceEditor.fields.pricingNotePlaceholder
                }
              />
            </FormField>

            <FormField
              id="service-pricing-note-ar"
              label={dict.provider.serviceEditor.fields.pricingNoteAr}
            >
              <Input
                id="service-pricing-note-ar"
                dir="rtl"
                value={form.pricingNoteAr}
                onChange={(e) => updateField("pricingNoteAr", e.target.value)}
                placeholder={
                  dict.provider.serviceEditor.fields.pricingNotePlaceholder
                }
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Workshop Media & Presets */}
      <Card>
        <CardHeader>
          <CardTitle>{dict.provider.serviceEditor.sections.visualMedia}</CardTitle>
          <CardDescription>
            {dict.provider.serviceEditor.media.presetLabel}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICE_MEDIA_PRESETS.map((preset) => {
              const selected = form.imageUrl.trim() === preset.url;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectPreset(preset.url)}
                  className={cn(
                    "group relative flex flex-col overflow-hidden rounded-[var(--radius-lg)] border text-start transition-all cursor-pointer",
                    selected
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-2 ring-[var(--brand-primary)]/20"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]",
                  )}
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-surface-subtle)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={preset.url}
                      alt={getPresetLabelFromDict(preset.id, dict)}
                      className="h-full w-full object-cover"
                    />
                    {selected ? (
                      <span className="absolute top-2 end-2 inline-flex size-6 items-center justify-center rounded-full bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)] shadow">
                        <Check className="size-3.5" />
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-0.5 p-3">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {getPresetLabelFromDict(preset.id, dict)}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {preset.subtitle[locale]}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 lg:grid-cols-[1fr_220px]">
            <div className="space-y-4">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {dict.provider.serviceEditor.media.customOptionTitle}
              </p>

              <FormField
                id="service-custom-image-url"
                label={dict.provider.serviceEditor.media.customUrlLabel}
                error={errors.imageUrl}
              >
                <Input
                  id="service-custom-image-url"
                  dir="ltr"
                  value={customImageInput}
                  onChange={(e) => handleApplyCustomUrl(e.target.value)}
                  placeholder={
                    dict.provider.serviceEditor.media.customUrlPlaceholder
                  }
                />
              </FormField>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleFileChange(e)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="size-3.5" />
                  <span>{dict.provider.serviceEditor.media.uploadFileAction}</span>
                </Button>
                {!isPresetServiceImageUrl(form.imageUrl) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleSelectPreset(DEFAULT_SERVICE_IMAGE_URL)}
                  >
                    <ImagePlus className="size-3.5" />
                    <span>
                      {dict.provider.serviceEditor.media.clearCustomImage}
                    </span>
                  </Button>
                ) : null}
                <span className="text-xs text-[var(--text-muted)]">
                  {locale === "ar"
                    ? "PNG / JPG / WebP — الحد الأقصى 200 كيلوبايت"
                    : "PNG / JPG / WebP — max 200 KB"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                {dict.provider.serviceEditor.preview}
              </span>
              <div className="aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safePreviewImage}
                  alt={form.titleEn || dict.provider.serviceEditor.sections.visualMedia}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 4: Location & Direct Contact */}
      <Card>
        <CardHeader>
          <CardTitle>
            {dict.provider.serviceEditor.sections.locationContact}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              id="service-gov-en"
              label={dict.provider.serviceEditor.fields.governorateEn}
            >
              <Input
                id="service-gov-en"
                dir="ltr"
                value={form.governorateEn}
                onChange={(e) => updateField("governorateEn", e.target.value)}
              />
            </FormField>

            <FormField
              id="service-gov-ar"
              label={dict.provider.serviceEditor.fields.governorateAr}
            >
              <Input
                id="service-gov-ar"
                dir="rtl"
                value={form.governorateAr}
                onChange={(e) => updateField("governorateAr", e.target.value)}
              />
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              id="service-address-en"
              label={dict.provider.serviceEditor.fields.addressSummaryEn}
            >
              <Input
                id="service-address-en"
                dir="ltr"
                value={form.addressSummaryEn}
                onChange={(e) =>
                  updateField("addressSummaryEn", e.target.value)
                }
              />
            </FormField>

            <FormField
              id="service-address-ar"
              label={dict.provider.serviceEditor.fields.addressSummaryAr}
            >
              <Input
                id="service-address-ar"
                dir="rtl"
                value={form.addressSummaryAr}
                onChange={(e) =>
                  updateField("addressSummaryAr", e.target.value)
                }
              />
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              id="service-contact-phone"
              label={dict.provider.serviceEditor.fields.contactPhone}
              error={errors.contactPhone}
            >
              <Input
                id="service-contact-phone"
                dir="ltr"
                value={form.contactPhone}
                onChange={(e) => updateField("contactPhone", e.target.value)}
                placeholder={dict.provider.onboarding.fields.contactPhonePlaceholder}
              />
            </FormField>

            <FormField
              id="service-whatsapp"
              label={dict.provider.serviceEditor.fields.whatsappNumber}
              error={errors.whatsappNumber}
            >
              <Input
                id="service-whatsapp"
                dir="ltr"
                value={form.whatsappNumber}
                onChange={(e) => updateField("whatsappNumber", e.target.value)}
                placeholder={
                  dict.provider.onboarding.fields.whatsappNumberPlaceholder
                }
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      {/* Section 5: Revision Change Note */}
      <Card>
        <CardHeader>
          <CardTitle>
            {dict.provider.serviceEditor.sections.revisionNotes}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <FormField
            id="service-change-note-en"
            label={`${dict.provider.serviceEditor.fields.changeNote} (EN)`}
          >
            <Input
              id="service-change-note-en"
              dir="ltr"
              value={form.changeNoteEn}
              onChange={(e) => updateField("changeNoteEn", e.target.value)}
              placeholder={
                dict.provider.serviceEditor.fields.changeNotePlaceholder
              }
            />
          </FormField>

          <FormField
            id="service-change-note-ar"
            label={`${dict.provider.serviceEditor.fields.changeNote} (AR)`}
          >
            <Input
              id="service-change-note-ar"
              dir="rtl"
              value={form.changeNoteAr}
              onChange={(e) => updateField("changeNoteAr", e.target.value)}
              placeholder={
                dict.provider.serviceEditor.fields.changeNotePlaceholder
              }
            />
          </FormField>
        </CardContent>
      </Card>

      {/* Sticky Action Bar */}
      <Card className="sticky bottom-4 z-20 border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 shadow-[var(--shadow-md)] backdrop-blur-sm">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            {isDirty ? (
              <StatusChip tone="warning">
                {locale === "ar" ? "تعديلات غير محفوظة" : "Unsaved changes"}
              </StatusChip>
            ) : (
              <StatusChip tone="neutral">
                {locale === "ar" ? "لا توجد تعديلات معلقة" : "All changes saved"}
              </StatusChip>
            )}
            <span>{dict.provider.revisionClarity.providerCannotSelfApprove}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={savingDraft || submittingReview}
              onClick={handleCancelClick}
            >
              {dict.provider.serviceEditor.cancel}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={savingDraft || submittingReview}
              onClick={() => setPreviewOpen(true)}
            >
              <Eye className="size-4" />
              <span>{dict.provider.serviceEditor.preview}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              disabled={savingDraft || submittingReview || activeCategories.length === 0}
              onClick={() => void handleSaveDraft()}
            >
              <Save className="size-4" />
              <span>
                {savingDraft
                  ? dict.provider.serviceEditor.savingDraft
                  : isEditingPublished
                    ? locale === "ar"
                      ? "حفظ مسودة التعديل"
                      : "Save Draft Revision"
                    : dict.provider.serviceEditor.saveDraft}
              </span>
            </Button>

            <Button
              type="button"
              disabled={
                savingDraft ||
                submittingReview ||
                activeCategories.length === 0 ||
                !isOnboardingApproved ||
                isSuspended
              }
              onClick={() => void handleSubmitForReview()}
            >
              <Send className="size-4" />
              <span>
                {submittingReview
                  ? dict.provider.serviceEditor.submittingReview
                  : dict.provider.serviceEditor.submitForReview}
              </span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <ProviderServicePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        locale={locale}
        dict={dict}
        preview={draftPreviewData}
        liveApprovedPreview={liveApprovedPreview}
      />

      <ConfirmDialog
        open={discardDialogOpen}
        onOpenChange={setDiscardDialogOpen}
        title={dict.provider.serviceEditor.unsavedChangesTitle}
        description={dict.provider.serviceEditor.unsavedChangesBody}
        confirmLabel={dict.provider.serviceEditor.discardChanges}
        cancelLabel={dict.provider.serviceEditor.keepEditing}
        destructive
        onConfirm={() => {
          setDiscardDialogOpen(false);
          router.push(`/${locale}/provider/services`);
        }}
      />
    </div>
  );
}
