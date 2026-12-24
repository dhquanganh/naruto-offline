@echo off
rem Bam dup de cho nhan vat cua tai khoan "admin" du moi ninja. Tai khoan khac: full-ninja.bat ten
setlocal
title Full ninja
cd /d "%~dp0"
set "TEN=%~1"
if "%TEN%"=="" set "TEN=admin"
node --disable-warning=ExperimentalWarning scripts\user.js full-ninja "%TEN%"
pause
