@echo off
rem Bam dup de mo trang quan ly tai khoan trong trinh duyet. Phan xu ly nam trong scripts\admin.js
setlocal
title Quan ly Naruto Offline
cd /d "%~dp0"

if not exist node_modules (
  echo Hay chay play.bat mot lan truoc de cai dat.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning scripts\admin.js
if errorlevel 1 (
  pause
  exit /b 1
)
timeout /t 5 >nul
