@echo off
rem Bam dup de dong goi game thanh mot thu muc choi duoc tren may khac. Phan xu ly nam trong scripts\pack.js
setlocal
title Dong goi Naruto Offline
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
node --disable-warning=ExperimentalWarning scripts\pack.js
pause
