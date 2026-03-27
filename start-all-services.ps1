#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Start all 24Indoor.AI services in the correct order.

.DESCRIPTION
    Starts L6, L4b, L4a, L3, L2, L5e, and L5d services in separate terminal windows.
    Services are started in dependency order to ensure proper initialization.
#>

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Starting 24Indoor.AI Services" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Function to start a service in a new window
function Start-ServiceWindow {
    param(
        [string]$ServiceName,
        [string]$WorkingDir,
        [string]$Command,
        [int]$DelaySeconds = 2
    )
    
    Write-Host "Starting $ServiceName..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$WorkingDir'; Write-Host 'Starting $ServiceName...' -ForegroundColor Green; $Command"
    Start-Sleep -Seconds $DelaySeconds
}

# Start services in dependency order

# 1. L6 Aggregator API (no dependencies, upstream DB only)
Write-Host "1. Starting L6 Aggregator API..." -ForegroundColor Cyan
Start-ServiceWindow `
    -ServiceName "L6 Aggregator API" `
    -WorkingDir "$projectRoot\L6_aggregator_api" `
    -Command "Get-Content '..\env\dev\aggregator-api.env' | ForEach-Object { if (`$_ -match '^[^#]' -and `$_ -match '=') { `$parts = `$_ -split '=', 2; [System.Environment]::SetEnvironmentVariable(`$parts[0].Trim(), `$parts[1].Trim(), 'Process') } }; `$env:L6_DEBUG = 'true'; & '.venv\Scripts\uvicorn' app.main:app --host 0.0.0.0 --port 5002 --reload" `
    -DelaySeconds 3

# 2. L4b Data Access (depends on L6)
Write-Host "2. Starting L4b Data Access..." -ForegroundColor Cyan
Start-ServiceWindow `
    -ServiceName "L4b Data Access" `
    -WorkingDir "$projectRoot\L4_services\L4b_data_access" `
    -Command "& '.venv\Scripts\python' -m uvicorn app.main:app --host 0.0.0.0 --port 8002 --reload"

# 3. L4a App Services (depends on L4b)
Write-Host "3. Starting L4a App Services..." -ForegroundColor Cyan
Start-ServiceWindow `
    -ServiceName "L4a App Services" `
    -WorkingDir "$projectRoot\L4_services\L4a_app_services" `
    -Command "& '.venv\Scripts\python' -m uvicorn app.main:app --host 0.0.0.0 --port 8010 --reload"

# 4. L3 Gateway (depends on L4a)
Write-Host "4. Starting L3 Gateway..." -ForegroundColor Cyan
Start-ServiceWindow `
    -ServiceName "L3 Gateway" `
    -WorkingDir "$projectRoot\L3_gateway" `
    -Command "npm run dev"

# 5. L2 Frontend (depends on L3)
Write-Host "5. Starting L2 Frontend..." -ForegroundColor Cyan
Start-ServiceWindow `
    -ServiceName "L2 Frontend" `
    -WorkingDir "$projectRoot\L2_frontend" `
    -Command "npm run dev"

# 6. L5e Scheduler (depends on L4a, L5a, L5c)
Write-Host "6. Starting L5e Scheduler..." -ForegroundColor Cyan
Start-ServiceWindow `
    -ServiceName "L5e Scheduler" `
    -WorkingDir "$projectRoot\L5_runtime\L5e_scheduler" `
    -Command "& '.venv\Scripts\python' run_scheduler.py"

# 7. L5d Workers — skipped (requires Azure Service Bus connection)
# Start-ServiceWindow `
#     -ServiceName "L5d Workers" `
#     -WorkingDir "$projectRoot\L5_runtime\L5d_workers" `
#     -Command "& '.venv\Scripts\python' run_worker.py"

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "All services started! (L5d Workers excluded)" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Service URLs:" -ForegroundColor Cyan
Write-Host "  L2 Frontend:    http://localhost:3000" -ForegroundColor White
Write-Host "  L3 Gateway:     http://localhost:3001" -ForegroundColor White
Write-Host "  L4a App:        http://localhost:8010" -ForegroundColor White
Write-Host "  L4b Data:       http://localhost:8002" -ForegroundColor White
Write-Host "  L4c Audit:      http://localhost:8001" -ForegroundColor White
Write-Host "  L6 Aggregator:  http://localhost:5002 (docs: http://localhost:5002/docs)" -ForegroundColor White
Write-Host ""
Write-Host "Press Ctrl+C in each window to stop the services." -ForegroundColor Yellow

