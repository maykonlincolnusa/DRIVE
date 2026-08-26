import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SimulatedVehicleAdapter, type SimulationFault } from "./adapters/simulated-vehicle-adapter.js";
import { OperationalKernel } from "./core/operational-kernel.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const uiRoot = resolve(root, "ui");
const port = Number(process.env.PORT ?? 3000);
const kernel = new OperationalKernel(new SimulatedVehicleAdapter());
const contentTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8"
};

const server = createServer(async (request, response) => {
  try {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (url.pathname === "/api/snapshot" && method === "GET") return json(response, 200, kernel.snapshot());
    if (url.pathname === "/api/telemetry" && method === "GET") {
      const max = Number(url.searchParams.get("max") ?? "120");
      return json(response, 200, kernel.telemetryFor(url.searchParams.get("metric") ?? undefined, max));
    }
    if (url.pathname === "/api/simulation" && method === "GET") return json(response, 200, { activeFaults: kernel.activeSimulationFaults() });
    if (url.pathname === "/api/stream" && method === "GET") return stream(response);
    const acknowledge = url.pathname.match(/^\/api\/alerts\/([\w-]+)\/acknowledge$/);
    if (acknowledge && method === "POST") {
      const ok = kernel.acknowledgeAlert(acknowledge[1]!);
      return json(response, ok ? 200 : 404, { ok });
    }
    if (url.pathname === "/api/simulation/fault" && method === "POST") {
      const body = await bodyJson(request);
      const supported: SimulationFault[] = ["overheat", "low-battery", "low-tire", "brake-wear"];
      if (!body || !supported.includes(body.fault as SimulationFault) || typeof body.enabled !== "boolean") return json(response, 400, { error: "fault e enabled são obrigatórios." });
      return json(response, kernel.configureSimulationFault(body.fault as SimulationFault, body.enabled) ? 200 : 409, { ok: true });
    }
    return serveStatic(url.pathname, response);
  } catch (error) {
    console.error(error);
    return json(response, 500, { error: "Erro interno do servidor." });
  }
});

function stream(response: ServerResponse): void {
  response.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive"
  });
  response.flushHeaders();
  const unsubscribe = kernel.subscribe((snapshot) => response.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`));
  const heartbeat = setInterval(() => response.write(": keepalive\n\n"), 15_000);
  response.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}

async function serveStatic(pathname: string, response: ServerResponse): Promise<void> {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const path = resolve(uiRoot, `.${normalize(requested)}`);
  if (!path.startsWith(uiRoot)) return json(response, 403, { error: "Acesso negado." });
  try {
    const info = await stat(path);
    if (!info.isFile()) return json(response, 404, { error: "Não encontrado." });
    response.writeHead(200, { "Content-Type": contentTypes[extname(path)] ?? "application/octet-stream" });
    createReadStream(path).pipe(response);
  } catch {
    json(response, 404, { error: "Não encontrado." });
  }
}

function json(response: ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

async function bodyJson(request: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  let raw = "";
  for await (const chunk of request) {
    raw += String(chunk);
    if (raw.length > 16_384) throw new Error("Payload excede o limite.");
  }
  return raw ? JSON.parse(raw) as Record<string, unknown> : undefined;
}

await kernel.start();
server.listen(port, () => console.log(`DRIVE operational intelligence disponível em http://localhost:${port}`));

async function shutdown(): Promise<void> {
  await kernel.stop();
  server.close();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
