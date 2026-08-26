export type SourceProtocol = "CAN" | "CAN_FD" | "OBD2" | "UDS";
export type AlertSeverity = "info" | "warning" | "critical";
export type AlertStatus = "active" | "acknowledged" | "resolved";
export type VehicleMode = "PARKED" | "IGNITION_ON" | "DRIVING" | "CHARGING" | "FAULT";

export interface CanFrame {
  protocol: "CAN" | "CAN_FD";
  timestamp: string;
  channel: string;
  id: number;
  data: Uint8Array;
  extended?: boolean;
}

export interface ObdSample {
  protocol: "OBD2";
  timestamp: string;
  service: number;
  pid: number;
  value: number;
  unit: string;
}

export interface UdsResponse {
  protocol: "UDS";
  timestamp: string;
  service: number;
  did?: number;
  ecu: string;
  positive: boolean;
  data?: Uint8Array;
  nrc?: number;
}

export type RawTransportMessage = CanFrame | ObdSample | UdsResponse;

export interface TelemetryEvent {
  metric: string;
  value: number | string | boolean;
  unit: string;
  timestamp: string;
  source: SourceProtocol;
  quality: "good" | "suspect" | "invalid";
}

export interface EngineState {
  rpm: number;
  speedKph: number;
  throttlePct: number;
  coolantC: number;
  oilC: number;
  loadPct: number;
  running: boolean;
}

export interface BatteryState {
  voltage: number;
  currentA: number;
  stateOfChargePct: number;
  temperatureC: number;
  healthPct: number;
  charging: boolean;
}

export interface BrakeState {
  pressureBar: number;
  frontPadPct: number;
  rearPadPct: number;
  absActive: boolean;
}

export interface TemperatureState {
  ambientC: number;
  intakeC: number;
  cabinC: number;
}

export interface SensorState {
  wheelSpeedKph: [number, number, number, number];
  tirePressureBar: [number, number, number, number];
  odometerKm: number;
}

export interface VehicleState {
  vehicleId: string;
  vin: string;
  mode: VehicleMode;
  updatedAt: string;
  engine: EngineState;
  battery: BatteryState;
  brakes: BrakeState;
  temperatures: TemperatureState;
  sensors: SensorState;
}

export interface DiagnosticTroubleCode {
  code: string;
  description: string;
  ecu: string;
  severity: AlertSeverity;
  status: "stored" | "pending" | "confirmed";
  firstSeenAt: string;
  lastSeenAt: string;
  occurrences: number;
}

export interface EcuHealth {
  name: string;
  address: string;
  online: boolean;
  lastResponseAt: string;
  latencyMs: number;
}

export interface DiagnosticsState {
  dtcs: DiagnosticTroubleCode[];
  ecus: EcuHealth[];
  lastUdsSessionAt: string;
}

export interface OperationalAlert {
  id: string;
  rule: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  status: AlertStatus;
  raisedAt: string;
  updatedAt: string;
  acknowledgedAt?: string;
}

export interface OperationalSnapshot {
  vehicle: VehicleState;
  diagnostics: DiagnosticsState;
  alerts: OperationalAlert[];
  telemetryCount: number;
  ingestion: Record<SourceProtocol, { messages: number; lastMessageAt: string | null }>;
}

export interface VehicleTransportAdapter {
  readonly name: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(onMessage: (message: RawTransportMessage) => void): () => void;
}
