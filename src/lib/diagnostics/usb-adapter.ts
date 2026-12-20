import type { SaveDiagnosticScanInput } from "@/lib/data/services";
import {
  assertReadOnlyObdCommand,
  buildCodesFromElmStrings,
  cleanElmResponseLines,
  detectElmFatalBusError,
  parseElmCoolantResponse,
  parseElmMode03DtcResponse,
  parseElmPid0100Supported,
  parseElmRpmResponse,
  parseElmVoltageResponse,
} from "./elm327-protocol";

interface SerialPort {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export type UsbScanPhase = "adapter" | "ecu" | "readings";
export class UsbScanError extends Error {
  constructor(public readonly phase: UsbScanPhase) {
    super(phase);
  }
}

export function requestUsbPort(): Promise<SerialPort> {
  const serial = (navigator as Navigator & {
    serial?: { requestPort(): Promise<SerialPort> };
  }).serial;
  if (!serial) return Promise.reject(new DOMException("Web Serial unavailable", "NotSupportedError"));
  return serial.requestPort();
}

export async function readUsbScan(
  port: SerialPort,
  baudRate: number,
  signal: AbortSignal,
  onPhase: (phase: UsbScanPhase) => void,
): Promise<Pick<SaveDiagnosticScanInput, "rpm" | "coolantTempC" | "batteryVoltage" | "codes">> {
  let phase: UsbScanPhase = "adapter";
  let opened = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
  const stop = () => {
    void reader?.cancel().catch(() => {});
    void writer?.abort().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    await port.open({ baudRate });
    opened = true;
    signal.throwIfAborted();
    reader = port.readable?.getReader();
    writer = port.writable?.getWriter();
    if (!reader || !writer) throw new UsbScanError(phase);
    const input = reader;
    const output = writer;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    async function command(value: string, timeout = 3500) {
      signal.throwIfAborted();
      const timer = setTimeout(stop, timeout);
      try {
        await output.write(encoder.encode(assertReadOnlyObdCommand(value) + "\r"));
        let response = "";
        while (response.length < 16384) {
          const { done, value: bytes } = await input.read();
          signal.throwIfAborted();
          if (done) break;
          response += decoder.decode(bytes);
          const prompt = response.indexOf(">");
          if (prompt !== -1) {
            const body = response.slice(0, prompt);
            if (detectElmFatalBusError(body)) throw new UsbScanError(phase);
            if (cleanElmResponseLines(body).length) return body;
            response = response.slice(prompt + 1);
          }
        }
        throw new UsbScanError(phase);
      } finally {
        clearTimeout(timer);
      }
    }

    if (!/ELM327|STN\d+|OBDLINK/i.test(await command("ATZ", 5000))) {
      throw new UsbScanError(phase);
    }
    for (const setting of ["ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) {
      if (!cleanElmResponseLines(await command(setting)).includes("OK")) throw new UsbScanError(phase);
    }
    phase = "ecu";
    onPhase(phase);
    const supported = parseElmPid0100Supported(await command("0100", 15000));
    if (!supported) throw new UsbScanError(phase);
    const rawCodes = await command("03", 8000);
    const codes = parseElmMode03DtcResponse(rawCodes);
    // Require an actual Mode 03 reply before reporting an empty fault list.
    if (!codes.ok || !cleanElmResponseLines(rawCodes).some((line) => /^(?:0:)?43[0-9A-F]{2,}$/i.test(line.replace(/\s/g, "")))) {
      throw new UsbScanError(phase);
    }
    phase = "readings";
    onPhase(phase);
    const rpm = supported.pid0CRpm ? parseElmRpmResponse(await command("010C")) : null;
    const coolant = supported.pid05Coolant ? parseElmCoolantResponse(await command("0105")) : null;
    const voltage = parseElmVoltageResponse(await command("ATRV"));
    return {
      ...(rpm !== null ? { rpm: Math.round(rpm) } : {}),
      ...(coolant !== null ? { coolantTempC: coolant } : {}),
      ...(voltage ? { batteryVoltage: voltage.formatted } : {}),
      codes: buildCodesFromElmStrings(codes.codes).map(({ code, severity }) => ({ code, severity })),
    };
  } catch (error) {
    signal.throwIfAborted();
    throw error instanceof UsbScanError ? error : new UsbScanError(phase);
  } finally {
    signal.removeEventListener("abort", stop);
    reader?.releaseLock();
    writer?.releaseLock();
    if (opened) await port.close().catch(() => {});
  }
}
