let provider;
let contract;

const MAX_ROWS = 10;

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
    const latestEl = document.getElementById("latestSensor");
    const updEl = document.getElementById("latestUpdatedAt");

    if (!latest.latest) {
      latestEl.innerHTML = "<i>No sensor message yet...</i>";
      updEl.textContent = "-";
    } else if(latest.latest.deviceId == "heat-sensor" ) {
      latestEl.innerHTML = `
        <b>Device:</b> <span class="pill">${latest.latest.deviceId}</span><br/>
        <b>Heat:</b> ${latest.latest.heat}<br/>
        <b>Timestamp:</b> ${new Date(latest.latest.timestamp).toLocaleString()}
      `;
      updEl.textContent = latest.updatedAt ? new Date(latest.updatedAt).toLocaleString() : "-";
    }else if(latest.latest.deviceId == "light-sensor" ) {
      latestEl.innerHTML = `
        <b>Device:</b> <span class="pill">${latest.latest.deviceId}</span><br/>
        <b>Light:</b> ${latest.latest.lightLevel}<br/>
        <b>Timestamp:</b> ${new Date(latest.latest.timestamp).toLocaleString()}
      `;
      updEl.textContent = latest.updatedAt ? new Date(latest.updatedAt).toLocaleString() : "-";
    }
    else if(latest.latest.deviceId == "moisture-sensor" ) {
      latestEl.innerHTML = `
        <b>Device:</b> <span class="pill">${latest.latest.deviceId}</span><br/>
        <b>Moisture:</b> ${latest.latest.moistness}<br/>
        <b>Timestamp:</b> ${new Date(latest.latest.timestamp).toLocaleString()}
      `;
      updEl.textContent = latest.updatedAt ? new Date(latest.updatedAt).toLocaleString() : "-";
    }

    // Records table
    const tbody = document.getElementById("records");
    tbody.innerHTML = "";

    if (count === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td colspan="4" class="muted">No on-chain records yet.</td>`;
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
    showError(
      "Failed to read from local blockchain. Make sure Hardhat node is running and contractInfo.json has the latest deployed address."
    );
  }
}

init();

