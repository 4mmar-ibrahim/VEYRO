"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  BatteryCharging,
  CheckCircle2,
  Eye,
  Gauge,
  Play,
  RotateCcw,
  Square,
  Thermometer,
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
import { driverService } from "@/lib/data/services";
import {
  getSimulatorScenario,
  SIMULATOR_SCENARIOS,
} from "@/lib/diagnostics/catalog";
import type {
  Locale,
  SimulatorScenarioId,
  VehicleScanSummary,
} from "@/types/veyro";

interface SimulatorPanelProps {
  locale: Locale;
  dict: AppDictionary;
  vehicleId: string;
  onBusyChange: (busy: boolean) => void;
  onScanSaved: (scan: VehicleScanSummary) => void;
}

type SimStatus = "idle" | "running" | "cancelled" | "completed";

export function SimulatorPanel({
  locale,
  dict,
  vehicleId,
  onBusyChange,
  onScanSaved,
}: SimulatorPanelProps) {
  const { notify } = useFeedback();
  const [scenarioId, setScenarioId] =
    React.useState<SimulatorScenarioId>("normal");
  const [status, setStatus] = React.useState<SimStatus>("idle");
  const [stepIndex, setStepIndex] = React.useState(0);
  const [savedScan, setSavedScan] = React.useState<VehicleScanSummary | null>(
    null,
  );
  const [saving, setSaving] = React.useState(false);

  const timerRef = React.useRef<number | null>(null);
  const cancelledRef = React.useRef(false);
  const requestIdRef = React.useRef<string>("");

  const scenario = getSimulatorScenario(scenarioId);
  const currentTelemetry =
    scenario.steps[Math.min(stepIndex, scenario.steps.length - 1)] ??
    scenario.steps[0]!;

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    onBusyChange(status === "running" || saving);
  }, [onBusyChange, saving, status]);

  React.useEffect(() => {
    return () => {
      clearTimer();
      onBusyChange(false);
    };
  }, [clearTimer, onBusyChange]);

  const completeSimulation = React.useCallback(
    async (activeScenarioId: SimulatorScenarioId, reqId: string) => {
      const cfg = getSimulatorScenario(activeScenarioId);
      const finalStep = cfg.steps[cfg.steps.length - 1]!;
      setSaving(true);
      try {
        const created = await driverService.saveDiagnosticScan({
          vehicleId,
          sourceType: "simulator",
          isSimulated: true,
          adapterName: "VEYRO Simulator (Simulated)",
          clientRequestId: reqId,
          scenarioId: cfg.id,
          rpm: finalStep.rpm,
          batteryVoltage: finalStep.batteryVoltage,
          coolantTempC: finalStep.coolantTempC,
          codes: cfg.codes.map((c) => ({
            code: c.code,
            severity: c.severity,
            description: c.description[locale],
          })),
          statusOverride: cfg.resultStatus,
          statusLabelOverride: cfg.statusLabel,
          recommendationOverride: cfg.recommendation,
        });
        if (cancelledRef.current) return;
        setSavedScan(created);
        setStatus("completed");
        onScanSaved(created);
        notify({
          tone: "success",
          title: dict.driver.diagnostics.simulator.completedStatus,
          description: cfg.title[locale],
        });
      } catch (err) {
        if (!cancelledRef.current) {
          setStatus("idle");
          notify({
            tone: "error",
            title: dict.states.errorTitle,
            description:
              err instanceof DataLayerError
                ? err.localizedMessage[locale]
                : dict.states.errorDesc,
          });
        }
      } finally {
        setSaving(false);
      }
    },
    [
      dict.driver.diagnostics.simulator.completedStatus,
      dict.states.errorDesc,
      dict.states.errorTitle,
      locale,
      notify,
      onScanSaved,
      vehicleId,
    ],
  );

  const runSimulation = (targetScenario: SimulatorScenarioId) => {
    clearTimer();
    cancelledRef.current = false;
    const reqId = `sim_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    requestIdRef.current = reqId;
    setSavedScan(null);
    setStepIndex(0);
    setStatus("running");

    const cfg = getSimulatorScenario(targetScenario);
    let idx = 0;

    const tick = () => {
      if (cancelledRef.current) return;
      idx += 1;
      if (idx < cfg.steps.length) {
        setStepIndex(idx);
        timerRef.current = window.setTimeout(tick, 320);
      } else {
        void completeSimulation(targetScenario, reqId);
      }
    };

    timerRef.current = window.setTimeout(tick, 320);
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    clearTimer();
    setStatus("cancelled");
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>{dict.driver.diagnostics.simulator.title}</CardTitle>
            <CardDescription>
              {dict.driver.diagnostics.simulator.subtitle}
            </CardDescription>
          </div>
          <StatusChip tone="info">
            {dict.driver.diagnostics.simulatedTelemetryBadge}
          </StatusChip>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sim-scenario-select">
              {dict.driver.diagnostics.simulator.scenarioLabel}
            </Label>
            <Select
              value={scenarioId}
              disabled={status === "running" || saving}
              onValueChange={(val) => {
                setScenarioId(val as SimulatorScenarioId);
                setStatus("idle");
                setStepIndex(0);
                setSavedScan(null);
              }}
            >
              <SelectTrigger id="sim-scenario-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SIMULATOR_SCENARIOS.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.title[locale]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              {scenario.title[locale]}
            </p>
            <p className="mt-1">{scenario.summary[locale]}</p>
          </div>
        </div>

        {/* Live Simulated Telemetry Readouts */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
            <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <Gauge className="size-3.5" />
              <span>{dict.driver.diagnostics.simulator.rpmLabel}</span>
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              {status === "idle" ? "—" : currentTelemetry.rpm}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
            <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <Thermometer className="size-3.5" />
              <span>{dict.driver.coolantLabel}</span>
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              {status === "idle" ? "—" : `${currentTelemetry.coolantTempC} °C`}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
            <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <BatteryCharging className="size-3.5" />
              <span>{dict.driver.batteryLabel}</span>
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              {status === "idle" ? "—" : currentTelemetry.batteryVoltage}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
            <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <Activity className="size-3.5" />
              <span>{dict.driver.diagnostics.simulator.progressLabel}</span>
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              {status === "idle" ? "0%" : `${currentTelemetry.progressPct}%`}
            </p>
          </div>
        </div>

        {/* Status Banner */}
        {status === "running" ? (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-4 py-3 text-sm text-[var(--status-info-text)]"
          >
            {dict.driver.diagnostics.simulator.runningStatus}
          </div>
        ) : null}

        {status === "cancelled" ? (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning-text)]"
          >
            {dict.driver.diagnostics.simulator.cancelledStatus}
          </div>
        ) : null}

        {status === "completed" && savedScan ? (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-center gap-2 text-sm font-medium text-[var(--status-healthy-text)]">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{dict.driver.diagnostics.simulator.completedStatus}</span>
            </div>
            <Button asChild size="sm">
              <Link href={`/${locale}/driver/scans/${savedScan.id}`}>
                <Eye className="size-3.5" />
                <span>{dict.driver.diagnostics.simulator.viewResultAction}</span>
              </Link>
            </Button>
          </div>
        ) : null}

        {/* Action Controls */}
        <div className="flex flex-wrap gap-2">
          {status === "running" || saving ? (
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={handleCancel}
            >
              <Square className="size-4" />
              <span>{dict.driver.diagnostics.simulator.cancelAction}</span>
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => runSimulation(scenarioId)}
            >
              {status === "completed" || status === "cancelled" ? (
                <>
                  <RotateCcw className="size-4" />
                  <span>{dict.driver.diagnostics.simulator.retryAction}</span>
                </>
              ) : (
                <>
                  <Play className="size-4" />
                  <span>{dict.driver.diagnostics.simulator.startAction}</span>
                </>
              )}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
