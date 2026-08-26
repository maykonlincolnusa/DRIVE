import { SimulatedVehicleAdapter, type SimulationFault } from "../adapters/simulated-vehicle-adapter.js";
import type { OperationalSnapshot, RawTransportMessage, SourceProtocol, VehicleTransportAdapter } from "../domain/types.js";
import { TelemetryNormalizer } from "../normalization/telemetry-normalizer.js";
import { AlertEngine } from "./alert-engine.js";
import { DiagnosticsService } from "./diagnostics-service.js";
import { TelemetryStore } from "./telemetry-store.js";
import { VehicleStateStore } from "./vehicle-state-store.js";

type SnapshotListener = (snapshot: OperationalSnapshot) => void;
type Ingestion = Record<SourceProtocol, { messages: number; lastMessageAt: string | null }>;

export class OperationalKernel {
  private readonly normalizer = new TelemetryNormalizer();
  private readonly vehicle = new VehicleStateStore();
  private readonly diagnostics = new DiagnosticsService();
  private readonly telemetry = new TelemetryStore();
  private readonly alerts = new AlertEngine();
  private readonly listeners = new Set<SnapshotListener>();
  private readonly ingestion: Ingestion = {
    CAN: { messages: 0, lastMessageAt: null },
    CAN_FD: { messages: 0, lastMessageAt: null },
    OBD2: { messages: 0, lastMessageAt: null },
    UDS: { messages: 0, lastMessageAt: null }
  };
  private unsubscribe: (() => void) | undefined;

  constructor(private readonly adapter: VehicleTransportAdapter) {}

  async start(): Promise<void> {
    this.unsubscribe = this.adapter.subscribe((message) => this.process(message));
    await this.adapter.connect();
  }

  async stop(): Promise<void> {
    this.unsubscribe?.();
    await this.adapter.disconnect();
  }

  snapshot(): OperationalSnapshot {
    return {
      vehicle: this.vehicle.snapshot(),
      diagnostics: this.diagnostics.snapshot(),
      alerts: this.alerts.snapshot(),
      telemetryCount: this.telemetry.size,
      ingestion: structuredClone(this.ingestion)
    };
  }

  telemetryFor(metric?: string, max?: number) {
    return this.telemetry.query(metric, max);
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  acknowledgeAlert(id: string): boolean {
    const acknowledged = this.alerts.acknowledge(id);
    if (acknowledged) this.publish();
    return acknowledged;
  }

  configureSimulationFault(fault: SimulationFault, enabled: boolean): boolean {
    if (!(this.adapter instanceof SimulatedVehicleAdapter)) return false;
    this.adapter.setFault(fault, enabled);
    const dtcByFault: Record<SimulationFault, { code: string; description: string; ecu: string; severity: "warning" | "critical" }> = {
      overheat: { code: "P0217", description: "Condição de sobretemperatura do motor", ecu: "ECM", severity: "critical" },
      "low-battery": { code: "P0562", description: "Tensão do sistema abaixo do limite", ecu: "BMS", severity: "critical" },
      "low-tire": { code: "C0755", description: "Pressão de pneu abaixo do limiar", ecu: "BCM", severity: "warning" },
      "brake-wear": { code: "C0256", description: "Desgaste de pastilha acima do limite", ecu: "ABS/ESC", severity: "warning" }
    };
    const dtc = dtcByFault[fault];
    if (enabled) this.diagnostics.reportDtc({ ...dtc, status: "confirmed" });
    else this.diagnostics.resolveDtc(dtc.code);
    this.alerts.evaluate(this.vehicle.snapshot(), this.diagnostics.snapshot());
    this.publish();
    return true;
  }

  activeSimulationFaults(): SimulationFault[] {
    return this.adapter instanceof SimulatedVehicleAdapter ? this.adapter.activeFaults() : [];
  }

  private process(message: RawTransportMessage): void {
    this.ingestion[message.protocol].messages += 1;
    this.ingestion[message.protocol].lastMessageAt = message.timestamp;
    this.diagnostics.observe(message);
    const events = this.normalizer.normalize(message);
    this.telemetry.append(events);
    this.vehicle.apply(events);
    this.alerts.evaluate(this.vehicle.snapshot(), this.diagnostics.snapshot());
    this.publish();
  }

  private publish(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}
