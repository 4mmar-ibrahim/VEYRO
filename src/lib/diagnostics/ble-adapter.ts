import type { DiagnosticCode, LocalizedText } from "@/types/veyro";
import { buildDiagnosticCode } from "./catalog";
import {
  assertReadOnlyObdCommand,
  BLE_ADAPTER_PROFILES,
  BLE_CHAR_FFE1_SHARED,
  BLE_CHAR_FFF1_NOTIFY,
  BLE_CHAR_FFF2_WRITE,
  BLE_CHAR_ISSC_NOTIFY,
  BLE_CHAR_ISSC_WRITE,
  BLE_SERVICE_FFE0,
  BLE_SERVICE_FFF0,
  BLE_SERVICE_ISSC,
  type BleAdapterProfileId,
  type BleLiveScanSnapshot,
  type BleTelemetryReadingState,
  buildCodesFromElmStrings,
  detectElmFatalBusError,
  getWebBluetoothCapability,
  isElmNoDataResponse,
  parseElmCoolantResponse,
  parseElmMode03DtcResponse,
  parseElmPid0100Supported,
  parseElmRpmResponse,
  parseElmVoltageResponse,
  type SupportedPidSummary,
} from "./elm327-protocol";

export type BleConnectionState =
  | "unsupported"
  | "ready"
  | "selecting"
  | "connecting"
  | "connected"
  | "scanning"
  | "disconnected"
  | "failed";

export type BleErrorCode =
  | "unsupported_browser"
  | "insecure_context"
  | "permission_denied"
  | "selection_cancelled"
  | "connection_failed"
  | "timeout"
  | "cancelled"
  | "disconnected"
  | "incomplete_scan"
  | "protocol_violation";

export interface BleDeviceDescriptor {
  id: string;
  name: string;
  isSimulated: boolean;
  profileId: BleAdapterProfileId;
  matchedServiceUuid?: string;
}

export interface BleReadProgress {
  pct: number;
  stepLabel: LocalizedText;
  telemetry: BleTelemetryReadingState;
  supportedPids?: SupportedPidSummary | null;
}

export type BleReadResult = BleLiveScanSnapshot;

export interface BleObdAdapter {
  readonly mode: "web_bluetooth" | "simulated_demo";
  readonly readOnly: true;
  selectAdapter: () => Promise<BleDeviceDescriptor>;
  connect: (
    device: BleDeviceDescriptor,
    onUnexpectedDisconnect?: (reason: BleAdapterError) => void,
  ) => Promise<void>;
  readSnapshot: (
    onProgress: (progress: BleReadProgress) => void,
    signal?: AbortSignal,
  ) => Promise<BleReadResult>;
  disconnect: () => Promise<void>;
}

export interface WebBluetoothCharacteristic {
  uuid: string;
  properties?: {
    read?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
  value?: DataView | null;
  startNotifications: () => Promise<WebBluetoothCharacteristic>;
  stopNotifications?: () => Promise<WebBluetoothCharacteristic>;
  addEventListener: (
    type: "characteristicvaluechanged",
    listener: (event: Event) => void,
  ) => void;
  removeEventListener: (
    type: "characteristicvaluechanged",
    listener: (event: Event) => void,
  ) => void;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

export interface WebBluetoothService {
  uuid: string;
  getCharacteristic: (uuid: string) => Promise<WebBluetoothCharacteristic>;
}

export interface WebBluetoothGattServer {
  connected: boolean;
  connect: () => Promise<WebBluetoothGattServer>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<WebBluetoothService>;
}

export interface WebBluetoothDevice {
  id?: string;
  name?: string;
  gatt?: WebBluetoothGattServer;
  addEventListener?: (
    type: "gattserverdisconnected",
    listener: (event: Event) => void,
  ) => void;
  removeEventListener?: (
    type: "gattserverdisconnected",
    listener: (event: Event) => void,
  ) => void;
}

export interface NavigatorBluetoothApi {
  requestDevice: (options: {
    acceptAllDevices?: boolean;
    filters?: Array<{ services?: string[]; namePrefix?: string }>;
    optionalServices?: string[];
  }) => Promise<WebBluetoothDevice>;
}

export function isWebBluetoothSupported(): boolean {
  return getWebBluetoothCapability().supported;
}

export class BleAdapterError extends Error {
  public readonly code: BleErrorCode;
  public readonly localizedMessage: LocalizedText;

  constructor(code: BleErrorCode, localizedMessage: LocalizedText) {
    super(localizedMessage.en);
    this.name = "BleAdapterError";
    this.code = code;
    this.localizedMessage = localizedMessage;
  }
}

interface ActiveTransportPair {
  serviceUuid: string;
  rxChar: WebBluetoothCharacteristic;
  txChar: WebBluetoothCharacteristic;
}

const SERVICE_CHARACTERISTIC_CANDIDATES: ReadonlyArray<{
  serviceUuid: string;
  rxUuids: readonly string[];
  txUuids: readonly string[];
}> = [
  {
    serviceUuid: BLE_SERVICE_FFF0,
    rxUuids: [BLE_CHAR_FFF1_NOTIFY],
    txUuids: [BLE_CHAR_FFF2_WRITE],
  },
  {
    serviceUuid: BLE_SERVICE_FFE0,
    rxUuids: [BLE_CHAR_FFE1_SHARED],
    txUuids: [BLE_CHAR_FFE1_SHARED],
  },
  {
    serviceUuid: BLE_SERVICE_ISSC,
    rxUuids: [BLE_CHAR_ISSC_NOTIFY],
    txUuids: [BLE_CHAR_ISSC_WRITE],
  },
];

export interface WebBluetoothAdapterOptions {
  profileId?: BleAdapterProfileId;
  commandTimeoutMs?: number;
  resetTimeoutMs?: number;
  interCommandDelayMs?: number;
  bluetoothOverride?: NavigatorBluetoothApi;
}

function classifyBrowserSelectError(err: unknown): BleAdapterError {
  if (err instanceof BleAdapterError) return err;
  const domName =
    err && typeof err === "object" && "name" in err
      ? String((err as { name?: unknown }).name)
      : "";
  const domMsg =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message)
      : "";

  if (
    domName === "NotAllowedError" ||
    domName === "SecurityError" ||
    /permission|policy|allowed|denied|blocked/i.test(domMsg)
  ) {
    return new BleAdapterError("permission_denied", {
      en: "Bluetooth permission was denied or blocked by browser permissions policy. Allow Bluetooth access and retry.",
      ar: "تم رفض إذن البلوتوث أو حظره بواسطة سياسة المتصفح. اسمح بالوصول ثم أعد المحاولة.",
    });
  }

  return new BleAdapterError("selection_cancelled", {
    en: "Adapter selection was cancelled or no compatible ELM327 BLE adapter was chosen.",
    ar: "تم إلغاء اختيار المحول أو لم يتم تحديد محول ELM327 BLE متوافق.",
  });
}

function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(
        new BleAdapterError("cancelled", {
          en: "BLE operation cancelled.",
          ar: "تم إلغاء عملية البلوتوث.",
        }),
      );
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new BleAdapterError("cancelled", {
          en: "BLE operation cancelled.",
          ar: "تم إلغاء عملية البلوتوث.",
        }),
      );
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Real read-only Web Bluetooth ELM327/OBD-II GATT client running inside the browser.
 * Explicitly enforces a read-only command whitelist (Mode 01/03 + safe AT setup).
 */
export class WebBluetoothObdAdapter implements BleObdAdapter {
  public readonly mode = "web_bluetooth" as const;
  public readonly readOnly = true as const;

  private readonly profileId: BleAdapterProfileId;
  private readonly commandTimeoutMs: number;
  private readonly resetTimeoutMs: number;
  private readonly interCommandDelayMs: number;
  private readonly bluetoothOverride?: NavigatorBluetoothApi;

  private selectedDevice: WebBluetoothDevice | null = null;
  private activeGatt: WebBluetoothGattServer | null = null;
  private transportPair: ActiveTransportPair | null = null;
  private unexpectedDisconnectHandler: ((reason: BleAdapterError) => void) | null =
    null;
  private manualDisconnectInProgress = false;

  private gattDisconnectedListener: ((event: Event) => void) | null = null;
  private valueChangedListener: ((event: Event) => void) | null = null;
  private incomingBuffer = "";
  private activeChunkWaiter: {
    resolve: (raw: string) => void;
    reject: (err: BleAdapterError) => void;
    timer: ReturnType<typeof setTimeout>;
    cleanupSignal?: () => void;
  } | null = null;

  constructor(options?: WebBluetoothAdapterOptions) {
    this.profileId = options?.profileId ?? "auto_elm327";
    this.commandTimeoutMs = options?.commandTimeoutMs ?? 4500;
    this.resetTimeoutMs = options?.resetTimeoutMs ?? 5500;
    this.interCommandDelayMs = options?.interCommandDelayMs ?? 30;
    this.bluetoothOverride = options?.bluetoothOverride;
  }

  public async selectAdapter(): Promise<BleDeviceDescriptor> {
    if (!this.bluetoothOverride) {
      const cap = getWebBluetoothCapability();
      if (!cap.supported) {
        if (cap.reason === "insecure_context") {
          throw new BleAdapterError("insecure_context", {
            en: "Web Bluetooth requires a secure HTTPS (or localhost) context.",
            ar: "يتطلب Web Bluetooth اتصالاً آمناً عبر HTTPS أو localhost.",
          });
        }
        throw new BleAdapterError("unsupported_browser", {
          en: "Web Bluetooth is not available in this browser.",
          ar: "واجهة Web Bluetooth غير متوفرة في هذا المتصفح.",
        });
      }
    }

    const bluetooth =
      this.bluetoothOverride ??
      (navigator as Navigator & { bluetooth?: NavigatorBluetoothApi }).bluetooth;
    if (!bluetooth?.requestDevice) {
      throw new BleAdapterError("unsupported_browser", {
        en: "Web Bluetooth is not available in this browser.",
        ar: "واجهة Web Bluetooth غير متوفرة في هذا المتصفح.",
      });
    }

    const profile = BLE_ADAPTER_PROFILES[this.profileId];
    try {
      const device = await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [...profile.optionalServices],
      });
      this.selectedDevice = device;
      return {
        id: device.id ?? "ble-obd-adapter",
        name:
          device.name?.trim() ||
          (this.profileId === "veepeak_fff0"
            ? "Veepeak OBDCheck BLE+"
            : "ELM327 BLE Adapter"),
        isSimulated: false,
        profileId: this.profileId,
      };
    } catch (err) {
      throw classifyBrowserSelectError(err);
    }
  }

  public async connect(
    deviceDescriptor: BleDeviceDescriptor,
    onUnexpectedDisconnect?: (reason: BleAdapterError) => void,
  ): Promise<void> {
    if (!this.selectedDevice?.gatt) {
      throw new BleAdapterError("connection_failed", {
        en: "Selected BLE device does not expose a GATT OBD-II server.",
        ar: "الجهاز المختار لا يوفر خادم GATT متوافقاً مع OBD-II.",
      });
    }

    this.manualDisconnectInProgress = false;
    this.unexpectedDisconnectHandler = onUnexpectedDisconnect ?? null;

    this.gattDisconnectedListener = () => {
      if (this.manualDisconnectInProgress) return;
      const err = new BleAdapterError("disconnected", {
        en: "BLE adapter disconnected unexpectedly before diagnostics finished. No incomplete scan was saved.",
        ar: "انقطع اتصال محول البلوتوث بشكل مفاجئ قبل اكتمال الفحص. لم يتم حفظ أي نتيجة غير مكتملة.",
      });
      if (this.activeChunkWaiter) {
        const waiter = this.activeChunkWaiter;
        this.activeChunkWaiter = null;
        clearTimeout(waiter.timer);
        waiter.cleanupSignal?.();
        waiter.reject(err);
      }
      void this.cleanupResourcesOnly();
      this.unexpectedDisconnectHandler?.(err);
    };
    this.selectedDevice.addEventListener?.(
      "gattserverdisconnected",
      this.gattDisconnectedListener,
    );

    try {
      const server = await this.selectedDevice.gatt.connect();
      this.activeGatt = server;
      const pair = await this.discoverSupportedTransport(server);
      this.transportPair = pair;
      deviceDescriptor.matchedServiceUuid = pair.serviceUuid;

      const decoder = new TextDecoder();
      this.valueChangedListener = (event: Event) => {
        const target = event.target as WebBluetoothCharacteristic | null;
        const dataView = target?.value;
        if (!dataView) return;
        const text = decoder.decode(
          new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength),
        );
        this.incomingBuffer += text;
        if (this.incomingBuffer.includes(">") && this.activeChunkWaiter) {
          const waiter = this.activeChunkWaiter;
          this.activeChunkWaiter = null;
          clearTimeout(waiter.timer);
          waiter.cleanupSignal?.();
          const complete = this.incomingBuffer;
          this.incomingBuffer = "";
          waiter.resolve(complete);
        }
      };

      pair.rxChar.addEventListener(
        "characteristicvaluechanged",
        this.valueChangedListener,
      );
      await pair.rxChar.startNotifications();
    } catch (err) {
      await this.disconnect();
      if (err instanceof BleAdapterError) {
        throw err;
      }
      throw new BleAdapterError("connection_failed", {
        en: "Failed to connect to a supported ELM327 GATT service (FFF0/FFE0/ISSC).",
        ar: "تعذر الاتصال بخدمة GATT متوافقة مع ELM327 (مثل FFF0 أو FFE0).",
      });
    }
  }

  private async discoverSupportedTransport(
    server: WebBluetoothGattServer,
  ): Promise<ActiveTransportPair> {
    const allowedServices = new Set(
      BLE_ADAPTER_PROFILES[this.profileId].optionalServices,
    );
    const orderedCandidates = SERVICE_CHARACTERISTIC_CANDIDATES.filter((c) =>
      allowedServices.has(c.serviceUuid),
    );

    for (const candidate of orderedCandidates) {
      try {
        const service = await server.getPrimaryService(candidate.serviceUuid);
        let rxChar: WebBluetoothCharacteristic | null = null;
        let txChar: WebBluetoothCharacteristic | null = null;

        for (const rxUuid of candidate.rxUuids) {
          try {
            rxChar = await service.getCharacteristic(rxUuid);
            break;
          } catch {
            // Try next candidate UUID
          }
        }
        for (const txUuid of candidate.txUuids) {
          try {
            txChar = await service.getCharacteristic(txUuid);
            break;
          } catch {
            // Try next candidate UUID
          }
        }

        if (rxChar && txChar) {
          return {
            serviceUuid: candidate.serviceUuid,
            rxChar,
            txChar,
          };
        }
      } catch {
        // Service not exposed on this dongle; check next profile candidate
      }
    }

    throw new BleAdapterError("connection_failed", {
      en: "Connected device does not expose compatible ELM327 UART characteristics.",
      ar: "الجهاز المتصل لا يوفر خصائص ELM327 UART المتوافقة.",
    });
  }

  private async writeCommandToCharacteristic(
    txChar: WebBluetoothCharacteristic,
    bytes: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    if (
      txChar.properties?.writeWithoutResponse &&
      typeof txChar.writeValueWithoutResponse === "function"
    ) {
      await txChar.writeValueWithoutResponse(bytes);
      return;
    }
    if (typeof txChar.writeValueWithResponse === "function") {
      await txChar.writeValueWithResponse(bytes);
      return;
    }
    if (typeof txChar.writeValueWithoutResponse === "function") {
      await txChar.writeValueWithoutResponse(bytes);
      return;
    }
    if (typeof txChar.writeValue === "function") {
      await txChar.writeValue(bytes);
      return;
    }
    throw new BleAdapterError("connection_failed", {
      en: "Selected GATT write characteristic does not support write operations.",
      ar: "خاصية الإرسال في المحول لا تدعم الكتابة.",
    });
  }

  public async sendCommand(
    rawCommand: string,
    signal?: AbortSignal,
    timeoutOverrideMs?: number,
  ): Promise<string> {
    let normalizedCommand: string;
    try {
      normalizedCommand = assertReadOnlyObdCommand(rawCommand);
    } catch (err) {
      throw new BleAdapterError("protocol_violation", {
        en: err instanceof Error ? err.message : "Blocked non-read-only command.",
        ar: "تم منع أمر غير مصرح به (القراءة فقط مسموحة).",
      });
    }

    if (signal?.aborted) {
      throw new BleAdapterError("cancelled", {
        en: "BLE read cancelled before completing.",
        ar: "تم إلغاء القراءة قبل الاكتمال.",
      });
    }

    const pair = this.transportPair;
    if (!pair || !this.activeGatt?.connected) {
      throw new BleAdapterError("disconnected", {
        en: "BLE adapter disconnected before the command completed.",
        ar: "انقطع الاتصال بالمحول قبل إتمام الأمر.",
      });
    }

    const timeoutMs = timeoutOverrideMs ?? this.commandTimeoutMs;
    this.incomingBuffer = "";

    const responsePromise = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.activeChunkWaiter) {
          this.activeChunkWaiter.cleanupSignal?.();
          this.activeChunkWaiter = null;
        }
        reject(
          new BleAdapterError("timeout", {
            en: `OBD-II adapter timed out waiting for "${normalizedCommand}" (${Math.round(timeoutMs / 1000)}s).`,
            ar: `انتهت مهلة انتظار استجابة المحول للأمر "${normalizedCommand}".`,
          }),
        );
      }, timeoutMs);

      const onAbort = () => {
        clearTimeout(timer);
        if (this.activeChunkWaiter) {
          this.activeChunkWaiter = null;
        }
        reject(
          new BleAdapterError("cancelled", {
            en: "BLE read cancelled.",
            ar: "تم إلغاء القراءة عبر البلوتوث.",
          }),
        );
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      this.activeChunkWaiter = {
        resolve,
        reject,
        timer,
        cleanupSignal: () => signal?.removeEventListener("abort", onAbort),
      };
    });

    const payloadBytes = new TextEncoder().encode(`${normalizedCommand}\r`);
    try {
      await this.writeCommandToCharacteristic(
        pair.txChar,
        payloadBytes as unknown as Uint8Array<ArrayBuffer>,
      );
    } catch (err) {
      if (this.activeChunkWaiter) {
        const waiter = this.activeChunkWaiter;
        this.activeChunkWaiter = null;
        clearTimeout(waiter.timer);
        waiter.cleanupSignal?.();
      }
      if (err instanceof BleAdapterError) throw err;
      throw new BleAdapterError("disconnected", {
        en: "Failed writing read-only command to the BLE adapter.",
        ar: "تعذر إرسال أمر القراءة إلى محول البلوتوث.",
      });
    }

    const response = await responsePromise;
    await delayMs(this.interCommandDelayMs, signal);
    return response;
  }

  public async readSnapshot(
    onProgress: (progress: BleReadProgress) => void,
    signal?: AbortSignal,
  ): Promise<BleReadResult> {
    if (!this.activeGatt?.connected || !this.transportPair) {
      throw new BleAdapterError("disconnected", {
        en: "Adapter is not connected. Reconnect before starting a scan.",
        ar: "المحول غير متصل. أعد الاتصال قبل بدء الفحص.",
      });
    }

    const liveTelemetry: BleTelemetryReadingState = {
      rpm: null,
      coolantTempC: null,
      batteryVoltage: null,
      voltageVolts: null,
    };

    let supportedPids: SupportedPidSummary | null = null;
    const emit = (pct: number, stepEn: string, stepAr: string) => {
      onProgress({
        pct,
        stepLabel: { en: stepEn, ar: stepAr },
        telemetry: { ...liveTelemetry },
        supportedPids,
      });
    };

    emit(
      10,
      "Initializing ELM327 read-only session (ATZ / ATE0 / ATSP0)...",
      "تهيئة جلسة القراءة فقط على المحول...",
    );

    const initSequence = [
      { cmd: "ATZ", timeout: this.resetTimeoutMs },
      { cmd: "ATE0", timeout: this.commandTimeoutMs },
      { cmd: "ATL0", timeout: this.commandTimeoutMs },
      { cmd: "ATS0", timeout: this.commandTimeoutMs },
      { cmd: "ATH0", timeout: this.commandTimeoutMs },
      { cmd: "ATSP0", timeout: this.commandTimeoutMs },
    ];

    for (const step of initSequence) {
      const resp = await this.sendCommand(step.cmd, signal, step.timeout);
      const fatal = detectElmFatalBusError(resp);
      if (fatal) {
        throw new BleAdapterError("incomplete_scan", {
          en: `OBD-II adapter initialization reported "${fatal}". No scan was saved.`,
          ar: `أرجع المحول خطأ التهيئة "${fatal}". لم يتم حفظ الفحص.`,
        });
      }
    }

    emit(25, "Reading battery voltage (ATRV)...", "قراءة جهد البطارية (ATRV)...");
    const atrV = await this.sendCommand("ATRV", signal);
    const parsedVolt = parseElmVoltageResponse(atrV);
    if (parsedVolt) {
      liveTelemetry.batteryVoltage = parsedVolt.formatted;
      liveTelemetry.voltageVolts = parsedVolt.value;
    }

    emit(
      40,
      "Checking supported ECU PIDs (Mode 01 PID 00)...",
      "التحقق من القراءات المدعومة (0100)...",
    );
    const pid0100Raw = await this.sendCommand("0100", signal);
    const busError0100 = detectElmFatalBusError(pid0100Raw);
    if (busError0100) {
      throw new BleAdapterError("incomplete_scan", {
        en: `Vehicle ECU unreachable (${busError0100}). Confirm ignition is ON and retry.`,
        ar: `تعذر الوصول لكمبيوتر السيارة (${busError0100}). تأكد من تشغيل الإشعال وأعد المحاولة.`,
      });
    }
    supportedPids = parseElmPid0100Supported(pid0100Raw);

    emit(60, "Reading engine RPM (PID 010C)...", "قراءة دورات المحرك (010C)...");
    if (supportedPids === null || supportedPids.pid0CRpm) {
      const rpmRaw = await this.sendCommand("010C", signal);
      const busErrorRpm = detectElmFatalBusError(rpmRaw);
      if (busErrorRpm) {
        throw new BleAdapterError("incomplete_scan", {
          en: `Lost OBD-II communication during RPM read (${busErrorRpm}). Scan aborted.`,
          ar: `انقطع اتصال OBD-II أثناء قراءة الدورات (${busErrorRpm}).`,
        });
      }
      liveTelemetry.rpm = parseElmRpmResponse(rpmRaw);
    }

    emit(
      80,
      "Reading coolant temperature (PID 0105)...",
      "قراءة حرارة سائل التبريد (0105)...",
    );
    if (supportedPids === null || supportedPids.pid05Coolant) {
      const coolantRaw = await this.sendCommand("0105", signal);
      const busErrorCoolant = detectElmFatalBusError(coolantRaw);
      if (busErrorCoolant) {
        throw new BleAdapterError("incomplete_scan", {
          en: `Lost OBD-II communication during coolant read (${busErrorCoolant}). Scan aborted.`,
          ar: `انقطع اتصال OBD-II أثناء قراءة الحرارة (${busErrorCoolant}).`,
        });
      }
      liveTelemetry.coolantTempC = parseElmCoolantResponse(coolantRaw);
    }

    emit(
      95,
      "Reading stored diagnostic trouble codes (Mode 03)...",
      "قراءة أكواد الأعطال المسجلة (Mode 03)...",
    );
    const dtcRaw = await this.sendCommand("03", signal);
    const parsedDtc = parseElmMode03DtcResponse(dtcRaw);
    if (!parsedDtc.ok) {
      throw new BleAdapterError("incomplete_scan", {
        en: `Diagnostic trouble code read failed (${parsedDtc.errorReason ?? "incomplete"}). No partial scan was saved.`,
        ar: "تعذر إكمال قراءة أكواد الأعطال. لم يتم حفظ نتيجة ناقصة.",
      });
    }

    const ecuAnsweredMode01 =
      supportedPids !== null ||
      liveTelemetry.rpm !== null ||
      liveTelemetry.coolantTempC !== null;
    const dtcExplicitFrame = !isElmNoDataResponse(dtcRaw);

    if (!ecuAnsweredMode01 && !dtcExplicitFrame) {
      throw new BleAdapterError("incomplete_scan", {
        en: "ECU did not answer Mode 01 or Mode 03 diagnostic queries (NO DATA). Turn ignition to ON and retry.",
        ar: "لم يستجب كمبيوتر المركبة لأوامر الفحص (NO DATA). أدر المفتاح لوضع التشغيل وأعد المحاولة.",
      });
    }

    emit(100, "Read-only OBD-II snapshot ready.", "اكتملت قراءة الفحص بنجاح.");

    const adapterName =
      this.selectedDevice?.name?.trim() || "ELM327 BLE Adapter";

    return {
      adapterName,
      adapterProfileId: this.profileId,
      isSimulated: false,
      rpm: liveTelemetry.rpm,
      coolantTempC: liveTelemetry.coolantTempC,
      batteryVoltage: liveTelemetry.batteryVoltage,
      voltageVolts: liveTelemetry.voltageVolts,
      supportedPids,
      codes: buildCodesFromElmStrings(parsedDtc.codes),
    };
  }

  private async cleanupResourcesOnly(): Promise<void> {
    if (this.activeChunkWaiter) {
      const waiter = this.activeChunkWaiter;
      this.activeChunkWaiter = null;
      clearTimeout(waiter.timer);
      waiter.cleanupSignal?.();
    }

    const pair = this.transportPair;
    if (pair && this.valueChangedListener) {
      pair.rxChar.removeEventListener(
        "characteristicvaluechanged",
        this.valueChangedListener,
      );
      try {
        await pair.rxChar.stopNotifications?.();
      } catch {
        // Ignore stopNotifications errors if device already dropped
      }
    }
    this.valueChangedListener = null;
    this.transportPair = null;

    if (this.selectedDevice && this.gattDisconnectedListener) {
      this.selectedDevice.removeEventListener?.(
        "gattserverdisconnected",
        this.gattDisconnectedListener,
      );
    }
    this.gattDisconnectedListener = null;
    this.unexpectedDisconnectHandler = null;
    this.incomingBuffer = "";
    this.activeGatt = null;
  }

  public async disconnect(): Promise<void> {
    this.manualDisconnectInProgress = true;
    const gatt = this.activeGatt;
    await this.cleanupResourcesOnly();
    try {
      if (gatt?.connected) {
        gatt.disconnect();
      }
    } catch {
      // Best-effort physical GATT disconnect
    }
    this.manualDisconnectInProgress = false;
  }
}

/**
 * Clearly labeled simulated BLE adapter used exclusively when real hardware/Web Bluetooth
 * is unavailable or explicitly toggled for testing retry, timeout, disconnect, and partial PIDs.
 */
export class SimulatedBleObdAdapter implements BleObdAdapter {
  public readonly mode = "simulated_demo" as const;
  public readonly readOnly = true as const;
  private simulateFailure: boolean;
  private simulateIncompleteRead: boolean;

  constructor(options?: {
    simulateFailure?: boolean;
    simulateIncompleteRead?: boolean;
  }) {
    this.simulateFailure = Boolean(options?.simulateFailure);
    this.simulateIncompleteRead = Boolean(options?.simulateIncompleteRead);
  }

  public async selectAdapter(): Promise<BleDeviceDescriptor> {
    await delayMs(100);
    return {
      id: "sim-ble-elm327",
      name: "VEYRO Simulated BLE Adapter (Demo)",
      isSimulated: true,
      profileId: "auto_elm327",
    };
  }

  public async connect(): Promise<void> {
    await delayMs(120);
    if (this.simulateFailure) {
      this.simulateFailure = false;
      throw new BleAdapterError("connection_failed", {
        en: "Simulated BLE handshake failed (demo error for testing Retry).",
        ar: "فشل اتصال BLE التجريبي (خطأ محاكاة لاختبار إعادة المحاولة).",
      });
    }
  }

  public async readSnapshot(
    onProgress: (progress: BleReadProgress) => void,
    signal?: AbortSignal,
  ): Promise<BleReadResult> {
    const steps: Array<{
      pct: number;
      stepLabel: LocalizedText;
      telemetry: BleTelemetryReadingState;
    }> = [
      {
        pct: 25,
        stepLabel: {
          en: "Simulated ATRV battery voltage read...",
          ar: "محاكاة قراءة جهد البطارية (ATRV)...",
        },
        telemetry: {
          rpm: null,
          coolantTempC: null,
          batteryVoltage: "12.5 V",
          voltageVolts: 12.5,
        },
      },
      {
        pct: 60,
        stepLabel: {
          en: "Simulated Mode 01 PID 010C / 0105 polling...",
          ar: "محاكاة قراءة دورات المحرك والحرارة...",
        },
        telemetry: {
          rpm: 810,
          coolantTempC: 88,
          batteryVoltage: "12.6 V",
          voltageVolts: 12.6,
        },
      },
      {
        pct: 100,
        stepLabel: {
          en: "Simulated Mode 03 DTC read complete.",
          ar: "اكتملت محاكاة قراءة أكواد الأعطال.",
        },
        telemetry: {
          rpm: 800,
          coolantTempC: 89,
          batteryVoltage: "12.6 V",
          voltageVolts: 12.6,
        },
      },
    ];

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      if (signal?.aborted) {
        throw new BleAdapterError("cancelled", {
          en: "Simulated BLE read cancelled.",
          ar: "تم إلغاء القراءة التجريبية.",
        });
      }
      if (this.simulateIncompleteRead && i === 1) {
        this.simulateIncompleteRead = false;
        throw new BleAdapterError("disconnected", {
          en: "Simulated adapter disconnected mid-scan. No partial scan was saved.",
          ar: "انقطع اتصال المحول التجريبي أثناء الفحص. لم يتم حفظ نتيجة ناقصة.",
        });
      }
      onProgress({
        pct: step.pct,
        stepLabel: step.stepLabel,
        telemetry: step.telemetry,
      });
      await delayMs(120, signal);
    }

    const demoCodes: DiagnosticCode[] = [buildDiagnosticCode("P0300")];
    return {
      adapterName: "VEYRO Simulated BLE Adapter (Demo)",
      adapterProfileId: "auto_elm327",
      isSimulated: true,
      rpm: 800,
      coolantTempC: 89,
      batteryVoltage: "12.6 V",
      voltageVolts: 12.6,
      codes: demoCodes,
    };
  }

  public async disconnect(): Promise<void> {
    await delayMs(40);
  }
}
