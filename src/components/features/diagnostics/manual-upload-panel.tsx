"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileUp,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useFeedback } from "@/components/shared/feedback-provider";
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
import { isApiMode } from "@/lib/data/repository-mode";
import { DataLayerError } from "@/lib/data/rules";
import { driverService } from "@/lib/data/services";
import {
  isValidDtcCode,
  MAX_DIAGNOSTIC_UPLOAD_BYTES,
  normalizeDtcCode,
  parseDiagnosticUpload,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
  type ParsedDiagnosticPayload,
} from "@/lib/diagnostics/parsers";
import type { Locale, VehicleScanSummary } from "@/types/veyro";

interface ManualUploadPanelProps {
  locale: Locale;
  dict: AppDictionary;
  vehicleId: string;
  onScanSaved: (scan: VehicleScanSummary) => void;
}

interface ManualCodeDraft {
  code: string;
  severity: "info" | "warning" | "critical";
  description?: string;
}

export function ManualUploadPanel({
  locale,
  dict,
  vehicleId,
  onScanSaved,
}: ManualUploadPanelProps) {
  const { notify } = useFeedback();

  // Manual entry state
  const [codeInput, setCodeInput] = React.useState("");
  const [severityInput, setSeverityInput] = React.useState<
    "info" | "warning" | "critical"
  >("warning");
  const [noteInput, setNoteInput] = React.useState("");
  const [manualError, setManualError] = React.useState<string | null>(null);
  const [manualCodes, setManualCodes] = React.useState<ManualCodeDraft[]>([]);
  const [manualReqId, setManualReqId] = React.useState<string>(() =>
    `man_${Date.now().toString(36)}`,
  );
  const [submittingManual, setSubmittingManual] = React.useState(false);

  // Upload state
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [parsedUpload, setParsedUpload] =
    React.useState<ParsedDiagnosticPayload | null>(null);
  const [uploadedRawContent, setUploadedRawContent] = React.useState<string>("");
  const [uploadedFileName, setUploadedFileName] = React.useState<string | null>(
    null,
  );
  const [uploadReqId, setUploadReqId] = React.useState<string>(() =>
    `upl_${Date.now().toString(36)}`,
  );
  const [submittingUpload, setSubmittingUpload] = React.useState(false);

  const [lastSavedScan, setLastSavedScan] =
    React.useState<VehicleScanSummary | null>(null);

  const handleAddCode = () => {
    const normalized = normalizeDtcCode(codeInput);
    if (!isValidDtcCode(normalized)) {
      setManualError(dict.driver.diagnostics.manualUpload.invalidCodeError);
      return;
    }
    if (manualCodes.some((item) => item.code === normalized)) {
      setManualError(dict.driver.diagnostics.manualUpload.duplicateCodeError);
      return;
    }

    setManualError(null);
    setManualCodes((prev) => [
      ...prev,
      {
        code: normalized,
        severity: severityInput,
        description: noteInput.trim() || undefined,
      },
    ]);
    setManualReqId(
      `man_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    );
    setCodeInput("");
    setNoteInput("");
  };

  const handleRemoveCode = (code: string) => {
    setManualCodes((prev) => prev.filter((item) => item.code !== code));
    setManualReqId(
      `man_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    );
  };

  const handleSubmitManual = async () => {
    if (manualCodes.length === 0) {
      setManualError(dict.driver.diagnostics.manualUpload.emptyListHint);
      return;
    }

    setSubmittingManual(true);
    try {
      const saved = await driverService.saveDiagnosticScan({
        vehicleId,
        sourceType: "manual",
        isSimulated: false,
        adapterName: dict.driver.diagnostics.sourceLabels.manual,
        clientRequestId: manualReqId,
        batteryVoltage: "—",
        coolantTempC: 0,
        codes: manualCodes,
      });
      setLastSavedScan(saved);
      setManualCodes([]);
      onScanSaved(saved);
      notify({
        tone: "success",
        title: dict.driver.diagnostics.sourceLabels.manual,
        description: `${saved.dtcCount} ${dict.common.dtcUnit}`,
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
      setSubmittingManual(false);
    }
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    setUploadError(null);
    setParsedUpload(null);
    setUploadedFileName(null);

    if (!file) return;

    if (file.size > MAX_DIAGNOSTIC_UPLOAD_BYTES) {
      const res = parseDiagnosticUpload(file.name, "placeholder", file.size, locale);
      if (!res.ok) setUploadError(res.error);
      return;
    }

    const content = await file.text();
    const result = parseDiagnosticUpload(file.name, content, file.size, locale);
    if (!result.ok) {
      setUploadError(result.error);
      return;
    }

    setUploadedFileName(file.name);
    setUploadedRawContent(content);
    setParsedUpload(result.payload);
    setUploadReqId(
      `upl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    );
  };

  const handleSubmitUpload = async () => {
    if (!parsedUpload) return;
    setSubmittingUpload(true);
    try {
      const sourceLabel =
        parsedUpload.sourceType === "upload_json"
          ? dict.driver.diagnostics.sourceLabels.upload_json
          : dict.driver.diagnostics.sourceLabels.upload_csv;
      const saved =
        isApiMode() && uploadedRawContent
          ? await driverService.importDiagnosticUpload({
              vehicleId,
              clientRequestId: uploadReqId,
              format: parsedUpload.sourceType === "upload_csv" ? "csv" : "json",
              rawContent: uploadedRawContent,
            })
          : await driverService.saveDiagnosticScan({
              vehicleId,
              sourceType: parsedUpload.sourceType,
              isSimulated: false,
              adapterName: parsedUpload.adapterName ?? sourceLabel,
              clientRequestId: uploadReqId,
              rpm: parsedUpload.rpm,
              coolantTempC: parsedUpload.coolantTempC ?? 0,
              batteryVoltage: parsedUpload.batteryVoltage ?? "—",
              codes: parsedUpload.codes,
            });
      setLastSavedScan(saved);
      setParsedUpload(null);
      setUploadedRawContent("");
      setUploadedFileName(null);
      onScanSaved(saved);
      notify({
        tone: "success",
        title: sourceLabel,
        description: `${saved.dtcCount} ${dict.common.dtcUnit}`,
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
      setSubmittingUpload(false);
    }
  };

  return (
    <div className="space-y-5">
      {lastSavedScan ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--status-healthy-text)]">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>
              {`${dict.driver.diagnostics.sourceLabels[lastSavedScan.sourceType]} · ${lastSavedScan.dtcCount} ${dict.common.dtcUnit}`}
            </span>
          </div>
          <Button asChild size="sm">
            <Link href={`/${locale}/driver/scans/${lastSavedScan.id}`}>
              <Eye className="size-3.5" />
              <span>{dict.driver.diagnostics.history.viewResult}</span>
            </Link>
          </Button>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Manual DTC Entry Card */}
        <Card>
          <CardHeader>
            <CardTitle>{dict.driver.diagnostics.manualUpload.manualTitle}</CardTitle>
            <CardDescription>
              {dict.driver.diagnostics.manualUpload.manualSubtitle}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                id="manual-dtc-code"
                label={dict.driver.diagnostics.manualUpload.codeInputLabel}
                error={manualError ?? undefined}
                required
              >
                <Input
                  id="manual-dtc-code"
                  value={codeInput}
                  placeholder={
                    dict.driver.diagnostics.manualUpload.codeInputPlaceholder
                  }
                  onChange={(e) => setCodeInput(e.target.value)}
                  className="font-mono uppercase"
                  aria-invalid={Boolean(manualError)}
                  aria-describedby={
                    manualError ? "manual-dtc-code-error" : undefined
                  }
                />
              </FormField>

              <FormField
                id="manual-dtc-severity"
                label={dict.driver.diagnostics.manualUpload.severityLabel}
              >
                <Select
                  value={severityInput}
                  onValueChange={(val) =>
                    setSeverityInput(val as "info" | "warning" | "critical")
                  }
                >
                  <SelectTrigger id="manual-dtc-severity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="info">INFO</SelectItem>
                    <SelectItem value="warning">WARNING</SelectItem>
                    <SelectItem value="critical">CRITICAL</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>

            <FormField
              id="manual-dtc-note"
              label={dict.driver.diagnostics.manualUpload.noteLabel}
            >
              <Input
                id="manual-dtc-note"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
            </FormField>

            <Button type="button" variant="outline" onClick={handleAddCode}>
              <Plus className="size-4" />
              <span>{dict.driver.diagnostics.manualUpload.addCodeAction}</span>
            </Button>

            {manualCodes.length > 0 ? (
              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                {manualCodes.map((entry) => (
                  <div
                    key={entry.code}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{entry.code}</span>
                      <StatusChip tone={entry.severity}>
                        {dict.driver.diagnostics.severityLabels[entry.severity]}
                      </StatusChip>
                      {entry.description ? (
                        <span className="truncate text-xs text-[var(--text-muted)]">
                          {entry.description}
                        </span>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`${dict.driver.diagnostics.manualUpload.removeCodeAction} ${entry.code}`}
                      onClick={() => handleRemoveCode(entry.code)}
                      className="text-[var(--status-critical-text)]"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                {dict.driver.diagnostics.manualUpload.emptyListHint}
              </p>
            )}

            <Button
              type="button"
              disabled={submittingManual || manualCodes.length === 0}
              onClick={() => void handleSubmitManual()}
            >
              <Save className="size-4" />
              <span>
                {dict.driver.diagnostics.manualUpload.submitManualAction}
              </span>
            </Button>
          </CardContent>
        </Card>

        {/* JSON / CSV Upload Card */}
        <Card>
          <CardHeader>
            <CardTitle>{dict.driver.diagnostics.manualUpload.uploadTitle}</CardTitle>
            <CardDescription>
              {dict.driver.diagnostics.manualUpload.uploadSubtitle}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              id="diag-upload-input"
              label={dict.driver.diagnostics.manualUpload.fileLabel}
            >
              <Input
                id="diag-upload-input"
                type="file"
                accept=".json,.csv,application/json,text/csv"
                onChange={(e) => void handleFileChange(e)}
                className="h-auto py-2"
              />
            </FormField>

            {uploadError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            ) : null}

            {parsedUpload ? (
              <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-3.5 text-sm text-[var(--status-healthy-text)]">
                <p className="font-semibold">
                  {`${dict.driver.diagnostics.manualUpload.parseSuccessBanner} ${uploadedFileName}`}
                </p>
                <p className="text-xs">
                  {`${dict.driver.diagnostics.sourceLabels[parsedUpload.sourceType]} · ${parsedUpload.codes.length} ${dict.common.dtcUnit}`}
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={submittingUpload}
                  onClick={() => void handleSubmitUpload()}
                >
                  <FileUp className="size-4" />
                  <span>
                    {dict.driver.diagnostics.manualUpload.submitUploadAction}
                  </span>
                </Button>
              </div>
            ) : null}

            <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-xs">
              <p className="font-semibold text-[var(--text-primary)]">
                {dict.driver.diagnostics.manualUpload.expectedFormatsTitle}
              </p>
              <pre
                dir="ltr"
                className="overflow-x-auto rounded bg-[var(--bg-surface)] p-2 font-mono text-[11px] text-[var(--text-secondary)]"
              >
                {SAMPLE_JSON_TEMPLATE}
              </pre>
              <pre
                dir="ltr"
                className="overflow-x-auto rounded bg-[var(--bg-surface)] p-2 font-mono text-[11px] text-[var(--text-secondary)]"
              >
                {SAMPLE_CSV_TEMPLATE}
              </pre>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
