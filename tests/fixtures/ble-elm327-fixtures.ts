import {
  BLE_CHAR_FFE1_SHARED,
  BLE_CHAR_FFF1_NOTIFY,
  BLE_CHAR_FFF2_WRITE,
  BLE_SERVICE_FFE0,
  BLE_SERVICE_FFF0,
  normalizeElmCommand,
} from "@/lib/diagnostics/elm327-protocol";
import type {
  NavigatorBluetoothApi,
  WebBluetoothCharacteristic,
  WebBluetoothDevice,
  WebBluetoothGattServer,
} from "@/lib/diagnostics/ble-adapter";

export type ElmScriptResponder = (
  command: string,
) => { chunks: string[]; delayMs?: number } | { hangForever: true } | { dropGattMidCommand: true };

export interface MockBluetoothHarness {
  bluetooth: NavigatorBluetoothApi;
  writtenCommands: string[];
  disconnectCalls: number;
  stopNotificationCalls: number;
  getListenerCounts: () => { valueChanged: number; gattDisconnected: number };
  triggerUnexpectedDisconnect: () => void;
}

/**
 * Recorded/synthetic ELM327 GATT peripheral harness implementing Web Bluetooth events
 * (`requestDevice`, `gatt.connect`, `getPrimaryService`, `startNotifications`,
 * `characteristicvaluechanged`, `writeValueWithoutResponse`, `gattserverdisconnected`).
 */
export function createMockBluetoothHarness(options: {
  deviceName?: string;
  serviceUuid?: string;
  rxUuid?: string;
  txUuid?: string;
  selectErrorName?: "NotAllowedError" | "NotFoundError" | "SecurityError";
  responder: ElmScriptResponder;
}): MockBluetoothHarness {
  const serviceUuid = options.serviceUuid ?? BLE_SERVICE_FFF0;
  const rxUuid =
    options.rxUuid ??
    (serviceUuid === BLE_SERVICE_FFE0 ? BLE_CHAR_FFE1_SHARED : BLE_CHAR_FFF1_NOTIFY);
  const txUuid =
    options.txUuid ??
    (serviceUuid === BLE_SERVICE_FFE0 ? BLE_CHAR_FFE1_SHARED : BLE_CHAR_FFF2_WRITE);

  const writtenCommands: string[] = [];
  let disconnectCalls = 0;
  let stopNotificationCalls = 0;

  const valueListeners = new Set<(event: Event) => void>();
  const disconnectListeners = new Set<(event: Event) => void>();
  let connected = false;

  const emitChunk = (chunkText: string) => {
    const encoded = new TextEncoder().encode(chunkText);
    const view = new DataView(
      encoded.buffer,
      encoded.byteOffset,
      encoded.byteLength,
    );
    (rxChar as { value: DataView | null }).value = view;
    const evt = { target: rxChar } as unknown as Event;
    for (const listener of [...valueListeners]) {
      listener(evt);
    }
  };

  const triggerUnexpectedDisconnect = () => {
    connected = false;
    const evt = { target: device } as unknown as Event;
    for (const listener of [...disconnectListeners]) {
      listener(evt);
    }
  };

  const isSharedChar = rxUuid === txUuid;

  const writeWithoutResp = async (value: BufferSource) => {
    const bytes =
      value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    const rawText = new TextDecoder().decode(bytes);
    const cmd = normalizeElmCommand(rawText);
    writtenCommands.push(cmd);

    const outcome = options.responder(cmd);
    if ("hangForever" in outcome) {
      return;
    }
    if ("dropGattMidCommand" in outcome) {
      setTimeout(() => triggerUnexpectedDisconnect(), 15);
      return;
    }

    const stepDelay = outcome.delayMs ?? 5;
    outcome.chunks.forEach((chunk, index) => {
      setTimeout(() => {
        if (connected) {
          emitChunk(chunk);
        }
      }, stepDelay * (index + 1));
    });
  };

  const rxChar: WebBluetoothCharacteristic = {
    uuid: rxUuid,
    properties: isSharedChar
      ? { notify: true, writeWithoutResponse: true, write: true }
      : { notify: true },
    value: null,
    async startNotifications() {
      return rxChar;
    },
    async stopNotifications() {
      stopNotificationCalls += 1;
      return rxChar;
    },
    addEventListener(type, listener) {
      if (type === "characteristicvaluechanged") valueListeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === "characteristicvaluechanged") valueListeners.delete(listener);
    },
    ...(isSharedChar ? { writeValueWithoutResponse: writeWithoutResp } : {}),
  };

  const txChar: WebBluetoothCharacteristic = isSharedChar
    ? rxChar
    : {
        uuid: txUuid,
        properties: { writeWithoutResponse: true, write: true },
        value: null,
        async startNotifications() {
          return txChar;
        },
        addEventListener(type, listener) {
          if (type === "characteristicvaluechanged") valueListeners.add(listener);
        },
        removeEventListener(type, listener) {
          if (type === "characteristicvaluechanged")
            valueListeners.delete(listener);
        },
        writeValueWithoutResponse: writeWithoutResp,
      };

  const gattServer: WebBluetoothGattServer = {
    get connected() {
      return connected;
    },
    async connect() {
      connected = true;
      return gattServer;
    },
    disconnect() {
      disconnectCalls += 1;
      connected = false;
    },
    async getPrimaryService(requestedUuid: string) {
      if (requestedUuid !== serviceUuid) {
        throw new Error(`Service ${requestedUuid} not exposed on mock peripheral`);
      }
      return {
        uuid: serviceUuid,
        async getCharacteristic(charUuid: string) {
          if (charUuid === rxUuid) return rxChar;
          if (charUuid === txUuid) return txChar;
          throw new Error(`Characteristic ${charUuid} not found`);
        },
      };
    },
  };

  const device: WebBluetoothDevice = {
    id: "mock-veepeak-ble-plus-001",
    name: options.deviceName ?? "Veepeak OBDCheck BLE+",
    gatt: gattServer,
    addEventListener(type, listener) {
      if (type === "gattserverdisconnected") disconnectListeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === "gattserverdisconnected") disconnectListeners.delete(listener);
    },
  };

  const bluetooth: NavigatorBluetoothApi = {
    async requestDevice() {
      if (options.selectErrorName) {
        const err = new Error(`Simulated ${options.selectErrorName}`);
        err.name = options.selectErrorName;
        throw err;
      }
      return device;
    },
  };

  return {
    bluetooth,
    writtenCommands,
    get disconnectCalls() {
      return disconnectCalls;
    },
    get stopNotificationCalls() {
      return stopNotificationCalls;
    },
    getListenerCounts() {
      return {
        valueChanged: valueListeners.size,
        gattDisconnected: disconnectListeners.size,
      };
    },
    triggerUnexpectedDisconnect,
  };
}

export function veepeakRecordedResponder(
  overrides?: Partial<Record<string, { chunks: string[] } | { hangForever: true } | { dropGattMidCommand: true }>>,
): ElmScriptResponder {
  const defaults: Record<string, string[]> = {
    ATZ: ["ELM327 v1.5\r\r>"],
    ATE0: ["ATE0\rOK\r>"],
    ATL0: ["OK\r>"],
    ATS0: ["OK\r>"],
    ATH0: ["OK\r>"],
    ATSP0: ["OK\r>"],
    ATRV: ["13.9V\r>"],
    "0100": ["SEARCHING...\r", "4100BE1FB810\r>"],
    "010C": ["41 0C 0C ", "D0\r>"], // (12*256 + 208) / 4 = 820 rpm split across two BLE notifications
    "0105": ["410581\r>"], // 129 - 40 = 89 °C
    "03": ["43020300", "0420\r>"], // CAN count=2 -> P0300, P0420
  };

  return (command: string) => {
    const custom = overrides?.[command];
    if (custom) return custom;
    const chunks = defaults[command];
    if (chunks) return { chunks };
    return { chunks: ["?\r>"] };
  };
}
