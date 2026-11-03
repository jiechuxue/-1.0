@echo off
chcp 65001 >nul
cd /d %~dp0
echo ============================================
echo  shop-admin-server backend starting...
echo ============================================
if not exist node_modules (
  echo node_modules not found, running npm install ...
  call npm install --registry=https://registry.npmmirror.com
  if errorlevel 1 (
    echo npm install FAILED. Check network / node version.
    pause
    exit /b 1
  )
)
if not exist dist\main.js (
  echo dist not found, running build ...
  call npm run build
)
echo starting: node dist/main.js  (port 3000, close this window = stop backend)
call npm run start:prod
pause
