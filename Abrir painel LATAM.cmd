@echo off
setlocal
cd /d "%~dp0"
node operacao\abrir.mjs
if errorlevel 1 (
  echo Nao foi possivel iniciar o painel LATAM. Confira o Node.js e a porta 4177.
  pause
  exit /b 1
)
start "" "http://127.0.0.1:4177/operacao"
endlocal
