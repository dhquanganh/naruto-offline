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
rem Giong play.bat: danh sach thu vien thay doi sau git pull thi cai lai.
node -e "const f=require('fs');process.exit(f.readFileSync('package-lock.json').equals(f.readFileSync('node_modules/.installed-lock'))?0:1)" >nul 2>nul
if not errorlevel 1 goto run
echo Dang cai thu vien...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
  echo Khong cai duoc thu vien. Hay kiem tra mang roi chay lai.
  pause
  exit /b 1
)
copy /y package-lock.json node_modules\.installed-lock >nul

:run
node --disable-warning=ExperimentalWarning scripts\admin.js
if errorlevel 1 (
  pause
  exit /b 1
)
timeout /t 5 >nul
