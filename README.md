# DRIVE

### Operational intelligence for connected vehicles

DRIVE is a modular vehicle-observability foundation for ingesting automotive bus data, turning it into a canonical telemetry model, and presenting actionable operational context in real time. It ships with a realistic simulator for **CAN**, **CAN-FD**, **OBD-II**, and **UDS**, a live operations dashboard, diagnostic trouble-code handling, and an alert engine.

> Built for development and supervision workflows. DRIVE never issues commands to a vehicle in its current form.

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Protocols](https://img.shields.io/badge/Protocols-CAN%20%7C%20CAN--FD%20%7C%20OBD--II%20%7C%20UDS-0B7285)
![Status](https://img.shields.io/badge/Status-Foundation-35A3FF)

## Why DRIVE

Vehicle data usually arrives as a fragmented mix of proprietary CAN frames, OBD PIDs, and UDS diagnostic sessions. DRIVE places a stable operational model between those formats and the applications that consume them.

- **Protocol-agnostic core** — business logic does not know whether data came from a simulator, a SocketCAN interface, or a pass-through device.
- **Canonical telemetry** — raw frames become named, unit-bearing, timestamped `TelemetryEvent` records.
- **Operational state** — engine, battery, braking, temperatures, wheel sensors, diagnostics, and alerts are maintained as a coherent vehicle snapshot.
- **Real-time by default** — a compact HTTP API and Server-Sent Events stream power the dashboard without polling loops.
- **Hardware-ready boundaries** — transport ports and adapter stubs make a production gateway integration a contained change.

## Dashboard

The included operations console provides a live view of:

- engine speed, vehicle speed, throttle, load, coolant, and oil temperature;
- battery voltage, current, state of charge, and health;
- brake pressure, pad wear, ABS state, tire pressure, and wheel speed;
- ECU availability and UDS response timing;
- active DTCs, alert severity, acknowledgement, and safe fault injection.

## Architecture

```text
                                ┌────────────────────────┐
                                │  Simulator / Hardware  │
                                │ CAN · CAN-FD · OBD · UDS│
                                └───────────┬────────────┘
                                            │ RawTransportMessage
                                            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         TRANSPORT ADAPTER PORT                      │
│  VehicleTransportAdapter · SimulatedVehicleAdapter · SocketCAN      │
└──────────────────────────────────┬──────────────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         NORMALIZATION LAYER                          │
│  CAN signal decoding · OBD PID mapping · UDS responses               │
│  → TelemetryEvent(metric, value, unit, timestamp, source, quality)  │
└──────────────────────────────────┬──────────────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         OPERATIONAL KERNEL                           │
│  Vehicle State · Telemetry Store · Diagnostics · Alert Engine         │
└──────────────────────────────────┬──────────────────────────────────┘
                                   ▼
                 HTTP API + Server-Sent Events + Operations UI
```

### Project layout

```text
src/
├── adapters/        Transport implementations and integration seams
├── core/            Vehicle state, telemetry history, diagnostics, alerts
├── domain/          Stable domain contracts and default state
├── normalization/   CAN, OBD-II, and UDS → canonical telemetry
├── ui/              Dependency-free real-time operations dashboard
└── server.ts        HTTP and SSE composition root
tests/               Contract tests for normalization behavior
```

## Quick start

### Prerequisites

- Node.js **20+**
- npm **10+**

### Run locally

```bash
git clone https://github.com/maykonlincolnusa/DRIVE.git
cd DRIVE
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The simulated gateway begins emitting data immediately.

### Verify the project

```bash
npm run check  # TypeScript type-checking
npm test       # normalization contract tests
```

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/snapshot` | Current normalized vehicle, diagnostics, alerts, and ingestion counters. |
| `GET` | `/api/telemetry?metric=engine.rpm&max=120` | Bounded time series for a canonical metric. |
| `GET` | `/api/stream` | Live `snapshot` events through Server-Sent Events. |
| `POST` | `/api/alerts/:id/acknowledge` | Acknowledge an active operational alert. |
| `GET` | `/api/simulation` | List currently injected simulator conditions. |
| `POST` | `/api/simulation/fault` | Safely enable or clear a simulator condition. |

Example fault injection:

```bash
curl -X POST http://localhost:3000/api/simulation/fault \
  -H "Content-Type: application/json" \
  -d '{"fault":"overheat","enabled":true}'
```

Supported simulation conditions are `overheat`, `low-battery`, `low-tire`, and `brake-wear`. These only affect the local simulator.

## Canonical telemetry model

Every decoded signal is represented consistently:

```ts
interface TelemetryEvent {
  metric: string;
  value: number | string | boolean;
  unit: string;
  timestamp: string;
  source: "CAN" | "CAN_FD" | "OBD2" | "UDS";
  quality: "good" | "suspect" | "invalid";
}
```

Examples include `engine.rpm`, `engine.coolantC`, `battery.voltage`, `brakes.pressureBar`, `sensors.tirePressureBar.0`, and `sensors.odometerKm`. This model prevents proprietary frame layouts from leaking into alerting, dashboards, storage, or downstream integrations.

## Connecting real hardware

DRIVE uses dependency inversion at the transport boundary:

```ts
interface VehicleTransportAdapter {
  readonly name: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(onMessage: (message: RawTransportMessage) => void): () => void;
}
```

To add a real device, create an adapter in `src/adapters/` that implements this interface. Keep hardware drivers, reconnect logic, and frame acquisition inside that adapter; emit only domain transport messages into the core.

Recommended integration paths:

| Environment | Adapter direction |
| --- | --- |
| Linux gateway / edge computer | SocketCAN (`can0`, `vcan0`) with a vetted Node or native bridge. |
| Windows engineering station | SAE J2534 PassThru wrapper. |
| Workshop OBD-II tooling | ELM327 adapter over serial or Bluetooth, read-only by default. |
| OEM diagnostic workflow | UDS over ISO-TP with ODX/PDX-backed DID decoding. |

For a production vehicle program, replace the demonstration signal map with versioned DBC and ODX/PDX artifacts, add explicit source-quality rules, and preserve the normalized contract.

## Safety and security

DRIVE is intentionally **read-oriented**. Before using it with any physical vehicle network:

1. Validate the integration against the vehicle program's functional-safety process.
2. Separate telemetry collection from vehicle-control paths.
3. Enforce strict allowlists for bus/channel, arbitration IDs, services, and data identifiers.
4. Default every hardware adapter to passive or read-only mode.
5. Add secure credential storage, device identity, audit logs, rate limits, and transport encryption before remote access.
6. Test in a bench or HIL environment before connecting to a fleet or road vehicle.

## Roadmap

- [ ] DBC and ODX/PDX asset loaders with versioned signal profiles
- [ ] ISO-TP and SocketCAN production adapters
- [ ] Persistent time-series storage and fleet/multi-vehicle tenancy
- [ ] Policy-based alert routing and incident integrations
- [ ] Signed gateway configuration and role-based access control
- [ ] Health metrics, tracing, and deployment templates for edge gateways

## License

No license has been selected yet. Add one before distributing, reusing, or accepting external contributions.
