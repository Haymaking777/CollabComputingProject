let provider;
let contract;

const MAX_ROWS = 10;
const MAX_CHART_POINTS = 30;
const sensorHistory = new Map();
const sensorChartColors = {
  "heat-sensor": "#e88739",
  "light-sensor": "#e2b945",
  "moisture-sensor": "#2eb9e8"
};

function shortHash(h) {
  if (!h || typeof h !== "string") return "-";
  return h.slice(0, 10) + "..." + h.slice(-8);
}

function showError(msg) {
  const el = document.getElementById("chainError");
  el.style.display = "block";
  el.textContent = msg;
}

function clearError() {
  const el = document.getElementById("chainError");
  el.style.display = "none";
  el.textContent = "";
}

function drawSensorChart(deviceId) {
  const canvas = document.querySelector(`[data-sensor-chart="${deviceId}"]`);
  const samples = sensorHistory.get(deviceId);
  if (!canvas || !samples || !samples.length) return;

  const bounds = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, bounds.width);
  const height = Math.max(1, bounds.height);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);

  const context = canvas.getContext("2d");
  if (!context) return;
  context.scale(ratio, ratio);
  context.clearRect(0, 0, width, height);

  const values = samples.map((sample) => sample.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const inset = 3;
  const plotHeight = height - inset * 2;
  const plotWidth = width - inset * 2;

  context.beginPath();
  samples.forEach((sample, index) => {
    const x = inset + (samples.length === 1 ? plotWidth : index * plotWidth / (samples.length - 1));
    const y = inset + (max - sample.value) * plotHeight / (max - min);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.strokeStyle = sensorChartColors[deviceId];
  context.lineWidth = 2;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.stroke();
}

async function updateSensorCharts() {
  const response = await fetch("/sensor-readings");
  if (!response.ok) throw new Error(`Sensor chart request failed (${response.status}).`);
  const result = await response.json();
  const readingIds = {
    "heat-sensor": "heatReading",
    "light-sensor": "lightReading",
    "moisture-sensor": "moistureReading"
  };

  Object.entries(readingIds).forEach(([deviceId, elementId]) => {
    const samples = result.readings[deviceId] || [];
    const points = samples
      .filter((sample) => Number.isFinite(Number(sample.value)))
      .slice(-MAX_CHART_POINTS);
    if (!points.length) return;

    sensorHistory.set(deviceId, points);
    const latest = points[points.length - 1].value;
    document.getElementById(elementId).textContent =
      deviceId === "heat-sensor" ? `${latest}°C` : String(latest);
    drawSensorChart(deviceId);
  });
}

async function updateHomeState() {
  const response = await fetch("/home-state");
  if (!response.ok) throw new Error(`Home automation status request failed (${response.status}).`);
  const state = await response.json();
  const roomStates = [
    ["airConditionerState", state.airConditioner, "AC"],
    ["sprinklerState", state.sprinkler, "Sprinkler"],
    ["lampState", state.lamp, "Lamp"]
  ];

  roomStates.forEach(([elementId, device, label]) => {
    const element = document.getElementById(elementId);
    if (device.on === null) {
      element.textContent = `Waiting for ${label.toLowerCase()} sensor`;
      element.classList.remove("state-on", "state-off");
      return;
    }

    const status = device.on ? "ON" : "OFF";
    const reading = elementId === "airConditionerState"
      ? `${device.reading}°C`
      : `${(device.reading / 10).toFixed(1)}%`;
    element.textContent = `${label} ${status} · ${reading}`;
    element.classList.toggle("state-on", device.on);
    element.classList.toggle("state-off", !device.on);
  });
}

async function init() {
  const info = await fetch("/contract-ui.json").then(r => r.json());
  if (info.error) {
    showError("Failed to load contract info: " + info.error);
    return;
  }

  document.getElementById("contractAddr").textContent = info.address;

  provider = new ethers.providers.JsonRpcProvider("/rpc");
  contract = new ethers.Contract(info.address, info.abi, provider);

  document.getElementById("shownN").textContent = String(MAX_ROWS);

  await refresh();
  setInterval(refresh, 3000);
}

async function refresh() {
  try {
    clearError();

    const block = await provider.getBlockNumber();
    document.getElementById("block").innerText = block;

    const countBN = await contract.getCount();
    const count = countBN.toNumber();
    document.getElementById("count").innerText = count;

    // Latest sensor (MQTT, served from server cache)
    const latest = await fetch("/latest-sensor").then(r => r.json());
    if (!latest || latest.error) throw new Error("Could not load the latest sensor reading.");
    const latestEl = document.getElementById("latestSensor");
    const updEl = document.getElementById("latestUpdatedAt");

const sensorFields = {
  "heat-sensor": ["Heat", "heat"],
  "light-sensor": ["Light", "lightLevel"],
  "moisture-sensor": ["Moisture", "moistness"]
};

const sensor = latest.latest;
const field = sensor && sensorFields[sensor.deviceId];
const headerReading = document.getElementById("headerLastReading");

if (sensor && field) {
  const sensorValue = Number(sensor[field[1]]);
  if (!Number.isFinite(sensorValue)) throw new Error("Latest sensor payload has an invalid reading.");
}

if (!sensor) {
  latestEl.innerHTML = "<i>No sensor message yet...</i>";
  updEl.textContent = "-";
  if (headerReading) headerReading.textContent = "--";
} else if (field) {
  latestEl.innerHTML = `
    <b>Device:</b> <span class="pill">${sensor.deviceId}</span><br/>
    <b>${field[0]}:</b> ${sensor[field[1]]}<br/>
    <b>Timestamp:</b> ${new Date(sensor.timestamp).toLocaleString()}
  `;

  updEl.textContent = latest.updatedAt
    ? new Date(latest.updatedAt).toLocaleString()
    : "-";
  if (headerReading) {
    headerReading.textContent = latest.updatedAt
      ? new Date(latest.updatedAt).toLocaleTimeString()
      : "--";
  }
}

    await Promise.all([updateSensorCharts(), updateHomeState()]);

    // Records table
    const tbody = document.getElementById("records");
    tbody.innerHTML = "";

    if (count === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td colspan="5" class="muted">No on-chain records yet.</td>`;
      tbody.appendChild(tr);
      return;
    }

    const start = Math.max(0, count - MAX_ROWS);

    for (let i = count - 1; i >= start; i--) {
      const rec = await contract.getRecord(i);
     
      const deviceId = rec[0];
const sensorData = rec[1].toNumber();
const dataHash = rec[2];
const ts = rec[3].toNumber();

const tr = document.createElement("tr");

tr.innerHTML = `
  <td>${i}</td>
  <td><span class="pill">${deviceId}</span></td>
  <td>${sensorData}</td>
  <td class="hash" title="${dataHash}">${shortHash(dataHash)}</td>
  <td>${new Date(ts * 1000).toLocaleString()}</td>
`;

      tbody.appendChild(tr);
    }
  } catch (err) {
    console.error("Refresh error:", err);
    showError(`Failed to refresh dashboard data: ${err.message}`);
  }
}

init();

