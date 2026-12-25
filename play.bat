@echo off
rem Bam dup de choi: mo server roi mo client rieng. Phan xu ly nam trong scripts\play.js
setlocal
title Naruto Offline
cd /d "%~dp0"

node -v >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js. Hay tai ban LTS tai https://nodejs.org roi chay lai file nay.
  start "" https://nodejs.org
  pause
  exit /b 1
)

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a*100+b<2213?1:0)"
if errorlevel 1 (
  echo Node.js qua cu, can ban 22.13 tro len. Hay tai ban LTS tai https://nodejs.org
  pause
  exit /b 1
)

rem Chi cai thu vien o lan dau, hoac khi danh sach thu vien thay doi sau git pull.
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
node --disable-warning=ExperimentalWarning scripts\play.js
if errorlevel 1 pause
