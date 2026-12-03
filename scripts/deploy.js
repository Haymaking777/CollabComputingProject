const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const EnergyData = await hre.ethers.getContractFactory("EnergyData");
  const energyData = await EnergyData.deploy();

  // Wait until deployment is completed (Ethers v5)
  await energyData.deployed();

  const addr = energyData.address;

  console.log("EnergyData deployed to:", addr);

  // Path to config/contractinfo.json
  const contractInfoPath = path.join(
    __dirname,
    "..",
    "config",
    "contractinfo.json"
  );

  // Read existing contract information
  const contractInfo = JSON.parse(
    fs.readFileSync(contractInfoPath, "utf8")
  );

  // Update contract address
  contractInfo.address = addr;

  // Save updated contract information
  fs.writeFileSync(
    contractInfoPath,
    JSON.stringify(contractInfo, null, 2)
  );

  console.log("Contract address updated in config/contractinfo.json");
}

main().catch((error) => {
  console.error("Deploy failed:", error);
  process.exitCode = 1;
});