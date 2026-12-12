@echo off
cd /d "%~dp0\.."
echo === CAREPATH diagnostics ===
where python
python --version
where node
node --version
where npm
npm --version
if exist backend\.venv\Scripts\python.exe (backend\.venv\Scripts\python.exe -c "import fastapi,sqlalchemy,uvicorn; print('Backend dependencies: OK')") else echo Backend virtual environment missing.
if exist frontend\node_modules\vite\bin\vite.js (echo Vite dependency: OK) else echo Vite missing. Run START-CAREPATH.bat.
echo === end diagnostics ===
pause
