<#
.SYNOPSIS
  Power down the L5d workers container app in Azure Container Apps.

.DESCRIPTION
  Deactivates all active revisions of the L5d workers container app so no
  worker instances run. Jobs queued in Azure Service Bus are preserved and
  will be picked up once a revision is reactivated (see power-up-l5d.ps1).

  Use during local testing, upstream validation, or as part of the Emergency
  Deactivation Policy documented in versioning.md.

.PARAMETER AppName
  Container app name. Default: l5d-workers.

.PARAMETER ResourceGroup
  Azure resource group. Default: RG_24indoor_AI.

.EXAMPLE
  .\power-down-l5d.ps1
  .\power-down-l5d.ps1 -AppName l5d-workers -ResourceGroup RG_24indoor_AI
#>
[CmdletBinding()]
param(
    [string] $AppName = 'l5d-workers',
    [string] $ResourceGroup = 'RG_24indoor_AI'
)

$ErrorActionPreference = 'Stop'

Write-Host "`n=== Power Down L5d Workers ===" -ForegroundColor Cyan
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
    $active = $revisions | Where-Object { $_.properties.active -eq $true }

    if (-not $active -or $active.Count -eq 0) {
        Write-Host "No active revisions found. L5d is already powered down." -ForegroundColor Yellow
        exit 0
    }

    foreach ($rev in $active) {
        $revName = $rev.name
        Write-Host "Deactivating revision: $revName ..." -ForegroundColor Yellow
        az containerapp revision deactivate `
            --name $AppName `
            --resource-group $ResourceGroup `
            --revision $revName | Out-Null

        if ($LASTEXITCODE -eq 0) {
            Write-Host "  Deactivated: $revName" -ForegroundColor Green
        } else {
            Write-Host "  Failed to deactivate: $revName" -ForegroundColor Red
        }
    }

    Write-Host "`nL5d workers powered down. Queued jobs will wait until reactivation." -ForegroundColor Green
    Write-Host "To bring L5d back: .\power-up-l5d.ps1`n" -ForegroundColor DarkGray
}
catch {
    Write-Host "Error: $_" -ForegroundColor Red
    exit 1
}
