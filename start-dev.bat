@echo off
REM HEHKU - Garden of Silence :: dev server launcher
REM Double-click -> installs dependencies if needed, starts the dev server, and opens the browser.
setlocal
cd /d "%~dp0"
title HEHKU - dev server

where node >nul 2>nul
if errorlevel 1 (
  echo [HEHKU] Node.js not found. Install Node 20.19+ or 22.12+ LTS: https://nodejs.org/
  pause
  exit /b 1
)

node scripts/check-node.mjs
if errorlevel 1 (
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [HEHKU] Installing dependencies for the first time, please wait...
  call npm ci
  if errorlevel 1 (
    echo [HEHKU] npm ci failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo [HEHKU] Starting dev server... browser will open at http://localhost:5173
call npm run dev -- --open --port 5173 --strictPort
pause
