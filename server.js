const express = require("express");
const path = require("path");
const http = require("http");
const fs = require("fs");
const mqtt = require("mqtt");
const { decideAutomation } = require("./src/automation");

const app = express();
const PORT = 3000;

// Hardhat local RPC
const HARDHAT_RPC_HOST = "127.0.0.1";
const HARDHAT_RPC_PORT = 8545;

// MQTT (same as sensor/processor)
const BROKER_URL = "mqtt://broker.hivemq.com";
const TOPIC = "kiwi-smarthome";
const SENSOR_ONLINE_WINDOW_MS = 15_000;
const SENSOR_HISTORY_LIMIT = 60;
const SENSOR_FIELDS = {
  "heat-sensor": { field: "heat", min: 1, max: 40 },
  "light-sensor": { field: "lightLevel", min: 1, max: 1000 },
  "moisture-sensor": { field: "moistness", min: 1, max: 1000 },
};

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Serve ethers v5 UMD build
app.get("/ethers.js", (req, res) => {
  res.sendFile(
    path.join(__dirname, "node_modules", "ethers", "dist", "ethers.umd.min.js")
  );
});

// Provide contract address + ABI to the UI
app.get("/contract-ui.json", (req, res) => {
  try {
    const cfg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "config", "contractInfo.json"), "utf8")
    );

    const artifact = JSON.parse(
      fs.readFileSync(path.join(__dirname, cfg.abiPath), "utf8")
    );

    res.json({
      address: cfg.address,
      abi: artifact.abi,
    });
  } catch (e) {
    res.status(500).json({
      error: "Failed to read contract config/ABI",
      detail: e.message,
    });
  }
});

// RPC proxy to avoid browser CORS issues
app.post("/rpc", (req, res) => {
  const data = JSON.stringify(req.body);

  const options = {
    hostname: HARDHAT_RPC_HOST,
    port: HARDHAT_RPC_PORT,
    path: "/",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(data),
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    let body = "";
    proxyRes.on("data", (chunk) => (body += chunk));
    proxyRes.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      res.send(body);
    });
  });

  proxyReq.on("error", (err) => {
    res.status(500).json({
      error: "RPC proxy failed (is Hardhat node running?)",
      detail: err.message,
    });
  });

  proxyReq.write(data);
  proxyReq.end();
});

// ===== MQTT latest sensor cache (in-memory) =====
let latestSensor = null;
let latestSensorUpdatedAt = null;
const sensorReadings = new Map();
const sensorHistory = new Map(
  Object.keys(SENSOR_FIELDS).map((deviceId) => [deviceId, []])
);

const mqttClient = mqtt.connect(BROKER_URL, {
  connectTimeout: 10_000,
  reconnectPeriod: 2_000,
});

mqttClient.on("connect", () => {
  console.log("✅ Server connected to MQTT:", BROKER_URL);
  mqttClient.subscribe(TOPIC, (err) => {
    if (err) console.error("❌ Server MQTT subscribe error:", err.message);
    else console.log("👂 Server listening MQTT topic:", TOPIC);
  });
});

mqttClient.on("message", (topic, message) => {
  try {
    const payload = JSON.parse(message.toString());
    latestSensor = payload;
    latestSensorUpdatedAt = new Date().toISOString();
    const definition = payload && SENSOR_FIELDS[payload.deviceId];
    const value = definition && Number(payload[definition.field]);
    if (
      definition &&
      Number.isFinite(value) &&
      value >= definition.min &&
      value <= definition.max
    ) {
      sensorReadings.set(payload.deviceId, {
        value,
        lastSeen: Date.now(),
        timestamp: latestSensorUpdatedAt,
      });
      const history = sensorHistory.get(payload.deviceId);
      history.push({ value, timestamp: latestSensorUpdatedAt });
      if (history.length > SENSOR_HISTORY_LIMIT) history.shift();
    }
  } catch (_) {
    // ignore invalid payloads
  }
});

mqttClient.on("reconnect", () => console.log("🔄 Server reconnecting MQTT..."));
mqttClient.on("error", (err) => console.error("❌ Server MQTT error:", err.message));

app.get("/latest-sensor", (req, res) => {
  res.json({
    latest: latestSensor,
    updatedAt: latestSensorUpdatedAt,
  });
});

app.get("/sensor-status", (req, res) => {
  const now = Date.now();
  const sensors = Object.fromEntries(
    Object.keys(SENSOR_FIELDS).map((deviceId) => {
      const reading = sensorReadings.get(deviceId);
      const online = Boolean(
        reading && now - reading.lastSeen <= SENSOR_ONLINE_WINDOW_MS
      );
      return [
        deviceId,
        {
          online,
          lastSeen: reading ? reading.timestamp : null,
        },
      ];
    })
  );
  const onlineCount = Object.values(sensors).filter((sensor) => sensor.online).length;

  res.json({
    sensors,
    onlineCount,
    totalCount: Object.keys(SENSOR_FIELDS).length,
    allOnline: onlineCount === Object.keys(SENSOR_FIELDS).length,
  });
});

app.get("/sensor-readings", (req, res) => {
  res.json({
    readings: Object.fromEntries(sensorHistory),
  });
});

app.get("/home-state", (req, res) => {
  const now = Date.now();
  const isFresh = (deviceId) => {
    const reading = sensorReadings.get(deviceId);
    return reading && now - reading.lastSeen <= SENSOR_ONLINE_WINDOW_MS
      ? reading
      : null;
  };
  const heat = isFresh("heat-sensor");
  const moisture = isFresh("moisture-sensor");
  const light = isFresh("light-sensor");

  res.json(decideAutomation({
    heat: heat ? heat.value : null,
    moisture: moisture ? moisture.value : null,
    light: light ? light.value : null,
  }));
});

app.listen(PORT, () => {
  console.log(`🚀 Dashboard running at http://localhost:${PORT}`);
});
