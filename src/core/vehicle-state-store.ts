import { createInitialVehicleState } from "../domain/defaults.js";
import type { TelemetryEvent, VehicleState } from "../domain/types.js";

export class VehicleStateStore {
  private state = createInitialVehicleState();

  apply(events: TelemetryEvent[]): void {
    for (const event of events) this.applyEvent(event);
    if (events.length) {
      this.state.updatedAt = events[events.length - 1]!.timestamp;
      this.state.engine.running = this.state.engine.rpm > 350;
      this.state.battery.charging = this.state.battery.currentA < 0;
      this.state.mode = this.state.engine.speedKph > 2 ? "DRIVING" : this.state.engine.running ? "IGNITION_ON" : "PARKED";
    }
  }

  snapshot(): VehicleState {
    return structuredClone(this.state);
  }

  private applyEvent(event: TelemetryEvent): void {
    if (typeof event.value !== "number" && typeof event.value !== "boolean") return;
    const value = event.value;
    switch (event.metric) {
      case "engine.rpm": this.state.engine.rpm = numeric(value); break;
      case "engine.speedKph": this.state.engine.speedKph = numeric(value); break;
      case "engine.throttlePct": this.state.engine.throttlePct = numeric(value); break;
      case "engine.coolantC": this.state.engine.coolantC = numeric(value); break;
      case "engine.oilC": this.state.engine.oilC = numeric(value); break;
      case "engine.loadPct": this.state.engine.loadPct = numeric(value); break;
      case "battery.voltage": this.state.battery.voltage = numeric(value); break;
      case "battery.currentA": this.state.battery.currentA = numeric(value); break;
      case "battery.stateOfChargePct": this.state.battery.stateOfChargePct = numeric(value); break;
      case "battery.temperatureC": this.state.battery.temperatureC = numeric(value); break;
      case "brakes.pressureBar": this.state.brakes.pressureBar = numeric(value); break;
      case "brakes.frontPadPct": this.state.brakes.frontPadPct = numeric(value); break;
      case "brakes.rearPadPct": this.state.brakes.rearPadPct = numeric(value); break;
      case "brakes.absActive": this.state.brakes.absActive = Boolean(value); break;
      case "temperatures.ambientC": this.state.temperatures.ambientC = numeric(value); break;
      case "temperatures.intakeC": this.state.temperatures.intakeC = numeric(value); break;
      case "temperatures.cabinC": this.state.temperatures.cabinC = numeric(value); break;
      case "sensors.odometerKm": this.state.sensors.odometerKm = numeric(value); break;
      default: {
        const wheel = event.metric.match(/^sensors\.wheelSpeedKph\.([0-3])$/);
        if (wheel) this.state.sensors.wheelSpeedKph[Number(wheel[1])] = numeric(value);
        const tire = event.metric.match(/^sensors\.tirePressureBar\.([0-3])$/);
        if (tire) this.state.sensors.tirePressureBar[Number(tire[1])] = numeric(value);
      }
    }
  }
}

function numeric(value: number | boolean): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
