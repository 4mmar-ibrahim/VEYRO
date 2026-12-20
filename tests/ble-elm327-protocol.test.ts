import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readUsbScan, UsbScanError } from "../src/lib/diagnostics/usb-adapter";
import {
  BleAdapterError,
  WebBluetoothObdAdapter,
} from "../src/lib/diagnostics/ble-adapter";
import {
  assertReadOnlyObdCommand,
  BLE_CHAR_FFE1_SHARED,
  BLE_SERVICE_FFE0,
  detectElmFatalBusError,
  getWebBluetoothCapability,
  isReadOnlyObdCommandAllowed,
  mapBleSnapshotToScanInput,
  parseElmCoolantResponse,
  parseElmMode03DtcResponse,
  parseElmPid0100Supported,
  parseElmRpmResponse,
  parseElmVoltageResponse,
} from "../src/lib/diagnostics/elm327-protocol";

describe("USB OBD-II transport", () => {
  function portWith(replies: Record<string, string>) {
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const commands: string[] = [];
    const encoder = new TextEncoder();
    let closed = false;
    const port = {
      async open() {},
      async close() { closed = true; },
      readable: new ReadableStream<Uint8Array>({ start(controller) { stream = controller; } }),
      writable: new WritableStream<Uint8Array>({
        write(bytes) {
          const command = new TextDecoder().decode(bytes).trim();
          commands.push(command);
          const response = replies[command] ?? "OK";
          stream.enqueue(encoder.encode(response.slice(0, 2)));
          stream.enqueue(encoder.encode(response.slice(2) + "\r>"));
        },
      }),
    };
    return { port, commands, closed: () => closed };
  }

  it("reads fragmented serial replies and reports real zero RPM and an empty DTC response", async () => {
    const fixture = portWith({ ATZ: "ELM327 v1.5", "0100": "410008100000", "03": "4300", "010C": "410C0000", "0105": "41057D", ATRV: "12.7V" });
    const result = await readUsbScan(fixture.port, 38400, new AbortController().signal, () => {});
    assert.deepEqual(result, { rpm: 0, coolantTempC: 85, batteryVoltage: "12.7 V", codes: [] });
    assert.deepEqual(fixture.commands.slice(-5), ["0100", "03", "010C", "0105", "ATRV"]);
    assert.equal(fixture.closed(), true);
  });

  it("rejects missing ECU replies, including an unanswered stored-code query", async () => {
    for (const replies of [{ "0100": "NO DATA", "03": "NO DATA" }, { "0100": "410008100000", "03": "NO DATA" }]) {
      const fixture = portWith({ ATZ: "ELM327 v1.5", ...replies });
      await assert.rejects(
        readUsbScan(fixture.port, 38400, new AbortController().signal, () => {}),
        (error) => error instanceof UsbScanError && error.phase === "ecu",
      );
      assert.equal(fixture.closed(), true);
    }
  });
});
import {
  createMockBluetoothHarness,
  veepeakRecordedResponder,
} from "./fixtures/ble-elm327-fixtures";

describe("Stage 5 Live BLE ELM327 Protocol & Lifecycle Fixtures", () => {
  it("enforces strict read-only OBD-II commands and blocks Mode 04 clear commands", () => {
    assert.equal(isReadOnlyObdCommandAllowed("ATZ"), true);
    assert.equal(isReadOnlyObdCommandAllowed("010C\r"), true);
    assert.equal(isReadOnlyObdCommandAllowed("03"), true);

    assert.equal(isReadOnlyObdCommandAllowed("04"), false);
    assert.equal(isReadOnlyObdCommandAllowed("04\r"), false);
    assert.equal(isReadOnlyObdCommandAllowed("ATPP 00 SV 01"), false);
    assert.throws(
      () => assertReadOnlyObdCommand("04"),
      /Blocked non-read-only OBD\/AT command/,
    );
  });

  it("parses Mode 01 capability bitmasks, RPM, coolant, battery voltage, and Mode 03 DTC formats accurately", () => {
    const cap = parseElmPid0100Supported("SEARCHING...\r41 00 BE 1F B8 10\r>");
    assert.ok(cap);
    assert.equal(cap.pid0CRpm, true);
    assert.equal(cap.pid05Coolant, true);

    const noCoolantCap = parseElmPid0100Supported("410080180000\r>"); // PID 01, 0C, 0D only
    assert.ok(noCoolantCap);
    assert.equal(noCoolantCap.pid0CRpm, true);
    assert.equal(noCoolantCap.pid05Coolant, false);

    assert.equal(parseElmRpmResponse("41 0C 0C D0\r>"), 820);
    assert.equal(parseElmRpmResponse("410C0000\r>"), 0);
    assert.equal(parseElmRpmResponse("NO DATA\r>"), null);

    assert.equal(parseElmCoolantResponse("410581\r>"), 89);
    assert.equal(parseElmCoolantResponse("410528\r>"), 0); // Actual freezing 0 °C
    assert.equal(parseElmCoolantResponse("410500\r>"), -40);
    assert.equal(parseElmCoolantResponse("NO DATA\r>"), null);

    assert.deepEqual(parseElmVoltageResponse("13.9V\r>"), {
      value: 13.9,
      formatted: "13.9 V",
    });
    assert.equal(parseElmVoltageResponse("NO DATA\r>"), null);

    // CAN Mode 03 count-prefixed + ISO-TP multi-frame + Legacy padded + zero DTCs + fatal bus error
    assert.deepEqual(parseElmMode03DtcResponse("4300\r>"), {
      ok: true,
      codes: [],
    });
    assert.deepEqual(parseElmMode03DtcResponse("NO DATA\r>"), {
      ok: true,
      codes: [],
    });
    assert.deepEqual(parseElmMode03DtcResponse("43 02 03 00 04 20\r>"), {
      ok: true,
      codes: ["P0300", "P0420"],
    });
    assert.deepEqual(
      parseElmMode03DtcResponse("0: 43 03 01 71 41 \r1: 21 C1 00\r>"),
      {
        ok: true,
        codes: ["P0171", "C0121", "U0100"],
      },
    );
    assert.deepEqual(
      parseElmMode03DtcResponse("43 01 71 00 00 00 00\r>"),
      {
        ok: true,
        codes: ["P0171"],
      },
    );
    const busErr = parseElmMode03DtcResponse("UNABLE TO CONNECT\r>");
    assert.equal(busErr.ok, false);
    assert.equal(busErr.errorReason, "UNABLE TO CONNECT");
    assert.equal(detectElmFatalBusError("BUS INIT: ...ERROR\rCAN ERROR\r>"), "CAN ERROR");
  });

  it("completes full FFF0 Veepeak read-only BLE journey from fixture notifications and maps unavailable PIDs without fabricating zeros", async () => {
    const harness = createMockBluetoothHarness({
      deviceName: "Veepeak OBDCheck BLE+",
      responder: veepeakRecordedResponder({
        // ECU indicates coolant PID 0105 is NOT supported -> mask omits bit for PID 05 (0x08000000 clear), includes PID 0C (0x00100000 set)
        "0100": { chunks: ["410080100000\r>"] },
      }),
    });

    const adapter = new WebBluetoothObdAdapter({
      profileId: "veepeak_fff0",
      bluetoothOverride: harness.bluetooth,
      interCommandDelayMs: 0,
      commandTimeoutMs: 500,
      resetTimeoutMs: 500,
    });

    const device = await adapter.selectAdapter();
    assert.equal(device.name, "Veepeak OBDCheck BLE+");

    await adapter.connect(device);
    const progressPctSeen: number[] = [];
    const snapshot = await adapter.readSnapshot((p) => {
      progressPctSeen.push(p.pct);
    });

    assert.equal(snapshot.isSimulated, false);
    assert.equal(snapshot.rpm, 820);
    assert.equal(snapshot.coolantTempC, null); // Excluded by 0100 mask -> labeled unavailable
    assert.equal(snapshot.batteryVoltage, "13.9 V");
    assert.deepEqual(
      snapshot.codes.map((c) => c.code),
      ["P0300", "P0420"],
    );
    assert.ok(!harness.writtenCommands.includes("0105"));
    assert.ok(!harness.writtenCommands.includes("04"));
    assert.equal(progressPctSeen[progressPctSeen.length - 1], 100);

    const apiInput = mapBleSnapshotToScanInput({
      vehicleId: "veh_1",
      clientRequestId: "ble_fixture_1",
      snapshot,
    });
    assert.equal(apiInput.sourceType, "ble_live");
    assert.equal(apiInput.isSimulated, false);
    assert.equal(apiInput.rpm, 820);
    assert.equal(apiInput.batteryVoltage, "13.9 V");
    assert.equal("coolantTempC" in apiInput, false); // Unavailable coolant NOT coerced to 0!

    await adapter.disconnect();
    assert.equal(harness.disconnectCalls, 1);
    assert.equal(harness.stopNotificationCalls, 1);
    assert.deepEqual(harness.getListenerCounts(), {
      valueChanged: 0,
      gattDisconnected: 0,
    });
  });

  it("supports FFE0 shared UART profile as well as auto_elm327 detection", async () => {
    const harness = createMockBluetoothHarness({
      deviceName: "Vgate iCar BLE",
      serviceUuid: BLE_SERVICE_FFE0,
      rxUuid: BLE_CHAR_FFE1_SHARED,
      txUuid: BLE_CHAR_FFE1_SHARED,
      responder: veepeakRecordedResponder({
        "03": { chunks: ["4300\r>"] },
      }),
    });

    const adapter = new WebBluetoothObdAdapter({
      profileId: "auto_elm327",
      bluetoothOverride: harness.bluetooth,
      interCommandDelayMs: 0,
      commandTimeoutMs: 500,
    });

    const device = await adapter.selectAdapter();
    await adapter.connect(device);
    const snapshot = await adapter.readSnapshot(() => {});
    assert.equal(device.matchedServiceUuid, BLE_SERVICE_FFE0);
    assert.equal(snapshot.coolantTempC, 89);
    assert.equal(snapshot.codes.length, 0);
    await adapter.disconnect();
  });

  it("classifies unsupported browser, permission denial, timeout, cancellation, mid-scan disconnect, and incomplete ECU cleanly", async () => {
    // 1. Unsupported browser (Node test environment has no navigator.bluetooth)
    assert.equal(getWebBluetoothCapability().supported, false);
    const unsupportedAdapter = new WebBluetoothObdAdapter();
    await assert.rejects(
      () => unsupportedAdapter.selectAdapter(),
      (err: unknown) =>
        err instanceof BleAdapterError && err.code === "unsupported_browser",
    );

    // 2. Permission denial
    const deniedHarness = createMockBluetoothHarness({
      selectErrorName: "NotAllowedError",
      responder: veepeakRecordedResponder(),
    });
    const deniedAdapter = new WebBluetoothObdAdapter({
      bluetoothOverride: deniedHarness.bluetooth,
    });
    await assert.rejects(
      () => deniedAdapter.selectAdapter(),
      (err: unknown) =>
        err instanceof BleAdapterError && err.code === "permission_denied",
    );

    // 3. Timeout waiting on adapter + full cleanup
    const timeoutHarness = createMockBluetoothHarness({
      responder: veepeakRecordedResponder({ "010C": { hangForever: true } }),
    });
    const timeoutAdapter = new WebBluetoothObdAdapter({
      bluetoothOverride: timeoutHarness.bluetooth,
      commandTimeoutMs: 80,
      resetTimeoutMs: 80,
      interCommandDelayMs: 0,
    });
    const td = await timeoutAdapter.selectAdapter();
    await timeoutAdapter.connect(td);
    await assert.rejects(
      () => timeoutAdapter.readSnapshot(() => {}),
      (err: unknown) => err instanceof BleAdapterError && err.code === "timeout",
    );
    await timeoutAdapter.disconnect();
    assert.deepEqual(timeoutHarness.getListenerCounts(), {
      valueChanged: 0,
      gattDisconnected: 0,
    });

    // 4. Unexpected disconnect mid-scan -> rejects incomplete scan cleanly + cleans listeners
    const dropHarness = createMockBluetoothHarness({
      responder: veepeakRecordedResponder({
        "03": { dropGattMidCommand: true },
      }),
    });
    const dropAdapter = new WebBluetoothObdAdapter({
      bluetoothOverride: dropHarness.bluetooth,
      commandTimeoutMs: 500,
      resetTimeoutMs: 500,
      interCommandDelayMs: 0,
    });
    const dd = await dropAdapter.selectAdapter();
    let disconnectCallbackFired = false;
    await dropAdapter.connect(dd, () => {
      disconnectCallbackFired = true;
    });
    await assert.rejects(
      () => dropAdapter.readSnapshot(() => {}),
      (err: unknown) =>
        err instanceof BleAdapterError && err.code === "disconnected",
    );
    assert.equal(disconnectCallbackFired, true);
    assert.deepEqual(dropHarness.getListenerCounts(), {
      valueChanged: 0,
      gattDisconnected: 0,
    });

    // 5. Cancellation mid-scan via AbortSignal
    const cancelHarness = createMockBluetoothHarness({
      responder: veepeakRecordedResponder({ "010C": { hangForever: true } }),
    });
    const cancelAdapter = new WebBluetoothObdAdapter({
      bluetoothOverride: cancelHarness.bluetooth,
      commandTimeoutMs: 2000,
      resetTimeoutMs: 500,
      interCommandDelayMs: 0,
    });
    const cd = await cancelAdapter.selectAdapter();
    await cancelAdapter.connect(cd);
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 40);
    await assert.rejects(
      () => cancelAdapter.readSnapshot(() => {}, ac.signal),
      (err: unknown) =>
        err instanceof BleAdapterError && err.code === "cancelled",
    );
    await cancelAdapter.disconnect();

    // 6. Incomplete ECU (UNABLE TO CONNECT)
    const ecuFailHarness = createMockBluetoothHarness({
      responder: veepeakRecordedResponder({
        "0100": { chunks: ["SEARCHING...\r", "UNABLE TO CONNECT\r>"] },
      }),
    });
    const ecuFailAdapter = new WebBluetoothObdAdapter({
      bluetoothOverride: ecuFailHarness.bluetooth,
      commandTimeoutMs: 500,
      resetTimeoutMs: 500,
      interCommandDelayMs: 0,
    });
    const ed = await ecuFailAdapter.selectAdapter();
    await ecuFailAdapter.connect(ed);
    await assert.rejects(
      () => ecuFailAdapter.readSnapshot(() => {}),
      (err: unknown) =>
        err instanceof BleAdapterError && err.code === "incomplete_scan",
    );
    await ecuFailAdapter.disconnect();
  });
});
