const todayElement = document.getElementById("today");
if (todayElement) {
  todayElement.textContent = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date());
}

function setupActivityHistory() {
  const filters = { device: "all", source: "all" };
  const filterButtons = document.querySelectorAll("[data-filter-group]");
  const rowsElement = document.getElementById("historyRows");
  const countElement = document.getElementById("historyCount");
  const messageElement = document.getElementById("historyMessage");
  const lastActivityElement = document.getElementById("lastActivity");
  const records = [];
  const maxRecords = 100;
  const batchSize = 10;
  let contract;
  let loadedCount = 0;
  let refreshing = false;

  function getActivity(record) {
    const value = Number(record.sensorData);
    if (record.deviceId === "heat-sensor") {
      const active = value >= 28;
      return {
        device: "ac",
        room: "Bedroom",
        event: `AC turned ${active ? "ON" : "OFF"}`,
        reading: `Room temperature ${value}°C (threshold 28°C)`,
        active
      };
    }
    if (record.deviceId === "moisture-sensor") {
      const active = value <= 300;
      return {
        device: "sprinkler",
        room: "Garden",
        event: `Sprinkler turned ${active ? "ON" : "OFF"}`,
        reading: `Soil moisture ${(value / 10).toFixed(1)}% (threshold 30%)`,
        active
      };
    }
    if (record.deviceId === "light-sensor") {
      const active = value <= 500;
      return {
        device: "light",
        room: "Living Room",
        event: `Lamp turned ${active ? "ON" : "OFF"}`,
        reading: `Light intensity ${(value / 10).toFixed(1)}% (threshold 50%)`,
        active
      };
    }
    return {
      device: "other",
      room: "Unknown",
      event: "Sensor reading stored",
      reading: `${record.deviceId}: ${value}`,
      active: false
    };
  }

  function createCell(row, value, className) {
    const cell = document.createElement("td");
    if (className) cell.className = className;
    cell.textContent = value;
    row.appendChild(cell);
  }

  function render() {
    const filteredRecords = records
      .filter((record) => {
        const activity = getActivity(record);
        const matchesDevice = filters.device === "all" || activity.device === filters.device;
        const matchesSource = filters.source === "all";
        return matchesDevice && matchesSource;
      })
      .sort((left, right) => right.index - left.index);

    if (!filteredRecords.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "muted";
      cell.textContent = records.length
        ? "No records match these filters."
        : "No sensor records have been stored yet. Start test.bat and wait for readings.";
      row.appendChild(cell);
      rowsElement.replaceChildren(row);
    } else {
      const rows = filteredRecords.map((record) => {
        const activity = getActivity(record);
        const row = document.createElement("tr");
        row.dataset.device = activity.device;
        row.dataset.source = "chain";
        createCell(row, new Date(record.timestamp * 1000).toLocaleString());
        createCell(row, activity.room);
        createCell(row, activity.event, activity.active ? "event-on" : "event-off");
        createCell(row, activity.reading);

        const sourceCell = document.createElement("td");
        const source = document.createElement("span");
        source.className = "table-pill";
        source.textContent = "Local chain";
        sourceCell.appendChild(source);
        row.appendChild(sourceCell);
        createCell(row, `#${record.index + 1}`);
        return row;
      });
      rowsElement.replaceChildren(...rows);
    }

    countElement.textContent = `Showing ${filteredRecords.length} of ${records.length} recent on-chain records`;
    const latest = records[records.length - 1];
    lastActivityElement.textContent = latest
      ? new Date(latest.timestamp * 1000).toLocaleTimeString()
      : "--";
  }

  async function loadNewRecords() {
    const countBN = await contract.getCount();
    const chainCount = countBN.toNumber();
    let firstIndex = loadedCount;

    if (chainCount < loadedCount) {
      records.length = 0;
      loadedCount = 0;
      firstIndex = Math.max(0, chainCount - maxRecords);
    } else if (records.length === 0 && loadedCount === 0) {
      firstIndex = Math.max(0, chainCount - maxRecords);
    } else if (chainCount - loadedCount > maxRecords) {
      records.length = 0;
      firstIndex = chainCount - maxRecords;
    }

    const additions = [];
    for (let batchStart = firstIndex; batchStart < chainCount; batchStart += batchSize) {
      const indices = Array.from(
        { length: Math.min(batchSize, chainCount - batchStart) },
        (_, offset) => batchStart + offset
      );
      const batch = await Promise.all(indices.map(async (index) => {
        const record = await contract.getRecord(index);
        return {
          index,
          deviceId: record[0],
          sensorData: record[1].toString(),
          timestamp: record[3].toNumber()
        };
      }));
      additions.push(...batch);
    }

    records.push(...additions);
    if (records.length > maxRecords) records.splice(0, records.length - maxRecords);
    loadedCount = chainCount;
    messageElement.textContent = `Connected to the local blockchain · ${chainCount} total records · checking for updates`;
    render();
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      await loadNewRecords();
    } catch (error) {
      messageElement.textContent = `Could not load activity from the local blockchain: ${error.message}`;
      if (!records.length) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 6;
        cell.className = "muted";
        cell.textContent = "Check that the Hardhat node is running and the contract has been deployed.";
        row.appendChild(cell);
        rowsElement.replaceChildren(row);
        countElement.textContent = "Activity unavailable";
      }
    } finally {
      refreshing = false;
    }
  }

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const group = button.dataset.filterGroup;
      filters[group] = button.dataset.filterValue;
      filterButtons.forEach((item) => {
        if (item.dataset.filterGroup === group) {
          item.classList.toggle("selected", item === button);
        }
      });
      render();
    });
  });

  async function initialize() {
    try {
      const response = await fetch("/contract-ui.json");
      if (!response.ok) throw new Error(`Contract info request failed (${response.status}).`);
      const info = await response.json();
      if (info.error) throw new Error(info.error);
      contract = new ethers.Contract(
        info.address,
        info.abi,
        new ethers.providers.JsonRpcProvider("/rpc")
      );
      await refresh();
      setInterval(refresh, 3000);
    } catch (error) {
      messageElement.textContent = `Could not connect to the local blockchain: ${error.message}`;
      countElement.textContent = "Activity unavailable";
    }
  }

  initialize();
}

const architectureComponents = {
  sensors: {
    title: "Sensor scripts",
    type: "Publisher",
    description: "Three MQTT publishers send a reading and timestamp every five seconds. Each payload identifies a heat, light, or moisture sensor.",
    responsibilities: [
      "Publish sensor payloads to the shared MQTT topic.",
      "Include a device ID, measurement, and timestamp.",
      "Reconnect to the broker after connection loss."
    ]
  },
  broker: {
    title: "MQTT broker",
    type: "Message bus",
    description: "The sensor scripts, processor, and web server connect to the public HiveMQ broker and use the kiwi-smarthome topic.",
    responsibilities: [
      "Route published sensor messages to subscribers.",
      "Deliver messages to the processor and latest-reading cache.",
      "Use MQTT over the broker's public endpoint."
    ]
  },
  processor: {
    title: "Node.js processor",
    type: "Processor",
    description: "The processor reads each sensor payload, selects its measurement, hashes the original JSON with SHA-256, and submits the record to the contract.",
    responsibilities: [
      "Map device IDs to their sensor values.",
      "Compute a SHA-256 digest for the received payload.",
      "Queue a transaction to EnergyData.storeData."
    ]
  },
  contract: {
    title: "EnergyData contract",
    type: "Smart contract",
    description: "The Solidity contract stores the device ID, numeric sensor value, digest, and block timestamp, and emits a DataStored event.",
    responsibilities: [
      "Append sensor records to the on-chain record list.",
      "Expose getRecord and getCount for read access.",
      "Emit a DataStored event when a record is written."
    ]
  },
  chain: {
    title: "Local Hardhat chain",
    type: "Ledger",
    description: "Hardhat provides the local Ethereum-compatible JSON-RPC endpoint used by the processor and the dashboard.",
    responsibilities: [
      "Mine the processor's contract transactions.",
      "Retain the contract's sensor record state.",
      "Serve dashboard reads through the Express RPC proxy."
    ]
  },
  dashboard: {
    title: "KIWI dashboard",
    type: "Web app",
    description: "The browser dashboard reads contract records through the Express RPC proxy and displays the latest MQTT reading served from the web server's in-memory cache.",
    responsibilities: [
      "Read blockchain records with Ethers.js.",
      "Request the latest cached sensor payload from Express.",
      "Display overview, activity, and architecture pages."
    ]
  }
};

function setupArchitecture() {
  const nodes = document.querySelectorAll(".flow-node");
  const title = document.getElementById("componentTitle");
  const description = document.getElementById("componentDescription");
  const badge = document.querySelector(".component-card .table-pill");
  const responsibilities = document.getElementById("componentResponsibilities");
  const sensorLed = document.getElementById("sensorLed");
  const sensorOnlineLabel = document.getElementById("sensorOnlineLabel");

  async function refreshSensorStatus() {
    try {
      const response = await fetch("/sensor-status");
      if (!response.ok) throw new Error(`Sensor status request failed (${response.status}).`);
      const status = await response.json();
      sensorLed.classList.toggle("sensor-online", status.allOnline);
      sensorOnlineLabel.textContent = `${status.onlineCount}/${status.totalCount} online`;
      sensorLed.title = status.allOnline
        ? "All sensor scripts have sent a recent reading."
        : "Waiting for all sensor scripts to send a reading.";
    } catch (error) {
      sensorLed.classList.remove("sensor-online");
      sensorOnlineLabel.textContent = "Status unavailable";
      sensorLed.title = error.message;
    }
  }

  nodes.forEach((node) => {
    node.addEventListener("click", () => {
      const component = architectureComponents[node.dataset.node];
      if (!component) return;

      nodes.forEach((item) => {
        const selected = item === node;
        item.classList.toggle("selected", selected);
        item.setAttribute("aria-pressed", String(selected));
      });
      title.textContent = component.title;
      description.textContent = component.description;
      badge.textContent = component.type;
      responsibilities.replaceChildren(...component.responsibilities.map((text) => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }));
    });
  });

  refreshSensorStatus();
  setInterval(refreshSensorStatus, 3000);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function setupBlockchainExplorer() {
  const rowsElement = document.getElementById("recordRows");
  const messageElement = document.getElementById("explorerMessage");
  const searchElement = document.getElementById("recordSearch");
  const pageLabel = document.getElementById("recordPageLabel");
  const previousButton = document.getElementById("previousPage");
  const nextButton = document.getElementById("nextPage");
  const verifyAllButton = document.getElementById("verifyAll");
  const dialog = document.getElementById("recordDialog");
  const detailsElement = document.getElementById("recordDetails");
  const records = [];
  const verification = new Map();
  const pageSize = 10;
  let page = 0;
  let deviceFilter = "all";
  let statusFilter = "all";

  function getFilteredRecords() {
    const query = searchElement.value.trim().toLowerCase();
    return records.filter((record) => {
      const matchesDevice = deviceFilter === "all" || record.deviceId.toLowerCase().includes(deviceFilter);
      const matchesQuery = !query || [
        record.index,
        record.deviceId,
        record.sensorData,
        record.dataHash
      ].some((value) => String(value).toLowerCase().includes(query));
      const checked = verification.get(record.index);
      const matchesStatus = statusFilter === "all"
        || (statusFilter === "verified" && checked === true)
        || (statusFilter === "unchecked" && checked === undefined);
      return matchesDevice && matchesQuery && matchesStatus;
    });
  }

  function renderRecords() {
    const filteredRecords = getFilteredRecords();
    const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
    page = Math.min(page, pageCount - 1);
    const pageRecords = filteredRecords.slice(page * pageSize, (page + 1) * pageSize);

    if (!pageRecords.length) {
      rowsElement.innerHTML = `<tr><td colspan="6" class="muted">No records match these filters.</td></tr>`;
    } else {
      rowsElement.innerHTML = pageRecords.map((record) => {
        const checked = verification.get(record.index);
        const verifyLabel = checked === undefined
          ? "Not checked"
          : checked ? "Format valid" : "Invalid format";
        const statusClass = checked === true ? "status-valid" : checked === false ? "status-invalid" : "status-unchecked";
        const digest = escapeHtml(record.dataHash);
        return `<tr>
          <td>#${record.index + 1}</td>
          <td>${escapeHtml(new Date(record.timestamp * 1000).toLocaleString())}</td>
          <td><span class="device-name">${escapeHtml(record.deviceId)}</span><span class="record-value">${escapeHtml(record.sensorData)}</span></td>
          <td><code class="digest" title="${digest}">${digest}</code></td>
          <td><span class="verification-state ${statusClass}">${verifyLabel}</span></td>
          <td class="action-cell"><button class="page-button compact-button" type="button" data-action="verify" data-index="${record.index}">Verify</button><button class="page-button compact-button" type="button" data-action="details" data-index="${record.index}">Details</button></td>
        </tr>`;
      }).join("");
    }

    pageLabel.textContent = `Page ${page + 1} of ${pageCount} · ${filteredRecords.length} records`;
    previousButton.disabled = page === 0;
    nextButton.disabled = page >= pageCount - 1;
  }

  function verifyRecord(record) {
    const isDigestFormatValid = /^[\da-f]{64}$/i.test(record.dataHash);
    verification.set(record.index, isDigestFormatValid);
  }

  rowsElement.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const index = Number(button.dataset.index);
    const record = records.find((item) => item.index === index);
    if (!record) return;

    if (button.dataset.action === "verify") {
      verifyRecord(record);
      messageElement.textContent = "The stored digest format was checked. This does not compare the hash with the original payload.";
      renderRecords();
    } else {
      detailsElement.textContent = JSON.stringify({
        record: index + 1,
        deviceId: record.deviceId,
        sensorData: record.sensorData,
        timestamp: new Date(record.timestamp * 1000).toISOString(),
        sha256: record.dataHash,
        verification: "Digest format check only; original payload is not stored on-chain."
      }, null, 2);
      dialog.showModal();
    }
  });

  document.getElementById("closeRecordDialog").addEventListener("click", () => dialog.close());
  searchElement.addEventListener("input", () => {
    page = 0;
    renderRecords();
  });
  document.querySelectorAll("[data-record-device]").forEach((button) => {
    button.addEventListener("click", () => {
      deviceFilter = button.dataset.recordDevice;
      document.querySelectorAll("[data-record-device]").forEach((item) => item.classList.toggle("selected", item === button));
      page = 0;
      renderRecords();
    });
  });
  document.querySelectorAll("[data-record-status]").forEach((button) => {
    button.addEventListener("click", () => {
      statusFilter = button.dataset.recordStatus;
      document.querySelectorAll("[data-record-status]").forEach((item) => item.classList.toggle("selected", item === button));
      page = 0;
      renderRecords();
    });
  });
  previousButton.addEventListener("click", () => {
    page -= 1;
    renderRecords();
  });
  nextButton.addEventListener("click", () => {
    page += 1;
    renderRecords();
  });
  verifyAllButton.addEventListener("click", () => {
    records.forEach(verifyRecord);
    messageElement.textContent = `Digest format checked for ${records.length} records. This does not compare hashes with the original payloads.`;
    renderRecords();
  });

  async function loadRecords() {
    try {
      const infoResponse = await fetch("/contract-ui.json");
      if (!infoResponse.ok) throw new Error(`Contract info request failed (${infoResponse.status}).`);
      const info = await infoResponse.json();
      if (info.error) throw new Error(info.error);

      const provider = new ethers.providers.JsonRpcProvider("/rpc");
      const contract = new ethers.Contract(info.address, info.abi, provider);
      const count = (await contract.getCount()).toNumber();
      const firstIndex = Math.max(0, count - 100);
      for (let index = count - 1; index >= firstIndex; index -= 1) {
        const record = await contract.getRecord(index);
        records.push({
          index,
          deviceId: record[0],
          sensorData: record[1].toString(),
          dataHash: record[2],
          timestamp: record[3].toNumber()
        });
      }

      messageElement.textContent = `${records.length} most recent on-chain records loaded.`;
      renderRecords();
    } catch (error) {
      messageElement.textContent = `Could not load blockchain records: ${error.message}`;
      rowsElement.innerHTML = `<tr><td colspan="6" class="muted">Check that the local Hardhat node is running and the contract has been deployed.</td></tr>`;
      pageLabel.textContent = "Records unavailable";
    }
  }

  renderRecords();
  loadRecords();
}

const currentPage = document.body.dataset.page;
if (currentPage === "activity-history") setupActivityHistory();
if (currentPage === "blockchain-explorer") setupBlockchainExplorer();
if (currentPage === "system-architecture") setupArchitecture();
