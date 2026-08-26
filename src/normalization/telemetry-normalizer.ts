import type { RawTransportMessage, TelemetryEvent } from "../domain/types.js";

const good = (metric: string, value: number | string | boolean, unit: string, timestamp: string, source: TelemetryEvent["source"]): TelemetryEvent => ({
  metric,
  value,
  unit,
  timestamp,
  source,
  quality: "good"
});

const u16 = (bytes: Uint8Array, offset: number) => ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
const i16 = (bytes: Uint8Array, offset: number) => {
  const value = u16(bytes, offset);
  return value > 0x7fff ? value - 0x10000 : value;
};
const u32 = (bytes: Uint8Array, offset: number) =>
  (((bytes[offset] ?? 0) * 0x1000000) + ((bytes[offset + 1] ?? 0) << 16) + ((bytes[offset + 2] ?? 0) << 8) + (bytes[offset + 3] ?? 0));

/**
 * Transforma formatos de barramento em métricas canônicas. IDs, escala e endianess
 * devem vir de um DBC/ODX por plataforma em uma integração real.
 */
export class TelemetryNormalizer {
  normalize(message: RawTransportMessage): TelemetryEvent[] {
    if (message.protocol === "OBD2") return this.fromObd(message);
    if (message.protocol === "UDS") return this.fromUds(message);
    return this.fromCan(message);
  }

  private fromCan(frame: Extract<RawTransportMessage, { protocol: "CAN" | "CAN_FD" }>): TelemetryEvent[] {
    const source = frame.protocol;
    const d = frame.data;
    const at = frame.timestamp;
    switch (frame.id) {
      case 0x100:
        return [
          good("engine.rpm", u16(d, 0) / 4, "rpm", at, source),
          good("engine.coolantC", (d[2] ?? 40) - 40, "°C", at, source),
          good("engine.oilC", (d[3] ?? 40) - 40, "°C", at, source),
          good("engine.loadPct", (d[4] ?? 0) / 2.55, "%", at, source)
        ];
      case 0x101:
        return [
          good("engine.speedKph", d[0] ?? 0, "km/h", at, source),
          good("engine.throttlePct", ((d[1] ?? 0) / 255) * 100, "%", at, source)
        ];
      case 0x200:
        return [
          good("battery.voltage", u16(d, 0) / 10, "V", at, source),
          good("battery.currentA", i16(d, 2) / 10, "A", at, source),
          good("battery.stateOfChargePct", d[4] ?? 0, "%", at, source),
          good("battery.temperatureC", (d[5] ?? 40) - 40, "°C", at, source)
        ];
      case 0x300:
        return [
          good("brakes.pressureBar", u16(d, 0) / 10, "bar", at, source),
          good("brakes.frontPadPct", d[2] ?? 0, "%", at, source),
          good("brakes.rearPadPct", d[3] ?? 0, "%", at, source),
          good("brakes.absActive", Boolean(d[4]), "boolean", at, source)
        ];
      case 0x400:
        return [
          good("temperatures.ambientC", (d[0] ?? 40) - 40, "°C", at, source),
          good("temperatures.intakeC", (d[1] ?? 40) - 40, "°C", at, source),
          good("temperatures.cabinC", (d[2] ?? 40) - 40, "°C", at, source)
        ];
      case 0x500:
        return [0, 1, 2, 3].map((position) => good(`sensors.wheelSpeedKph.${position}`, (d[position] ?? 0) / 2, "km/h", at, source));
      case 0x501:
        return [0, 1, 2, 3].map((position) => good(`sensors.tirePressureBar.${position}`, (d[position] ?? 0) / 10, "bar", at, source));
      case 0x600:
        return [good("sensors.odometerKm", u32(d, 0) / 10, "km", at, source)];
      default:
        return [];
    }
  }

  private fromObd(sample: Extract<RawTransportMessage, { protocol: "OBD2" }>): TelemetryEvent[] {
    const map: Record<number, [string, string] | undefined> = {
      0x04: ["engine.loadPct", "%"],
      0x05: ["engine.coolantC", "°C"],
      0x0c: ["engine.rpm", "rpm"],
      0x0d: ["engine.speedKph", "km/h"],
      0x11: ["engine.throttlePct", "%"],
      0x42: ["battery.voltage", "V"]
    };
    const target = map[sample.pid];
    return target ? [good(target[0], sample.value, target[1], sample.timestamp, "OBD2")] : [];
  }

  private fromUds(response: Extract<RawTransportMessage, { protocol: "UDS" }>): TelemetryEvent[] {
    if (!response.positive) {
      return [good(`uds.${response.ecu}.negativeResponse`, true, "boolean", response.timestamp, "UDS")];
    }
    if (response.did === 0xf40d && response.data) {
      return [good("sensors.odometerKm", u32(response.data, 0) / 10, "km", response.timestamp, "UDS")];
    }
    return [good(`uds.${response.ecu}.online`, true, "boolean", response.timestamp, "UDS")];
  }
}
