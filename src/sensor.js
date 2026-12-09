const mqtt = require("mqtt");

const BROKER_URL = "mqtt://broker.hivemq.com";
const TOPIC = "jaliko/smart-energy/energy/data";

const DEVICES = ["sensor-001", "sensor-002", "sensor-003"];

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomDevice() {
  return DEVICES[randInt(0, DEVICES.length - 1)];
}

const client = mqtt.connect(BROKER_URL, {
  connectTimeout: 10_000,
  reconnectPeriod: 2_000,
});

client.on("connect", () => {
  console.log("✅ Sensor connected to MQTT broker:", BROKER_URL);

  setInterval(() => {
    const payload = {
      deviceId: getRandomDevice(),
      watt: randInt(50, 1200),
      timestamp: new Date().toISOString(),
    };

    const msg = JSON.stringify(payload);
    client.publish(TOPIC, msg);
    console.log("📤 Published:", msg);
  }, 5000);
});

client.on("reconnect", () => console.log("🔄 Sensor reconnecting..."));
client.on("error", (err) => console.error("❌ Sensor MQTT error:", err.message));
client.on("close", () => console.log("🔌 Sensor connection closed"));
