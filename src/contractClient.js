const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const DEFAULT_HARDHAT_MNEMONIC =
  "test test test test test test test test test test test junk";

// ---- Load Contract Configuration ----
function loadContractInfo() {
  const infoPath = path.join(
    __dirname,
    "..",
    "config",
    "contractInfo.json"
  );

  if (!fs.existsSync(infoPath)) {
    throw new Error("contractInfo.json not found");
  }

  return JSON.parse(fs.readFileSync(infoPath, "utf8"));
}

// ---- Load Smart Contract ABI ----
function loadAbi(abiJsonPath) {
  const p = path.join(__dirname, "..", abiJsonPath);

  if (!fs.existsSync(p)) {
    throw new Error("Contract ABI file not found: " + p);
  }

  const artifact = JSON.parse(fs.readFileSync(p, "utf8"));

  if (!artifact.abi) {
    throw new Error("Invalid contract artifact: ABI not found");
  }

  return artifact.abi;
}

// ---- Initialize Blockchain Connection ----
function getEnergyContract() {
  const { address, abiPath, networkUrl } = loadContractInfo();

  // Validate configuration
  if (!address || !abiPath || !networkUrl) {
    throw new Error("Missing contract configuration");
  }

  // Validate contract address
  if (!ethers.utils.isAddress(address)) {
    throw new Error("Invalid contract address: " + address);
  }

  // Load ABI
  const abi = loadAbi(abiPath);

  // Initialize provider (Ethers.js v5)
  const provider = new ethers.providers.JsonRpcProvider(networkUrl);

  // Initialize wallet
  const wallet = ethers.Wallet
    .fromMnemonic(DEFAULT_HARDHAT_MNEMONIC)
    .connect(provider);

  // Initialize smart contract
  const contract = new ethers.Contract(
    address,
    abi,
    wallet
  );

  // Validate storeData function
  const storeDataFunction =
    contract.interface.getFunction("storeData");

  const expectedTypes = ["string", "uint256", "string"];

  const actualTypes = storeDataFunction.inputs.map(
    (input) => input.type
  );

  if (
    JSON.stringify(actualTypes) !==
    JSON.stringify(expectedTypes)
  ) {
    throw new Error(
      "Incorrect storeData ABI. Expected: string, uint256, string. Got: " +
      actualTypes.join(", ")
    );
  }

  // Log connection information
  console.log("====================================");
  console.log("✅ Blockchain configuration loaded");
  console.log("📌 Contract address:", contract.address);
  console.log("👛 Wallet address:", wallet.address);
  console.log("🌐 RPC URL:", networkUrl);
  console.log("📋 storeData ABI:", actualTypes);
  console.log("====================================");

  return {
    contract,
    provider,
    wallet
  };
}

async function getCount() {
  const contract = getContract();
  const count = await contract.getCount();

  return count.toNumber();
}

// ---- Verify Blockchain Connection ----
async function testBlockchainConnection() {
  const { contract, provider, wallet } = getEnergyContract();

  try {
    const network = await provider.getNetwork();

    console.log("✅ Blockchain connected successfully");
    console.log("🌐 Network:", network.name);
    console.log("🔗 Chain ID:", network.chainId);
    console.log("👛 Wallet:", wallet.address);
    console.log("📌 Contract:", contract.address);

    // Check whether contract is deployed
    const code = await provider.getCode(contract.address);

    if (code === "0x") {
      throw new Error(
        "No smart contract deployed at: " + contract.address
      );
    }

    console.log("✅ Smart contract deployment verified");

    // Check total stored records
    const count = await contract.getCount();

    console.log(
      "📊 Total stored records:",
      count.toString()
    );

    return true;

  } catch (error) {
    console.error(
      "❌ Blockchain connection test failed:",
      error.message
    );

    throw error;
  }
}

module.exports = {
  getEnergyContract,
  getCount,
  testBlockchainConnection
};