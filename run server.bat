@echo off
cd /d "%~dp0"

echo Starting server...
start "server.js" cmd /k "node server.js"
