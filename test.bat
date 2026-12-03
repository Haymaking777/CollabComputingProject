@echo off
cd /d "%~dp0"

echo 1. Starting Hardhat Node...
start "Hardhat Node" cmd /k "npx hardhat node"

echo Waiting 5 seconds for Hardhat Node to initialize...
timeout /t 5 /nobreak > nul

echo 2. Deploying Smart Contracts...
start "Deploy Contracts" cmd /k "npx hardhat run scripts/deploy.js --network localhost"

echo Waiting 5 seconds for deployment to finish...
timeout /t 5 /nobreak > nul

echo 3. Starting Heat Sensor...
start "Heat Sensor" cmd /k "node src/heatsensor.js"

echo 4. Starting Heat Processor...
start "Heat Processor" cmd /k "node src/heatprocessor.js"

start "server.js" cmd /k "node server.js"