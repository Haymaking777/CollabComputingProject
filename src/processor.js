const mqtt = require("mqtt");
const crypto = require("crypto");
const { getEnergyContract } = require("../src/contractClient");

// MQTT Configuration
const BROKER_URL = "mqtt://broker.hivemq.com";
const TOPIC = "kiwi-smarthome";

const client = mqtt.connect(BROKER_URL, {
  connectTimeout: 10000,
  reconnectPeriod: 2000,
});

// ---- Transaction Queue ----
// Prevents concurrent transactions from this processor
let txQueue = Promise.resolve();

function enqueueTx(fn) {
  txQueue = txQueue
    .then(fn)
    .catch((err) => {
      console.error(
        "❌ Blockchain transaction failed:",
        err.message || err
      );
    });

  return txQueue;
}

// ---- Store Data on Blockchain ----
async function storeOnChain(payload) {
  const { contract } = getEnergyContract();

  console.log("📌 Using contract:", contract.address);
  console.log("🚀 Sending data to blockchain:", payload);

  const tx = await contract.storeData(
    payload.deviceId,
    payload.sensorData,
    payload.dataHash
  );

  console.log("✅ Transaction sent:", tx.hash);

  const receipt = await tx.wait(1);

  if (receipt.status !== 1) {
    throw new Error("Blockchain transaction failed");
  }

  console.log(
    "⛏️ Transaction mined:",
    receipt.blockNumber,
    "Status:",
    receipt.status
  );
}

// ---- MQTT Connection ----
client.on("connect", () => {
  console.log("✅ Backend connected to MQTT broker:", BROKER_URL);

  client.subscribe(TOPIC, { qos: 0 }, (err) => {
    if (err) {
      console.error("❌ Subscribe error:", err.message);
    } else {
      console.log("👂 Backend listening on topic:", TOPIC);
    }
  });
});

// ---- Receive MQTT Messages ----
client.on("message", (topic, message) => {
  try {
    const raw = message.toString();
    const data = JSON.parse(raw);

    // Generate SHA256 hash from original sensor data
    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify(data))
      .digest("hex");

    // Prepare blockchain payload
    if (data.deviceId == "heat-sensor"){
    var blockchainReadyPayload = {
      deviceId: data.deviceId,
      sensorData: Number(data.heat),
      dataHash: hash,
      receivedAt: new Date().toISOString(),
    };
  } else if (data.deviceId == "light-sensor")
    {
    var blockchainReadyPayload = {
      deviceId: data.deviceId,
      sensorData: Number(data.lightLevel),
      dataHash: hash,
      receivedAt: new Date().toISOString(),
    };}
    else if (data.deviceId == "moisture-sensor")
    {
    var blockchainReadyPayload = {
      deviceId: data.deviceId,
      sensorData: Number(data.moistness),
      dataHash: hash,
      receivedAt: new Date().toISOString(),
    };}


  

    console.log("\n📥 Data received:");
    console.log(data);

    console.log("🔐 SHA256 hash:", hash);

    console.log(
      "📦 Blockchain payload:",
      blockchainReadyPayload
    );

    // Automatically store data on blockchain
    enqueueTx(() => storeOnChain(blockchainReadyPayload));

  } catch (err) {
    console.error("❌ Error processing message:", err.message);
    console.error("Raw message:", message.toString());
  }
});

// ---- MQTT Error Handling ----
client.on("reconnect", () => {
  console.log("🔄 Reconnecting to MQTT broker...");
});

client.on("error", (err) => {
  console.error("❌ MQTT error:", err.message);
});

client.on("close", () => {
  console.log("🔌 Backend connection closed");
});
