import type { DiagnosticsState, VehicleState } from "./types.js";

const now = () => new Date().toISOString();

export function createInitialVehicleState(): VehicleState {
  return {
    vehicleId: "DRIVE-DEMO-01",
    vin: "9BDDRIVE000000001",
    mode: "IGNITION_ON",
    updatedAt: now(),
    engine: { rpm: 840, speedKph: 0, throttlePct: 0, coolantC: 72, oilC: 78, loadPct: 12, running: true },
    battery: { voltage: 13.9, currentA: -8, stateOfChargePct: 82, temperatureC: 27, healthPct: 96, charging: true },
    brakes: { pressureBar: 0, frontPadPct: 68, rearPadPct: 74, absActive: false },
    temperatures: { ambientC: 26, intakeC: 29, cabinC: 23 },
    sensors: {
      wheelSpeedKph: [0, 0, 0, 0],
      tirePressureBar: [2.3, 2.3, 2.4, 2.4],
      odometerKm: 24873.6
    }
  };
}

export function createInitialDiagnosticsState(): DiagnosticsState {
  const timestamp = now();
  return {
    dtcs: [],
    lastUdsSessionAt: timestamp,
    ecus: [
      { name: "ECM — Motor", address: "0x7E0", online: true, lastResponseAt: timestamp, latencyMs: 14 },
      { name: "BCM — Carroceria", address: "0x726", online: true, lastResponseAt: timestamp, latencyMs: 18 },
      { name: "ABS/ESC", address: "0x7B0", online: true, lastResponseAt: timestamp, latencyMs: 11 },
      { name: "BMS — Bateria", address: "0x7E4", online: true, lastResponseAt: timestamp, latencyMs: 16 }
    ]
  };
}
