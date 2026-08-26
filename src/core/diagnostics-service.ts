import { createInitialDiagnosticsState } from "../domain/defaults.js";
import type { DiagnosticTroubleCode, DiagnosticsState, RawTransportMessage } from "../domain/types.js";

export class DiagnosticsService {
  private state = createInitialDiagnosticsState();

  observe(message: RawTransportMessage): void {
    const now = message.timestamp;
    if (message.protocol !== "UDS") return;
    this.state.lastUdsSessionAt = now;
    const ecu = this.state.ecus.find((item) => item.name.includes(message.ecu) || item.address.toLowerCase() === message.ecu.toLowerCase());
    if (ecu) {
      ecu.online = message.positive;
      ecu.lastResponseAt = now;
      ecu.latencyMs = Math.max(4, Math.round(9 + Math.random() * 15));
    }
  }

  reportDtc(input: Omit<DiagnosticTroubleCode, "firstSeenAt" | "lastSeenAt" | "occurrences">): void {
    const now = new Date().toISOString();
    const existing = this.state.dtcs.find((dtc) => dtc.code === input.code);
    if (existing) {
      existing.lastSeenAt = now;
      existing.occurrences += 1;
      existing.status = input.status;
      return;
    }
    this.state.dtcs.unshift({ ...input, firstSeenAt: now, lastSeenAt: now, occurrences: 1 });
  }

  resolveDtc(code: string): void {
    this.state.dtcs = this.state.dtcs.filter((dtc) => dtc.code !== code);
  }

  snapshot(): DiagnosticsState {
    return structuredClone(this.state);
  }
}
