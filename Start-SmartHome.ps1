$ErrorActionPreference = "Stop"

$root = $PSScriptRoot

Set-Location $root

$Host.UI.RawUI.WindowTitle = "SmartHome Digital Twin Launcher"

Clear-Host

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "      SMARTHOME DIGITAL TWIN" -ForegroundColor Cyan
Write-Host "       SMART HOME AUTOMATION" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

function Test-Port {
    param([int]$port)

    return [bool](Get-NetTCPConnection `
        -LocalPort $port `
        -State Listen `
        -ErrorAction SilentlyContinue)
}

function Wait-Port {
    param([int]$port)

    for ($i = 0; $i -lt 30; $i++) {
        if (Test-Port $port) {
            return
        }

        Start-Sleep -Seconds 1
    }

    throw "Service on port $port failed to start"
}

function Start-ServiceWindow {
    param(
        [string]$title,
        [string]$directory,
        [string]$command
    )

    $escapedDirectory = $directory.Replace("'", "''")

    $script = "`$Host.UI.RawUI.WindowTitle = '$title'; Set-Location '$escapedDirectory'; $command"

    $encoded = [Convert]::ToBase64String(
        [Text.Encoding]::Unicode.GetBytes($script)
    )

    Start-Process powershell.exe -ArgumentList @(
        "-NoExit",
        "-EncodedCommand",
        $encoded
    )
}

if (!(Test-Path "$root/server/node_modules")) {
    throw "Server dependencies missing"
}

if (!(Test-Path "$root/client/node_modules")) {
    throw "Client dependencies missing"
}

Write-Host "`n[1/4] MQTT BROKER" -ForegroundColor Yellow

if (!(Test-Port 1883)) {
    Start-ServiceWindow `
        "SmartHome MQTT Broker" `
        "$root/server" `
        "npm run broker"

    Wait-Port 1883
}

Write-Host "MQTT Broker Port: READY" -ForegroundColor Green

Write-Host "`n[2/4] BACKEND SERVER" -ForegroundColor Yellow

if (!(Test-Port 5000)) {
    Start-ServiceWindow `
        "SmartHome Backend" `
        "$root/server" `
        "npm run dev"

    Wait-Port 5000
}

$api = "http://127.0.0.1:5000/api"

$health = Invoke-RestMethod "$api/health" -TimeoutSec 10

if ($health.service -ne "SmartHome Digital Twin") {
    throw "Port 5000 belongs to another application"
}

Write-Host "Backend API: READY" -ForegroundColor Green

Write-Host "`n[3/4] VIRTUAL ESP32" -ForegroundColor Yellow

Start-Sleep -Seconds 4

$health = Invoke-RestMethod "$api/health"

if (!$health.deviceOnline) {

    $virtualProcess = Get-CimInstance Win32_Process |
        Where-Object {
            $_.Name -eq "node.exe" -and
            $_.CommandLine -match "iot[\\/]virtual-device\.js"
        }

    if (!$virtualProcess) {
        Start-ServiceWindow `
            "SmartHome Virtual ESP32" `
            "$root/server" `
            "npm run virtual"
    }
}

$ready = $false

for ($i = 0; $i -lt 30; $i++) {

    $health = Invoke-RestMethod "$api/health"

    if ($health.deviceOnline -and $health.brokerConnected) {
        $ready = $true
        break
    }

    Start-Sleep -Seconds 1
}

if (!$ready) {
    throw "Virtual ESP32 or MQTT connection unavailable"
}

Write-Host "Virtual ESP32: ONLINE" -ForegroundColor Green

Write-Host "`n[4/4] FRONTEND DASHBOARD" -ForegroundColor Yellow

if (!(Test-Port 5173)) {
    Start-ServiceWindow `
        "SmartHome Frontend" `
        "$root/client" `
        "npm run dev"

    Wait-Port 5173
}

$database = Invoke-RestMethod "$api/database/status"

if (!$database.connected) {
    throw "SQLite database unavailable"
}

Write-Host "Frontend Port: READY" -ForegroundColor Green
Write-Host "SQLite Database: CONNECTED" -ForegroundColor Green

Write-Host "`n========================================" -ForegroundColor Green
Write-Host "      SMARTHOME SYSTEM ONLINE" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host "Dashboard: http://127.0.0.1:5173/"
Write-Host "Backend:   http://127.0.0.1:5000"
Write-Host "MQTT:      127.0.0.1:1883"
Write-Host "Database:  SQLite"
Write-Host "Mode:      Virtual IoT Simulation"
Write-Host "========================================"

Start-Process "http://127.0.0.1:5173/"

Read-Host "Press Enter to close this launcher"
