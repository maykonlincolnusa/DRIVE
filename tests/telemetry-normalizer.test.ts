import assert from "node:assert/strict";
import test from "node:test";
import { TelemetryNormalizer } from "../src/normalization/telemetry-normalizer.js";

const normalizer = new TelemetryNormalizer();
const at = "2026-08-26T12:00:00.000Z";

test("normaliza quadro CAN de motor com escalas de DBC", () => {
  const events = normalizer.normalize({
    protocol: "CAN",
    id: 0x100,
    channel: "can0",
    timestamp: at,
    data: Uint8Array.from([0x2e, 0xe0, 130, 126, 128])
  });
  assert.deepEqual(events.slice(0, 3).map(({ metric, value, unit }) => ({ metric, value, unit })), [
    { metric: "engine.rpm", value: 3000, unit: "rpm" },
    { metric: "engine.coolantC", value: 90, unit: "°C" },
    { metric: "engine.oilC", value: 86, unit: "°C" }
  ]);
  assert.ok(Math.abs(Number(events[3]?.value) - 50.19607843137255) < 1e-12);
});

test("normaliza OBD-II e preserva fonte e timestamp", () => {
  const [event] = normalizer.normalize({ protocol: "OBD2", service: 0x01, pid: 0x42, value: 13.8, unit: "V", timestamp: at });
  assert.equal(event?.metric, "battery.voltage");
  assert.equal(event?.source, "OBD2");
  assert.equal(event?.timestamp, at);
});

test("quadros desconhecidos são ignorados sem contaminar o estado", () => {
  assert.deepEqual(normalizer.normalize({ protocol: "CAN_FD", id: 0x123, channel: "can0", timestamp: at, data: Uint8Array.of(0) }), []);
});
