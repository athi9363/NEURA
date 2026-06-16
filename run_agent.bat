@echo off
echo ========================================================
echo               STARTING NEURA AGENT WORKER
echo ========================================================
cd NEURA

if not exist "venv\Scripts\activate.bat" (
    echo [ERROR] Virtual environment 'venv' not found in NEURA directory!
    echo Please run setup first.
    pause
    exit /b
)

echo Activating virtual environment...
call venv\Scripts\activate.bat

echo Starting agent in development mode...
python agent.py dev

pause
