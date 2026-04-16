# Archon Pilot Setup Script
# Run as Administrator: Right-click > "Run as Administrator"
# Or from PowerShell: Set-ExecutionPolicy -Scope Process Bypass; .\deploy\setup.ps1

param(
    [string]$Port = "3001",
    [string]$SmtpHost = "",
    [string]$SmtpUser = "",
    [string]$SmtpPass = "",
    [string]$AnthropicKey = "",
    [switch]$SkipFirewall
)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Archon Lab System - Pilot Setup" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# ── 1. Check Docker ────────────────────────────────────────────────────────────
Write-Host "Checking Docker..." -ForegroundColor Yellow
try {
    $dockerVersion = docker --version 2>&1
    Write-Host "  Found: $dockerVersion" -ForegroundColor Green
} catch {
    Write-Host ""
    Write-Host "  ERROR: Docker is not installed or not running." -ForegroundColor Red
    Write-Host "  Download Docker Desktop from: https://www.docker.com/products/docker-desktop" -ForegroundColor Red
    Write-Host "  After installing, start Docker Desktop, then run this script again." -ForegroundColor Red
    exit 1
}

# Make sure Docker daemon is actually running
try {
    docker info 2>&1 | Out-Null
} catch {
    Write-Host "  ERROR: Docker Desktop is installed but not running." -ForegroundColor Red
    Write-Host "  Please start Docker Desktop and wait for it to fully load, then try again." -ForegroundColor Red
    exit 1
}

# ── 2. Find this machine's LAN IP ──────────────────────────────────────────────
Write-Host ""
Write-Host "Detecting network IP address..." -ForegroundColor Yellow

$allIPs = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress

if ($allIPs.Count -eq 0) {
    Write-Host "  ERROR: Could not find a local network IP address." -ForegroundColor Red
    Write-Host "  Make sure this computer is connected to the lab network." -ForegroundColor Red
    exit 1
}

# Prefer 192.168.x.x, then 10.x.x.x
$localIP = $allIPs | Where-Object { $_ -like "192.168.*" } | Select-Object -First 1
if (-not $localIP) {
    $localIP = $allIPs | Where-Object { $_ -like "10.*" } | Select-Object -First 1
}
if (-not $localIP) {
    $localIP = $allIPs | Select-Object -First 1
}

Write-Host "  Server IP: $localIP" -ForegroundColor Green
Write-Host "  Lab staff will access Archon at: http://${localIP}:${Port}" -ForegroundColor Green

# ── 3. Generate secrets ────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Generating secure credentials..." -ForegroundColor Yellow

function New-RandomSecret {
    param([int]$Bytes = 32)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] $Bytes
    $rng.GetBytes($bytes)
    return [System.BitConverter]::ToString($bytes) -replace '-', ''
}

$authSecret = New-RandomSecret -Bytes 32
$dbPassword = New-RandomSecret -Bytes 16
$encryptionKey = New-RandomSecret -Bytes 32

Write-Host "  Auth secret: generated" -ForegroundColor Green
Write-Host "  DB password: generated" -ForegroundColor Green
Write-Host "  Encryption key: generated" -ForegroundColor Green

# ── 4. Prompt for missing values if not passed as params ──────────────────────
Write-Host ""
Write-Host "Configuration" -ForegroundColor Yellow
Write-Host "  (Press Enter to skip optional items)" -ForegroundColor DarkGray
Write-Host ""

if (-not $AnthropicKey) {
    $AnthropicKey = Read-Host "  Anthropic API key (for AI assistant)"
}

if (-not $SmtpHost) {
    Write-Host ""
    Write-Host "  Email (SMTP) — used to send invitation links to lab members." -ForegroundColor DarkGray
    Write-Host "  If skipped, invite links will be shown on-screen for you to share manually." -ForegroundColor DarkGray
    $SmtpHost = Read-Host "  SMTP host (e.g. smtp.gmail.com, or press Enter to skip)"
}

if ($SmtpHost) {
    if (-not $SmtpUser) { $SmtpUser = Read-Host "  SMTP username (your Gmail address)" }
    if (-not $SmtpPass) { $SmtpPass = Read-Host "  SMTP password (Gmail app password)" }
    $smtpFrom = "Archon <$SmtpUser>"
} else {
    $SmtpUser = ""
    $SmtpPass = ""
    $smtpFrom = "Archon <noreply@archon.local>"
}

# ── 5. Write .env ──────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Writing .env file..." -ForegroundColor Yellow

$envPath = Join-Path $PSScriptRoot ".." ".env"
$envPath = [System.IO.Path]::GetFullPath($envPath)

$envContent = @"
# ── Database ──────────────────────────────────────────
DB_USER=postgres
DB_PASSWORD=$dbPassword
DB_NAME=archon

# ── Auth ──────────────────────────────────────────────
BETTER_AUTH_SECRET=$authSecret
BETTER_AUTH_URL=http://${localIP}:${Port}

# ── App URL ───────────────────────────────────────────
NEXT_PUBLIC_APP_URL=http://${localIP}:${Port}

# ── AI ────────────────────────────────────────────────
ANTHROPIC_API_KEY=$AnthropicKey

# ── Email (SMTP) ──────────────────────────────────────
SMTP_HOST=$SmtpHost
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=$SmtpUser
SMTP_PASS=$SmtpPass
SMTP_FROM=$smtpFrom

# ── Encryption ────────────────────────────────────────
ENCRYPTION_KEY=$encryptionKey

# ── Files ─────────────────────────────────────────────
UPLOAD_DIR=./uploads
"@

Set-Content -Path $envPath -Value $envContent -Encoding UTF8
Write-Host "  Saved to: $envPath" -ForegroundColor Green

# ── 6. Open Windows Firewall ───────────────────────────────────────────────────
if (-not $SkipFirewall) {
    Write-Host ""
    Write-Host "Configuring Windows Firewall..." -ForegroundColor Yellow
    try {
        $ruleName = "Archon Lab System (port $Port)"
        $existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
        if ($existing) {
            Write-Host "  Firewall rule already exists, skipping." -ForegroundColor DarkGray
        } else {
            New-NetFirewallRule `
                -DisplayName $ruleName `
                -Direction Inbound `
                -Protocol TCP `
                -LocalPort $Port `
                -Action Allow `
                -Profile Any | Out-Null
            Write-Host "  Firewall rule added: allow TCP port $Port inbound" -ForegroundColor Green
        }
    } catch {
        Write-Host "  WARNING: Could not add firewall rule (need Administrator). Run script as Admin." -ForegroundColor Yellow
        Write-Host "  Or manually: Windows Defender Firewall > New Inbound Rule > Port $Port" -ForegroundColor Yellow
    }
}

# ── 7. Build and start ─────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Building and starting Archon (this takes a few minutes the first time)..." -ForegroundColor Yellow
Write-Host ""

$projectRoot = Join-Path $PSScriptRoot ".."
$projectRoot = [System.IO.Path]::GetFullPath($projectRoot)
Set-Location $projectRoot

docker compose up -d --build

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "  ERROR: Docker Compose failed. Check the output above for details." -ForegroundColor Red
    exit 1
}

# ── 8. Done ────────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "  Archon is running!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Access URL:  http://${localIP}:${Port}" -ForegroundColor Cyan
Write-Host "  This PC:     http://localhost:${Port}" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Share this URL with lab staff:" -ForegroundColor White
Write-Host "  http://${localIP}:${Port}" -ForegroundColor Cyan
Write-Host ""
Write-Host "  To stop:   docker compose down" -ForegroundColor DarkGray
Write-Host "  To start:  docker compose up -d" -ForegroundColor DarkGray
Write-Host "  To update: git pull && docker compose up -d --build" -ForegroundColor DarkGray
Write-Host ""

# Save setup summary to a text file for reference
$summaryPath = Join-Path $projectRoot "deploy\PILOT_INFO.txt"
$summary = @"
Archon Pilot Deployment
Setup date: $(Get-Date -Format "yyyy-MM-dd HH:mm")
Server IP:  $localIP
Port:       $Port
Access URL: http://${localIP}:${Port}

To manage:
  Start:  docker compose up -d       (run in Archon folder)
  Stop:   docker compose down
  Logs:   docker compose logs -f app
  Update: git pull && docker compose up -d --build
"@
Set-Content -Path $summaryPath -Value $summary -Encoding UTF8
Write-Host "  Setup info saved to: deploy\PILOT_INFO.txt" -ForegroundColor DarkGray
Write-Host ""
