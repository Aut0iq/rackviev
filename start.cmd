@echo off
setlocal
cd /d "%~dp0"
node -e "if (parseInt(process.versions.node) < 24) process.exit(1); require('node:sqlite')" >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS or later from https://nodejs.org/
  pause
  exit /b 1
)
node server.cjs
if errorlevel 1 pause
