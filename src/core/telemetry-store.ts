import type { TelemetryEvent } from "../domain/types.js";

export class TelemetryStore {
  private readonly events: TelemetryEvent[] = [];

  constructor(private readonly limit = 5_000) {}

  append(events: TelemetryEvent[]): void {
    this.events.push(...events);
    if (this.events.length > this.limit) this.events.splice(0, this.events.length - this.limit);
  }

  query(metric?: string, max = 120): TelemetryEvent[] {
    const filtered = metric ? this.events.filter((event) => event.metric === metric) : this.events;
    return filtered.slice(-Math.min(Math.max(max, 1), 500));
  }

  get size(): number {
    return this.events.length;
  }
}
