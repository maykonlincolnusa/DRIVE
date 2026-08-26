import type { CanFrame, ObdSample, RawTransportMessage, UdsResponse, VehicleTransportAdapter } from "../domain/types.js";

export type SimulationFault = "overheat" | "low-battery" | "low-tire" | "brake-wear";

/** Simulador de gateway. Emite quadros normalizados como faria um adaptador físico. */
export class SimulatedVehicleAdapter implements VehicleTransportAdapter {
  readonly name = "Simulated Vehicle Gateway";
  private readonly listeners = new Set<(message: RawTransportMessage) => void>();
  private readonly faults = new Set<SimulationFault>();
  private timer: NodeJS.Timeout | undefined;
  private tick = 0;
  private odometerTenthKm = 248_736;

  async connect(): Promise<void> {
    if (this.timer) return;
    this.timer = setInterval(() => this.emitCycle(), 900);
    this.emitCycle();
  }

  async disconnect(): Promise<void> {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  subscribe(onMessage: (message: RawTransportMessage) => void): () => void {
    this.listeners.add(onMessage);
    return () => this.listeners.delete(onMessage);
  }

  setFault(fault: SimulationFault, enabled: boolean): void {
    if (enabled) this.faults.add(fault);
    else this.faults.delete(fault);
  }

  activeFaults(): SimulationFault[] {
    return [...this.faults];
  }

  private emitCycle(): void {
    this.tick += 1;
    const wave = (amplitude: number, offset = 0, frequency = 1) => Math.sin((this.tick / 10) * frequency) * amplitude + offset;
    const speed = Math.max(0, Math.round(48 + wave(22, 0, 0.75)));
    const throttle = Math.max(3, Math.min(82, 28 + wave(19, 0, 1.17)));
    const rpm = Math.round(830 + speed * 24 + throttle * 8 + wave(90, 0, 1.4));
    const coolant = this.faults.has("overheat") ? 113 : Math.round(88 + wave(5, 0, 0.37));
    const batteryVoltage = this.faults.has("low-battery") ? 11.4 : 13.8 + wave(0.25, 0, 0.44);
    const batteryCurrent = this.faults.has("low-battery") ? 18 : -11 + wave(5, 0, 0.61);
    const tire = this.faults.has("low-tire") ? [1.7, 2.3, 2.4, 2.4] : [2.3, 2.3, 2.4, 2.4];
    const frontPad = this.faults.has("brake-wear") ? 12 : 68;
    const brakePressure = throttle < 16 ? 14 + Math.abs(wave(9, 0, 1.3)) : 1.2;
    this.odometerTenthKm += Math.round(speed / 36);
    const at = new Date().toISOString();
    const source: RawTransportMessage[] = [
      can(0x100, [rpm >> 8, rpm & 0xff, coolant + 40, 128, Math.round((throttle / 100) * 255)], at),
      can(0x101, [speed, Math.round((throttle / 100) * 255)], at),
      can(0x200, [Math.round(batteryVoltage * 10) >> 8, Math.round(batteryVoltage * 10) & 0xff, signedBytes(Math.round(batteryCurrent * 10))[0], signedBytes(Math.round(batteryCurrent * 10))[1], 82, 67], at, "CAN_FD"),
      can(0x300, [Math.round(brakePressure * 10) >> 8, Math.round(brakePressure * 10) & 0xff, frontPad, this.faults.has("brake-wear") ? 14 : 74, brakePressure > 18 ? 1 : 0], at),
      can(0x400, [66, 69, 63], at),
      can(0x500, [speed * 2, Math.max(0, speed - 1) * 2, speed * 2, Math.max(0, speed + 1) * 2], at),
      can(0x501, tire.map((value) => Math.round(value * 10)), at),
      can(0x600, u32Bytes(this.odometerTenthKm), at),
      obd(0x0c, rpm, "rpm", at),
      obd(0x42, batteryVoltage, "V", at),
      uds("ECM", at),
      uds("BMS", at)
    ];
    for (const message of source) for (const listener of this.listeners) listener(message);
  }
}

function can(id: number, data: number[], timestamp: string, protocol: CanFrame["protocol"] = "CAN"): CanFrame {
  return { protocol, id, channel: "can0", timestamp, data: Uint8Array.from(data) };
}

function obd(pid: number, value: number, unit: string, timestamp: string): ObdSample {
  return { protocol: "OBD2", service: 0x01, pid, value, unit, timestamp };
}

function uds(ecu: string, timestamp: string): UdsResponse {
  return { protocol: "UDS", service: 0x22, did: 0xf40d, ecu, positive: true, data: Uint8Array.from([0, 3, 203, 88]), timestamp };
}

function signedBytes(value: number): [number, number] {
  const normalized = value < 0 ? value + 0x10000 : value;
  return [(normalized >> 8) & 0xff, normalized & 0xff];
}

function u32Bytes(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}
