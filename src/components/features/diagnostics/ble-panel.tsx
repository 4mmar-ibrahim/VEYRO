"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  CheckCircle2,
  Eye,
  FileUp,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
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
import { driverService, type SaveDiagnosticScanInput } from "@/lib/data/services";
import {
  BleAdapterError,
  type BleConnectionState,
  type BleDeviceDescriptor,
  type BleObdAdapter,
  type BleReadProgress,
  isWebBluetoothSupported,
  SimulatedBleObdAdapter,
  WebBluetoothObdAdapter,
} from "@/lib/diagnostics/ble-adapter";
import {
  BLE_ADAPTER_PROFILES,
  type BleAdapterProfileId,
  getWebBluetoothCapability,
  mapBleSnapshotToScanInput,
} from "@/lib/diagnostics/elm327-protocol";
import type { Locale, StatusTone, VehicleScanSummary } from "@/types/veyro";

interface BlePanelProps {
  locale: Locale;
  dict: AppDictionary;
  vehicleId: string;
  onBusyChange: (busy: boolean) => void;
  onScanSaved: (scan: VehicleScanSummary) => void;
  onSwitchMethod?: (mode: "simulator" | "manual") => void;
}

function toneForBleState(state: BleConnectionState): StatusTone {
  switch (state) {
    case "connected":
      return "healthy";
    case "selecting":
    case "connecting":
    case "scanning":
      return "info";
    case "failed":
      return "critical";
    case "unsupported":
    case "disconnected":
    case "ready":
      return "neutral";
  }
}

export function BlePanel({
  locale,
  dict,
  vehicleId,
  onBusyChange,
  onScanSaved,
  onSwitchMethod,
}: BlePanelProps) {
  const { notify } = useFeedback();

  const [bleState, setBleState] = React.useState<BleConnectionState>("ready");
  const [unsupportedReason, setUnsupportedReason] = React.useState<
    "insecure_context" | "api_unavailable" | null
  >(null);
  const [profileId, setProfileId] =
    React.useState<BleAdapterProfileId>("auto_elm327");
  const [useSimulatedBle, setUseSimulatedBle] = React.useState(false);
  const [simulateFailNext, setSimulateFailNext] = React.useState(false);
  const [simulateIncompleteNext, setSimulateIncompleteNext] =
    React.useState(false);
  const [device, setDevice] = React.useState<BleDeviceDescriptor | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [liveProgress, setLiveProgress] =
    React.useState<BleReadProgress | null>(null);
  const [savingSnapshot, setSavingSnapshot] = React.useState(false);
  const [pendingSaveInput, setPendingSaveInput] =
    React.useState<SaveDiagnosticScanInput | null>(null);
  const [savedScan, setSavedScan] = React.useState<VehicleScanSummary | null>(
    null,
  );

  const adapterRef = React.useRef<BleObdAdapter | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const saveLockRef = React.useRef(false);

  const checkCapability = React.useCallback(() => {
    const cap = getWebBluetoothCapability();
    if (!cap.supported) {
      setUnsupportedReason(
        cap.reason === "supported" ? "api_unavailable" : cap.reason,
      );
      setBleState("unsupported");
      return false;
    }
    setUnsupportedReason(null);
    return true;
  }, []);

  React.useEffect(() => {
    if (checkCapability()) {
      setBleState("ready");
    }
  }, [checkCapability]);

  React.useEffect(() => {
    onBusyChange(
      savingSnapshot ||
        bleState === "selecting" ||
        bleState === "connecting" ||
        bleState === "scanning",
    );
  }, [bleState, onBusyChange, savingSnapshot]);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      void adapterRef.current?.disconnect();
      onBusyChange(false);
    };
  }, [onBusyChange]);

  const startConnectionFlow = async (simulatedMode: boolean) => {
    setErrorMessage(null);
    setErrorCode(null);
    setSavedScan(null);
    setPendingSaveInput(null);
    setLiveProgress(null);

    await adapterRef.current?.disconnect().catch(() => {});

    const adapter: BleObdAdapter = simulatedMode
      ? new SimulatedBleObdAdapter({
          simulateFailure: simulateFailNext,
          simulateIncompleteRead: simulateIncompleteNext,
        })
      : new WebBluetoothObdAdapter({ profileId });
    adapterRef.current = adapter;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setBleState("selecting");
      const picked = await adapter.selectAdapter();
      if (controller.signal.aborted) {
        await adapter.disconnect();
        return;
      }
      setDevice(picked);

      setBleState("connecting");
      await adapter.connect(picked, (disconnectErr) => {
        // Unexpected gattserverdisconnected outside manual disconnect
        if (controller.signal.aborted) return;
        setDevice(null);
        setLiveProgress(null);
        setBleState((prev) =>
          prev === "scanning" ? "failed" : "disconnected",
        );
        setErrorCode(disconnectErr.code);
        setErrorMessage(disconnectErr.localizedMessage[locale]);
      });

      if (controller.signal.aborted) {
        await adapter.disconnect();
        return;
      }

      setBleState("connected");
    } catch (err) {
      if (controller.signal.aborted) return;
      await adapter.disconnect().catch(() => {});
      setDevice(null);
      if (
        err instanceof BleAdapterError &&
        (err.code === "unsupported_browser" || err.code === "insecure_context")
      ) {
        setUnsupportedReason(
          err.code === "insecure_context"
            ? "insecure_context"
            : "api_unavailable",
        );
        setBleState("unsupported");
        setErrorCode(err.code);
        setErrorMessage(err.localizedMessage[locale]);
        return;
      }
      setBleState("failed");
      setErrorCode(err instanceof BleAdapterError ? err.code : "unknown");
      setErrorMessage(
        err instanceof BleAdapterError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc,
      );
    }
  };

  const persistScanOnce = async (payload: SaveDiagnosticScanInput) => {
    if (saveLockRef.current) return;
    saveLockRef.current = true;
    setSavingSnapshot(true);
    try {
      const saved = await driverService.saveDiagnosticScan(payload);
      setPendingSaveInput(null);
      setSavedScan(saved);
      setBleState("connected");
      onScanSaved(saved);
      notify({
        tone: "success",
        title: dict.driver.diagnostics.sourceLabels[saved.sourceType],
        description: `${saved.dtcCount} ${dict.common.dtcUnit}`,
      });
    } catch (err) {
      setPendingSaveInput(payload);
      setBleState("failed");
      setErrorCode("save_failed");
      setErrorMessage(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc,
      );
    } finally {
      saveLockRef.current = false;
      setSavingSnapshot(false);
    }
  };

  const handleStartReadOnlyScan = async () => {
    const adapter = adapterRef.current;
    if (!adapter || bleState !== "connected" || saveLockRef.current) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setErrorMessage(null);
    setErrorCode(null);
    setSavedScan(null);
    setPendingSaveInput(null);
    setLiveProgress(null);
    setBleState("scanning");

    const clientRequestId = `ble_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    try {
      const result = await adapter.readSnapshot(
        (progress) => {
          if (!controller.signal.aborted) {
            setLiveProgress(progress);
          }
        },
        controller.signal,
      );

      if (controller.signal.aborted) return;

      const scanInput = mapBleSnapshotToScanInput({
        vehicleId,
        clientRequestId,
        snapshot: result,
      });

      await persistScanOnce(scanInput);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof BleAdapterError && err.code === "disconnected") {
        setDevice(null);
      }
      setBleState("failed");
      setErrorCode(
        err instanceof BleAdapterError ? err.code : "incomplete_scan",
      );
      setErrorMessage(
        err instanceof BleAdapterError || err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc,
      );
    }
  };

  const handleCancel = async () => {
    abortRef.current?.abort();
    await adapterRef.current?.disconnect().catch(() => {});
    setDevice(null);
    setLiveProgress(null);
    setErrorMessage(null);
    setErrorCode(null);
    setPendingSaveInput(null);
    setBleState(
      useSimulatedBle || isWebBluetoothSupported() ? "ready" : "unsupported",
    );
  };

  const handleDisconnect = async () => {
    abortRef.current?.abort();
    await adapterRef.current?.disconnect().catch(() => {});
    setDevice(null);
    setLiveProgress(null);
    setErrorMessage(null);
    setErrorCode(null);
    setPendingSaveInput(null);
    setBleState("disconnected");
  };

  const activeProfile = BLE_ADAPTER_PROFILES[profileId];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{dict.driver.diagnostics.ble.title}</CardTitle>
              <StatusChip tone="neutral" withDot={false}>
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-3" />
                  {dict.driver.diagnostics.readOnlyTag}
                </span>
              </StatusChip>
            </div>
            <CardDescription>
              {dict.driver.diagnostics.ble.subtitle}
            </CardDescription>
          </div>
          <StatusChip tone={toneForBleState(bleState)}>
            {savingSnapshot
              ? dict.driver.diagnostics.ble.savingSnapshotLabel
              : dict.driver.diagnostics.ble.stateLabels[bleState]}
          </StatusChip>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Adapter Profile & Browser Documentation */}
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm">
          <div>
            <p className="font-semibold text-[var(--text-primary)]">
              {dict.driver.diagnostics.ble.instructionsTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {dict.driver.diagnostics.ble.instructionsBody}
            </p>
          </div>

          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ble-adapter-profile"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                {dict.driver.diagnostics.ble.adapterProfileLabel}
              </label>
              <Select
                value={profileId}
                disabled={
                  bleState === "selecting" ||
                  bleState === "connecting" ||
                  bleState === "scanning" ||
                  bleState === "connected"
                }
                onValueChange={(val) =>
                  setProfileId(val as BleAdapterProfileId)
                }
              >
                <SelectTrigger id="ble-adapter-profile" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(BLE_ADAPTER_PROFILES).map((prof) => (
                    <SelectItem key={prof.id} value={prof.id}>
                      {prof.label[locale]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {activeProfile.description[locale]}
              </p>
            </div>

            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[11px] leading-relaxed text-[var(--text-muted)]">
              {dict.driver.diagnostics.ble.browserRequirements}
            </div>
          </div>
        </div>

        {/* Simulated BLE Honesty Notice */}
        {useSimulatedBle ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 text-sm text-[var(--status-info-text)]"
          >
            <div className="flex items-center gap-2">
              <Bluetooth className="size-4 shrink-0" />
              <span>{dict.driver.diagnostics.ble.simulatedBleNotice}</span>
            </div>
            <StatusChip tone="info" withDot={false}>
              {dict.driver.diagnostics.simulatedTag}
            </StatusChip>
          </div>
        ) : null}

        {/* Unsupported Browser / Insecure Context State */}
        {bleState === "unsupported" ? (
          <div
            role="status"
            className="space-y-3 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4"
          >
            <div className="flex items-start gap-2.5 text-sm text-[var(--status-warning-text)]">
              <BluetoothOff className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {unsupportedReason === "insecure_context"
                    ? locale === "ar"
                      ? "يتطلب Web Bluetooth سياق HTTPS آمن (أو localhost)."
                      : "Web Bluetooth requires a secure HTTPS (or localhost) context."
                    : dict.driver.diagnostics.ble.unsupportedNotice}
                </p>
                <p className="text-xs opacity-90">
                  {dict.driver.diagnostics.ble.browserRequirements}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setUseSimulatedBle(true);
                  setBleState("ready");
                }}
              >
                {dict.driver.diagnostics.ble.trySimulatedBleAction}
              </Button>
              {onSwitchMethod ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onSwitchMethod("simulator")}
                  >
                    <Sparkles className="size-3.5" />
                    <span>
                      {dict.driver.diagnostics.ble.simulatorAlternativeAction}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onSwitchMethod("manual")}
                  >
                    <FileUp className="size-3.5" />
                    <span>
                      {dict.driver.diagnostics.ble.manualAlternativeAction}
                    </span>
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Demo Failure Toggles (available when testing Simulated BLE) */}
        {useSimulatedBle &&
        (bleState === "ready" ||
          bleState === "disconnected" ||
          bleState === "failed") ? (
          <div className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={simulateFailNext}
                onChange={(e) => setSimulateFailNext(e.target.checked)}
                className="size-4 accent-[var(--brand-primary)]"
              />
              <span>{dict.driver.diagnostics.ble.simulateFailureToggle}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={simulateIncompleteNext}
                onChange={(e) => setSimulateIncompleteNext(e.target.checked)}
                className="size-4 accent-[var(--brand-primary)]"
              />
              <span>
                {dict.driver.diagnostics.ble.simulateIncompleteToggle}
              </span>
            </label>
          </div>
        ) : null}

        {/* Connected Device Banner */}
        {device && (bleState === "connected" || bleState === "scanning") ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-3.5 text-sm text-[var(--status-healthy-text)]">
            <div className="flex items-center gap-2">
              <BluetoothConnected className="size-4 shrink-0" />
              <span className="font-semibold">{device.name}</span>
              {device.matchedServiceUuid ? (
                <span className="font-mono text-[11px] opacity-80">
                  ({device.matchedServiceUuid.slice(4, 8).toUpperCase()})
                </span>
              ) : null}
            </div>
            <StatusChip
              tone={device.isSimulated ? "info" : "healthy"}
              withDot={false}
            >
              {device.isSimulated
                ? dict.driver.diagnostics.simulatedTag
                : dict.driver.diagnostics.readOnlyTag}
            </StatusChip>
          </div>
        ) : null}

        {/* Live Adapter Telemetry (explicitly kept separate from Saved Historical Snapshot) */}
        {liveProgress ? (
          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusChip tone="info">
                {useSimulatedBle || device?.isSimulated
                  ? dict.driver.diagnostics.simulatedTelemetryBadge
                  : dict.driver.diagnostics.ble.liveHardwareTelemetryBadge}
              </StatusChip>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {liveProgress.stepLabel[locale]}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                <span className="text-[var(--text-muted)]">RPM</span>
                <p className="mt-0.5 font-mono text-base font-bold">
                  {liveProgress.telemetry.rpm !== null
                    ? `${liveProgress.telemetry.rpm} rpm`
                    : dict.driver.diagnostics.unavailableReading}
                </p>
              </div>
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                <span className="text-[var(--text-muted)]">
                  {dict.driver.coolantLabel}
                </span>
                <p className="mt-0.5 font-mono text-base font-bold">
                  {liveProgress.telemetry.coolantTempC !== null
                    ? `${liveProgress.telemetry.coolantTempC} °C`
                    : dict.driver.diagnostics.unavailableReading}
                </p>
              </div>
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                <span className="text-[var(--text-muted)]">
                  {dict.driver.batteryLabel}
                </span>
                <p className="mt-0.5 font-mono text-base font-bold">
                  {liveProgress.telemetry.batteryVoltage ??
                    dict.driver.diagnostics.unavailableReading}
                </p>
              </div>
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                <span className="text-[var(--text-muted)]">
                  {dict.driver.diagnostics.simulator.progressLabel}
                </span>
                <p className="mt-0.5 font-mono text-base font-bold">
                  {`${liveProgress.pct}%`}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {/* Error Banner (Permission Denial / Timeout / Unexpected Disconnect / Incomplete Scan) */}
        {(bleState === "failed" || bleState === "disconnected") &&
        errorMessage ? (
          <div
            role="alert"
            className="space-y-3 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3.5 text-sm text-[var(--status-critical-text)]"
          >
            <div className="flex items-start gap-2">
              {errorCode === "permission_denied" ? (
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              )}
              <span>{errorMessage}</span>
            </div>

            {onSwitchMethod ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSwitchMethod("simulator")}
                >
                  {dict.driver.diagnostics.ble.simulatorAlternativeAction}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSwitchMethod("manual")}
                >
                  {dict.driver.diagnostics.ble.manualAlternativeAction}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Saved Historical Snapshot Banner (strictly distinct from Live Telemetry) */}
        {savedScan ? (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--status-healthy-text)]">
              <CheckCircle2 className="size-4 shrink-0" />
              <StatusChip tone="healthy" withDot={false}>
                {dict.driver.diagnostics.savedSnapshotBadge}
              </StatusChip>
              <span>
                {`${dict.driver.diagnostics.sourceLabels[savedScan.sourceType]} · ${savedScan.dtcCount} ${dict.common.dtcUnit}`}
              </span>
            </div>
            <Button asChild size="sm">
              <Link href={`/${locale}/driver/scans/${savedScan.id}`}>
                <Eye className="size-3.5" />
                <span>{dict.driver.diagnostics.history.viewResult}</span>
              </Link>
            </Button>
          </div>
        ) : null}

        {/* State-Driven Action Buttons */}
        <div className="flex flex-wrap gap-2">
          {bleState === "ready" ? (
            <>
              <Button
                type="button"
                onClick={() => void startConnectionFlow(useSimulatedBle)}
              >
                <Bluetooth className="size-4" />
                <span>{dict.driver.diagnostics.ble.startSelectAction}</span>
              </Button>
              {!useSimulatedBle ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setUseSimulatedBle(true)}
                >
                  {dict.driver.diagnostics.ble.trySimulatedBleAction}
                </Button>
              ) : null}
            </>
          ) : null}

          {bleState === "selecting" ||
          bleState === "connecting" ||
          bleState === "scanning" ? (
            <Button
              type="button"
              variant="destructive"
              disabled={savingSnapshot}
              onClick={() => void handleCancel()}
            >
              <Square className="size-4" />
              <span>{dict.driver.diagnostics.ble.cancelAction}</span>
            </Button>
          ) : null}

          {bleState === "connected" ? (
            <>
              <Button
                type="button"
                disabled={savingSnapshot}
                onClick={() => void handleStartReadOnlyScan()}
              >
                <Play className="size-4" />
                <span>{dict.driver.diagnostics.ble.startScanAction}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={savingSnapshot}
                onClick={() => void handleDisconnect()}
              >
                {dict.driver.diagnostics.ble.disconnectAction}
              </Button>
            </>
          ) : null}

          {bleState === "failed" || bleState === "disconnected" ? (
            <>
              {pendingSaveInput ? (
                <Button
                  type="button"
                  disabled={savingSnapshot}
                  onClick={() => void persistScanOnce(pendingSaveInput)}
                >
                  <RotateCcw className="size-4" />
                  <span>{dict.driver.diagnostics.ble.retrySaveAction}</span>
                </Button>
              ) : null}
              <Button
                type="button"
                variant={pendingSaveInput ? "outline" : "primary"}
                disabled={savingSnapshot}
                onClick={() => void startConnectionFlow(useSimulatedBle)}
              >
                <RotateCcw className="size-4" />
                <span>{dict.driver.diagnostics.ble.retryAction}</span>
              </Button>
            </>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
