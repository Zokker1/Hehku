@echo off
REM HEHKU - Garden of Silence :: production build + preview launcher
REM Double-click -> builds the production bundle (dist) and serves it locally.
setlocal
cd /d "%~dp0"
title HEHKU - preview (production build)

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

echo [HEHKU] Building production bundle...
call npm run build
if errorlevel 1 (
  echo [HEHKU] Build failed. Check the errors above.
  pause
  exit /b 1
)

echo [HEHKU] Opening preview at http://localhost:4173 ...
call npm run preview -- --open --port 4173 --strictPort
pause
