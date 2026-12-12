@echo off
setlocal
cd /d "%~dp0"
echo ======================================================
echo  CAREPATH 2.2 - FIRST RUN / STARTUP
echo ======================================================
where python >nul 2>nul || (echo Python 3.10+ is required. Install Python and retry.& pause & exit /b 1)
where node >nul 2>nul || (echo Node.js 18+ is required. Install Node.js and retry.& pause & exit /b 1)
where npm >nul 2>nul || (echo npm was not found. Reinstall Node.js with npm included.& pause & exit /b 1)
echo Python:
python --version
echo Node.js:
node --version
echo npm:
npm --version
if not exist "backend\.venv\Scripts\python.exe" (
  echo [1/4] Creating backend virtual environment...
  python -m venv backend\.venv || (echo Could not create Python environment.& pause & exit /b 1)
)
if not exist "backend\.env" (
  copy "backend\.env.example" "backend\.env" >nul
  echo Created backend\.env. Edit it to add your Groq API key if desired.
)
if not exist "frontend\node_modules\vite\bin\vite.js" (
  echo [2/4] Installing frontend packages. This needs internet on first run...
  pushd frontend
  call npm install --no-audit --no-fund
  if errorlevel 1 (popd & echo Frontend package installation failed. Check internet/proxy and rerun this file.& pause & exit /b 1)
  popd
)
if not exist "backend\.venv\Lib\site-packages\fastapi" (
  echo [3/4] Installing backend packages...
  call backend\.venv\Scripts\python.exe -m pip install --upgrade pip
  call backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
  if errorlevel 1 (echo Backend package installation failed.& pause & exit /b 1)
)
echo [4/4] Starting API and frontend in separate windows...
start "CAREPATH API" "%~dp0scripts\run-backend.bat"
timeout /t 3 /nobreak >nul
start "CAREPATH WEB" "%~dp0scripts\run-frontend.bat"
timeout /t 3 /nobreak >nul
start "" http://127.0.0.1:5173
echo CAREPATH is starting. Keep both terminal windows open.
echo API docs: http://127.0.0.1:8000/docs
echo Frontend: http://127.0.0.1:5173
pause
