$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
Set-Location $Root

$VenvPython = Join-Path $Root ".venv\Scripts\python.exe"
$ApiProcess = $null
$FrontendProcess = $null
$ApiStdout = Join-Path $Root "logs\api_stdout.log"
$ApiStderr = Join-Path $Root "logs\api_stderr.log"
New-Item -ItemType Directory -Force -Path (Join-Path $Root "logs") | Out-Null

Write-Host "`n=== AEGIS ENTERPRISE | REACT EDITION ===" -ForegroundColor Cyan

try {
    if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
        throw "Python 3.10+ is required and must be available in PATH."
    }
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        throw "Node.js LTS and npm are required. Install Node.js, restart PowerShell, and retry."
    }

    Write-Host "`n[1/6] Preparing Python environment..." -ForegroundColor Yellow
    if (-not (Test-Path $VenvPython)) {
        python -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw "Python virtual environment creation failed." }
    }

    & $VenvPython -m ensurepip --upgrade
    if ($LASTEXITCODE -ne 0) { throw "pip repair failed. Close Python processes, delete .venv and retry." }

    Write-Host "`n[2/6] Installing backend dependencies..." -ForegroundColor Yellow
    & $VenvPython -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw "Backend dependency installation failed." }

    Write-Host "`n[3/6] Installing React dependencies..." -ForegroundColor Yellow
    $FrontendDir = Join-Path $Root "frontend"
    if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
        Push-Location $FrontendDir
        try {
            npm install
            if ($LASTEXITCODE -ne 0) { throw "React dependency installation failed." }
        }
        finally {
            Pop-Location
        }
    }
    else {
        Write-Host "React dependencies already installed."
    }

    Write-Host "`n[4/6] Training predictive models..." -ForegroundColor Yellow
    & $VenvPython -m backend.train
    if ($LASTEXITCODE -ne 0) { throw "Model training failed. Dashboard will not start." }

    Write-Host "`n[5/6] Starting FastAPI backend..." -ForegroundColor Yellow
    if (Test-Path $ApiStdout) { Remove-Item $ApiStdout -Force }
    if (Test-Path $ApiStderr) { Remove-Item $ApiStderr -Force }

    $ApiProcess = Start-Process -FilePath $VenvPython `
        -ArgumentList @("-m","uvicorn","backend.main:app","--host","127.0.0.1","--port","8000") `
        -WorkingDirectory $Root -PassThru `
        -RedirectStandardOutput $ApiStdout -RedirectStandardError $ApiStderr

    $ApiReady = $false
    for ($i = 1; $i -le 20; $i++) {
        Start-Sleep -Seconds 2
        if ($ApiProcess.HasExited) {
            $ApiError = if (Test-Path $ApiStderr) { Get-Content $ApiStderr -Raw } else { "No API log was created." }
            throw "FastAPI exited unexpectedly. Details: $ApiError"
        }
        try {
            $Health = Invoke-RestMethod -Uri "http://127.0.0.1:8000/health" -TimeoutSec 3
            $Overview = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/overview" -TimeoutSec 10
            if ($Health.status -eq "ok" -and $Overview.records -gt 0) { $ApiReady = $true; break }
        }
        catch {
            Write-Host "Waiting for API... ($i/20)"
        }
    }
    if (-not $ApiReady) {
        $ApiError = if (Test-Path $ApiStderr) { Get-Content $ApiStderr -Raw } else { "No API log was created." }
        throw "FastAPI did not return populated dataset data at http://127.0.0.1:8000. Details: $ApiError"
    }
    Write-Host "API verified: $($Overview.records) telemetry records across $($Overview.machines) machines." -ForegroundColor Green

    Write-Host "`n[6/6] Starting React dashboard..." -ForegroundColor Yellow

    # Start Vite in a separate process so this script can wait for it,
    # verify it is responding, and open the browser automatically.
    $FrontendProcess = Start-Process -FilePath $env:ComSpec `
        -ArgumentList @("/c", "npm run dev -- --strictPort") `
        -WorkingDirectory $FrontendDir `
        -PassThru -NoNewWindow

    $FrontendReady = $false
    for ($i = 1; $i -le 30; $i++) {
        Start-Sleep -Seconds 1
        if ($FrontendProcess.HasExited) {
            throw "Vite stopped unexpectedly. Check whether port 5173 is already in use."
        }
        try {
            $Response = Invoke-WebRequest -Uri "http://127.0.0.1:5173/" -UseBasicParsing -TimeoutSec 2
            if ($Response.StatusCode -eq 200) { $FrontendReady = $true; break }
        }
        catch {
            Write-Host "Waiting for React/Vite... ($i/30)"
        }
    }

    if (-not $FrontendReady) {
        throw "React dashboard did not become ready at http://127.0.0.1:5173."
    }

    Write-Host "`n================================================" -ForegroundColor Green
    Write-Host " AEGIS ENTERPRISE DASHBOARD IS ONLINE" -ForegroundColor Green
    Write-Host " Opening your default browser..."
    Write-Host " Dashboard: http://localhost:5173"
    Write-Host " API Docs:  http://localhost:8000/docs"
    Write-Host "================================================`n" -ForegroundColor Green

    # Open the dashboard automatically after Vite responds successfully.
    Start-Process "http://localhost:5173"

    Write-Host "Keep this PowerShell window open while using AEGIS."
    Write-Host "Press Ctrl+C here to stop both services.`n"

    # Keep launcher alive while the frontend process is running.
    while (-not $FrontendProcess.HasExited) {
        Start-Sleep -Seconds 1
    }

    if ($FrontendProcess.ExitCode -ne 0) {
        throw "React/Vite dashboard exited with an error."
    }
}
catch {
    Write-Host "`nAEGIS STARTUP ERROR: $($_.Exception.Message)" -ForegroundColor Red
}
finally {
    if ($FrontendProcess -and -not $FrontendProcess.HasExited) {
        Write-Host "`nStopping React/Vite..." -ForegroundColor Yellow
        & taskkill.exe /PID $FrontendProcess.Id /T /F 2>$null | Out-Null
    }

    if ($ApiProcess -and -not $ApiProcess.HasExited) {
        Write-Host "Stopping FastAPI..." -ForegroundColor Yellow
        Stop-Process -Id $ApiProcess.Id -Force
    }

    Write-Host "`nAEGIS launcher finished." -ForegroundColor Cyan
}
