# PowerShell script to start Next.js dev server
# Handles paths with special characters (ampersands)

$scriptPath = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptPath

# Use node directly to avoid path resolution issues
$nextPath = Join-Path $scriptPath "node_modules\.bin\next.cmd"
if (Test-Path $nextPath) {
    & $nextPath dev
} else {
    Write-Host "Next.js not found. Run 'npm install' first."
    exit 1
}

