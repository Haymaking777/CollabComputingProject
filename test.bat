@echo off
cd /d "%~dp0"

echo 1. Starting Hardhat Node...
start "Hardhat Node" cmd /k "npx hardhat node"

echo Waiting 5 seconds for Hardhat Node to initialize...
timeout /t 5 /nobreak > nul

echo 2. Deploying Smart Contracts...
start "Deploy Contracts" cmd /c "npx hardhat run scripts/deploy.js --network localhost"

echo Waiting 5 seconds for deployment to finish...
timeout /t 5 /nobreak > nul

echo 3. Starting Heat Sensor...
start "Heat Sensor" cmd /k "node src/heatsensor.js"

timeout /t 2 /nobreak > nul
echo 4. Starting Light Sensor
start "Light Sensor" cmd /k "node src/lightSensor.js"

timeout /t 1 /nobreak > nul

echo 5. Starting Moisture Sensor
start "Moisture Sensor" cmd /k "node src/moisturesensor.js"

echo 6. Starting Processor...
start " Processor" cmd /k "node src/processor.js"

echo Starting server...
start "server.js" cmd /k "node server.js"

echo Start testStore
start "testStore.js" cmd /k "npx hardhat run scripts/testStore.js --network localhost"