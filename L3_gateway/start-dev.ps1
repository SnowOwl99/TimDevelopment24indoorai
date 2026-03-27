# PowerShell script to start L3 Gateway dev server
# This bypasses npx path resolution issues with ampersands in paths

$ErrorActionPreference = "Stop"

# Get the script directory
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

# Check if node_modules exists
if (-not (Test-Path "node_modules\tsx")) {
    Write-Host "Installing dependencies..."
    npm install
}

# Get the full path to tsx
$tsxPath = Resolve-Path "node_modules\tsx\dist\cli.mjs"

Write-Host "Starting L3 Gateway server..."
Write-Host "Using tsx at: $tsxPath"
Write-Host ""

# Run tsx directly with node
node "$tsxPath" watch src/main.ts

