const $ = (id) => document.getElementById(id);
let state;
let chartTimer;

const number = (value, digits = 0) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
const set = (id, value) => { $(id).textContent = value; };
const percent = (value) => `${Math.max(0, Math.min(100, value))}%`;

async function request(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error("Ação não concluída.");
  return response.json();
}

function render(snapshot) {
  state = snapshot;
  const { vehicle: v, diagnostics: d, alerts, ingestion } = snapshot;
  const e = v.engine, b = v.battery, brake = v.brakes;
  set("vehicle-name", v.vehicleId); set("vin", `VIN ${v.vin}`); set("vehicle-mode", labelMode(v.mode));
  set("vehicle-summary", `${number(e.speedKph)} km/h · motor ${e.running ? "em operação" : "desligado"}`);
  set("odometer", `${number(v.sensors.odometerKm, 1)} km`); set("battery-health", `${number(b.healthPct)}%`);
  set("last-updated", `Atualizado ${new Date(v.updatedAt).toLocaleTimeString("pt-BR")}`);
  set("rpm", number(e.rpm)); set("engine-load", `${number(e.loadPct)}% carga`); set("speed", number(e.speedKph)); set("throttle", `${number(e.throttlePct)}% acelerador`);
  set("battery-voltage", number(b.voltage, 1)); set("battery-current", `${number(b.currentA, 1)} A`); set("coolant", number(e.coolantC)); set("oil-temp", `${number(e.oilC)} °C óleo`);
  width("rpm-bar", percent(e.rpm / 6500 * 100)); width("speed-bar", percent(e.speedKph / 180 * 100)); width("battery-bar", percent(b.stateOfChargePct)); width("coolant-bar", percent(e.coolantC / 120 * 100));
  set("ambient-temp", `${number(v.temperatures.ambientC)} °C`); set("intake-temp", `${number(v.temperatures.intakeC)} °C`); set("cabin-temp", `${number(v.temperatures.cabinC)} °C`); set("brake-pressure", `${number(brake.pressureBar, 1)} bar`); set("front-pad", `${number(brake.frontPadPct)}%`); set("rear-pad", `${number(brake.rearPadPct)}%`);
  const unhealthy = alerts.some((alert) => alert.status !== "resolved"); set("system-status", unhealthy ? "ATENÇÃO" : "NORMAL"); $("system-status").className = unhealthy ? "attention" : "healthy";
  v.sensors.tirePressureBar.forEach((pressure, index) => { set(`tire-${index}`, `${number(pressure, 1)} bar`); set(`wheel-${index}`, `${number(v.sensors.wheelSpeedKph[index])} km/h`); $("tire-" + index).parentElement.classList.toggle("low", pressure < 1.9); });
  renderEcus(d.ecus, ingestion); renderAlerts(alerts); set("alert-count", alerts.filter((alert) => alert.status !== "resolved").length); set("dtc-count", `${d.dtcs.length} DTC${d.dtcs.length === 1 ? "" : "s"} ativo${d.dtcs.length === 1 ? "" : "s"}`); set("uds-status", `UDS · ${new Date(d.lastUdsSessionAt).toLocaleTimeString("pt-BR")}`);
}

function width(id, value) { $(id).style.width = value; }
function labelMode(mode) { return ({ PARKED: "ESTACIONADO", IGNITION_ON: "IGNIÇÃO LIGADA", DRIVING: "EM DESLOCAMENTO", CHARGING: "EM RECARGA", FAULT: "FALHA" })[mode] ?? mode; }

function renderEcus(ecus, ingestion) {
  $("ecu-list").innerHTML = ecus.map((ecu) => `<div class="ecu"><i class="${ecu.online ? "online" : "offline"}"></i><div><strong>${ecu.name}</strong><small>${ecu.address} · ${ecu.latencyMs} ms</small></div><span>${ecu.online ? "ONLINE" : "SEM RESPOSTA"}</span></div>`).join("");
  const total = Object.values(ingestion).reduce((sum, item) => sum + item.messages, 0);
  $("uds-status").title = `${total} mensagens ingeridas`;
}

function renderAlerts(alerts) {
  const relevant = alerts.filter((alert) => alert.status !== "resolved");
  $("alerts-list").innerHTML = relevant.length ? relevant.map((alert) => `<article class="alert ${alert.severity} ${alert.status}"><div class="alert-icon">${alert.severity === "critical" ? "!" : "△"}</div><div><strong>${alert.title}</strong><p>${alert.message}</p><small>${alert.rule.replaceAll("_", " ")} · ${new Date(alert.raisedAt).toLocaleTimeString("pt-BR")}</small></div>${alert.status === "active" ? `<button data-ack="${alert.id}">Reconhecer</button>` : "<span class=acknowledged>RECONHECIDO</span>"}</article>`).join("") : '<div class="empty-state"><span>✓</span>Nenhuma condição requer atenção.</div>';
  document.querySelectorAll("[data-ack]").forEach((button) => button.addEventListener("click", async () => { await request(`/api/alerts/${button.dataset.ack}/acknowledge`, { method: "POST" }); }));
}

async function updateFaultButtons() {
  const response = await request("/api/simulation");
  document.querySelectorAll("[data-fault]").forEach((button) => button.classList.toggle("selected", response.activeFaults.includes(button.dataset.fault)));
}

async function loadChart() {
  const points = await request("/api/telemetry?metric=engine.rpm&max=120");
  const canvas = $("telemetry-chart"), rect = canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1;
  canvas.width = rect.width * ratio; canvas.height = rect.height * ratio;
  const ctx = canvas.getContext("2d"); ctx.scale(ratio, ratio); ctx.clearRect(0, 0, rect.width, rect.height);
  if (!points.length) return;
  const values = points.map((point) => point.value); const min = Math.min(...values) - 100, max = Math.max(...values) + 100;
  ctx.strokeStyle = "rgba(132, 156, 178, .14)"; ctx.lineWidth = 1;
  for (let row = 0; row < 5; row++) { const y = (rect.height / 4) * row; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.width, y); ctx.stroke(); }
  const gradient = ctx.createLinearGradient(0, 0, 0, rect.height); gradient.addColorStop(0, "rgba(47, 144, 255, .32)"); gradient.addColorStop(1, "rgba(47, 144, 255, 0)");
  const x = (index) => index / Math.max(points.length - 1, 1) * rect.width; const y = (value) => rect.height - ((value - min) / (max - min)) * (rect.height - 12) - 6;
  ctx.beginPath(); points.forEach((point, index) => index ? ctx.lineTo(x(index), y(point.value)) : ctx.moveTo(x(index), y(point.value))); ctx.lineTo(rect.width, rect.height); ctx.lineTo(0, rect.height); ctx.closePath(); ctx.fillStyle = gradient; ctx.fill();
  ctx.beginPath(); points.forEach((point, index) => index ? ctx.lineTo(x(index), y(point.value)) : ctx.moveTo(x(index), y(point.value))); ctx.strokeStyle = "#35a3ff"; ctx.lineWidth = 2; ctx.stroke();
}

function scheduleChart() {
  if (chartTimer) return;
  chartTimer = setTimeout(() => { chartTimer = undefined; loadChart(); }, 500);
}

document.querySelectorAll("[data-fault]").forEach((button) => button.addEventListener("click", async () => {
  const fault = button.dataset.fault; const enabled = !button.classList.contains("selected");
  await request("/api/simulation/fault", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fault, enabled }) });
  await updateFaultButtons();
}));
$("refresh-chart").addEventListener("click", loadChart); window.addEventListener("resize", () => state && scheduleChart());

const source = new EventSource("/api/stream");
source.addEventListener("snapshot", (event) => { render(JSON.parse(event.data)); scheduleChart(); });
source.onerror = () => { $("last-updated").textContent = "Reconectando ao gateway…"; };
request("/api/snapshot").then(render).then(updateFaultButtons).then(scheduleChart).catch(() => { $("last-updated").textContent = "Gateway indisponível"; });
