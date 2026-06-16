@echo off
echo ========================================================
echo               STARTING NEURA WEB INTERFACE
echo ========================================================
cd web

if not exist "node_modules" (
    echo [INFO] node_modules not found. Installing packages...
    call npm install
)

echo Starting Next.js Dev Server...
echo Opening web interface...
start http://localhost:3000
call npm run dev

pause
