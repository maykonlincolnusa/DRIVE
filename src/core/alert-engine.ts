import type { DiagnosticsState, OperationalAlert, VehicleState } from "../domain/types.js";

interface RuleResult {
  id: string;
  rule: string;
  title: string;
  message: string;
  severity: OperationalAlert["severity"];
}

export class AlertEngine {
  private alerts = new Map<string, OperationalAlert>();

  evaluate(vehicle: VehicleState, diagnostics: DiagnosticsState): void {
    const rules: RuleResult[] = [];
    if (vehicle.engine.coolantC >= 110) rules.push(rule("thermal-critical", "THERMAL_CRITICAL", "Temperatura crítica do motor", `${vehicle.engine.coolantC.toFixed(0)} °C — reduzir carga e inspecionar o sistema de arrefecimento.`, "critical"));
    else if (vehicle.engine.coolantC >= 100) rules.push(rule("thermal-warning", "THERMAL_WARNING", "Temperatura elevada do motor", `${vehicle.engine.coolantC.toFixed(0)} °C — monitoramento reforçado necessário.`, "warning"));
    if (vehicle.battery.voltage < 11.8) rules.push(rule("battery-low", "BATTERY_LOW_VOLTAGE", "Tensão da bateria baixa", `${vehicle.battery.voltage.toFixed(1)} V — risco de partida e falha elétrica.`, "critical"));
    if (vehicle.battery.temperatureC > 55) rules.push(rule("battery-hot", "BATTERY_HOT", "Bateria em sobretemperatura", `${vehicle.battery.temperatureC.toFixed(0)} °C — verificar BMS e refrigeração.`, "critical"));
    const lowTire = vehicle.sensors.tirePressureBar.findIndex((pressure) => pressure < 1.9);
    if (lowTire >= 0) rules.push(rule("tire-low", "TIRE_PRESSURE_LOW", "Pressão baixa no pneu", `Roda ${lowTire + 1}: ${vehicle.sensors.tirePressureBar[lowTire]!.toFixed(1)} bar.`, "warning"));
    if (Math.min(vehicle.brakes.frontPadPct, vehicle.brakes.rearPadPct) < 15) rules.push(rule("brake-wear", "BRAKE_PAD_WEAR", "Pastilhas próximas do limite", `Desgaste em ${Math.min(vehicle.brakes.frontPadPct, vehicle.brakes.rearPadPct).toFixed(0)}%.`, "warning"));
    for (const dtc of diagnostics.dtcs) {
      rules.push(rule(`dtc-${dtc.code}`, `DTC_${dtc.code}`, `Falha ${dtc.code}`, `${dtc.ecu}: ${dtc.description}`, dtc.severity));
    }
    this.reconcile(rules);
  }

  acknowledge(id: string): boolean {
    const alert = this.alerts.get(id);
    if (!alert || alert.status === "resolved") return false;
    alert.status = "acknowledged";
    alert.acknowledgedAt = new Date().toISOString();
    alert.updatedAt = alert.acknowledgedAt;
    return true;
  }

  snapshot(): OperationalAlert[] {
    return [...this.alerts.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  private reconcile(results: RuleResult[]): void {
    const active = new Set(results.map((result) => result.id));
    const now = new Date().toISOString();
    for (const result of results) {
      const current = this.alerts.get(result.id);
      if (current) {
        current.title = result.title;
        current.message = result.message;
        current.severity = result.severity;
        current.updatedAt = now;
        if (current.status === "resolved") current.status = "active";
      } else {
        this.alerts.set(result.id, { ...result, status: "active", raisedAt: now, updatedAt: now });
      }
    }
    for (const [id, current] of this.alerts) {
      if (!active.has(id) && current.status !== "resolved") {
        current.status = "resolved";
        current.updatedAt = now;
      }
    }
  }
}

function rule(id: string, ruleName: string, title: string, message: string, severity: OperationalAlert["severity"]): RuleResult {
  return { id, rule: ruleName, title, message, severity };
}
