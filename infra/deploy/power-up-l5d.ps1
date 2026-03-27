<#
.SYNOPSIS
  Power up the L5d workers container app in Azure Container Apps.

.DESCRIPTION
  Reactivates the most recent revision of the L5d workers container app so
  worker instances start running again. Any jobs queued in Azure Service Bus
  while L5d was powered down will be picked up automatically.

  Counterpart to power-down-l5d.ps1.

.PARAMETER AppName
  Container app name. Default: l5d-workers.

.PARAMETER ResourceGroup
  Azure resource group. Default: RG_24indoor_AI.

.PARAMETER Revision
  Specific revision name to activate. If omitted, the most recently created
  revision is activated.

.EXAMPLE
  .\power-up-l5d.ps1
  .\power-up-l5d.ps1 -Revision l5d-workers--0000019
#>
[CmdletBinding()]
param(
    [string] $AppName = 'l5d-workers',
    [string] $ResourceGroup = 'RG_24indoor_AI',
    [string] $Revision = ''
)

$ErrorActionPreference = 'Stop'

Write-Host "`n=== Power Up L5d Workers ===" -ForegroundColor Cyan
Write-Host "App:            $AppName" -ForegroundColor Cyan
Write-Host "Resource Group: $ResourceGroup`n" -ForegroundColor Cyan

try {
    $revisionsJson = az containerapp revision list `
        --name $AppName `
        --resource-group $ResourceGroup `
        -o json 2>&1

    if ($LASTEXITCODE -ne 0) {
        Write-Host "Failed to list revisions. Is 'az' logged in and is the app name correct?" -ForegroundColor Red
        Write-Host $revisionsJson -ForegroundColor Red
        exit 1
    }

    $revisions = $revisionsJson | ConvertFrom-Json

    # Check if there's already an active revision
    $active = $revisions | Where-Object { $_.properties.active -eq $true }
    if ($active -and $active.Count -gt 0) {
        $activeNames = ($active | ForEach-Object { $_.name }) -join ', '
        Write-Host "L5d is already running. Active revision(s): $activeNames" -ForegroundColor Yellow
        exit 0
    }

    # Determine which revision to activate
    if ($Revision) {
        $targetRevision = $Revision
    } else {
        # Pick the most recently created revision
        $sorted = $revisions | Sort-Object { $_.properties.createdTime } -Descending
        if (-not $sorted -or $sorted.Count -eq 0) {
            Write-Host "No revisions found for $AppName. Deploy a new image first." -ForegroundColor Red
            exit 1
        }
        $targetRevision = $sorted[0].name
    }

    Write-Host "Activating revision: $targetRevision ..." -ForegroundColor Yellow
    az containerapp revision activate `
        --name $AppName `
        --resource-group $ResourceGroup `
        --revision $targetRevision | Out-Null

    if ($LASTEXITCODE -eq 0) {
        Write-Host "  Activated: $targetRevision" -ForegroundColor Green
    } else {
        Write-Host "  Failed to activate: $targetRevision" -ForegroundColor Red
        exit 1
    }

    Write-Host "`nL5d workers powered up. Queued jobs will now be consumed." -ForegroundColor Green
}
catch {
    Write-Host "Error: $_" -ForegroundColor Red
    exit 1
}
