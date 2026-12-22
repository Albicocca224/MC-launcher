<#
.SYNOPSIS
  Runs the production backend and Minecraft server on your own Windows PC.

.DESCRIPTION
  Follow docs/home-server.md; it explains what to install first. This script:
    1. creates infra/.env with random secrets (only the first time)
    2. builds the backend from this folder and starts it with its database and daily backups
    3. opens it to the internet over HTTPS with Tailscale Funnel
    4. sets up the Minecraft server in ./home-server

  Run it again after `git pull` or when the mods change. Accounts and the world are kept.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup-home-server.ps1 -Admin YourName
#>
param(
  # Creates this admin account (or resets its password) and prints the password.
  [string]$Admin = '',
  [string]$ServerName = 'Cobblemon Server',
  [string]$Memory = '6G'
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$infra = Join-Path $root 'infra'
$envPath = Join-Path $infra '.env'
$image = 'ghcr.io/albicocca224/mc-launcher-backend:home'
$local = 'http://localhost:3100'

# Programs like docker don't throw when they fail, so check their exit code ourselves.
function Assert-Ok([string]$What) {
  if ($LASTEXITCODE -ne 0) { throw "$What failed (see the messages above)." }
}

function Get-RandomHex([int]$Bytes) {
  $buffer = New-Object byte[] $Bytes
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($buffer)
  return -join ($buffer | ForEach-Object { $_.ToString('x2') })
}

Write-Host '== Checking the tools'
if ($env:ProgramFiles) { $env:PATH += ";$env:ProgramFiles\Tailscale" } # in case the installer didn't
foreach ($tool in 'docker', 'tailscale') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool was not found. Install it (see docs/home-server.md) and reopen the terminal."
  }
}
docker info --format '{{.ServerVersion}}' | Out-Null
Assert-Ok 'Connecting to Docker (is Docker Desktop running?)'
$tailscale = (tailscale status --json | Out-String | ConvertFrom-Json)
Assert-Ok 'Reading the Tailscale status (are you logged in?)'
$domain = "$($tailscale.Self.DNSName)".TrimEnd('.')
if (-not $domain) { throw 'Tailscale has no address for this PC. Log in and turn on MagicDNS.' }
Write-Host "  Public address: https://$domain"

Write-Host '== Building the backend (a few minutes the first time)'
docker build -f (Join-Path $root 'apps/backend/Dockerfile') -t $image $root
Assert-Ok 'Building the backend'

if (-not (Test-Path $envPath)) {
  Write-Host '== Creating infra/.env with new secrets'
  $signingKey = docker run --rm $image node dist/scripts/generate-key.js
  Assert-Ok 'Generating the signing key'
  $lines = @(
    '# Created by scripts/setup-home-server.ps1. Keep a copy somewhere safe and never share it.'
    "DOMAIN=$domain"
    "SERVER_NAME=$ServerName"
    'GITHUB_REPOSITORY_LOWER=albicocca224/mc-launcher'
    'BACKEND_TAG=home'
    'POSTGRES_USER=mc'
    "POSTGRES_PASSWORD=$(Get-RandomHex 24)"
    'POSTGRES_DB=mc_launcher'
    "SIGNING_PRIVATE_KEY=$signingKey"
    "GUARD_API_KEY=$(Get-RandomHex 32)"
    'LAUNCH_VALID_HOURS=12'
  )
  # Not Set-Content: Windows PowerShell could add a byte order mark that Docker can't read.
  [IO.File]::WriteAllText($envPath, ($lines -join "`n") + "`n")
} elseif (-not (Select-String -Path $envPath -Pattern "^DOMAIN=$([regex]::Escape($domain))\s*$" -Quiet)) {
  Write-Warning "DOMAIN in infra/.env is not $domain. Players can't download mods until they match."
}

Write-Host '== Starting the backend, database and backups'
$compose = @('compose', '-f', (Join-Path $infra 'docker-compose.yml'), '-f', (Join-Path $infra 'docker-compose.home.yml'))
docker @compose up -d --wait --wait-timeout 180
Assert-Ok 'Starting the backend'

if ($Admin) {
  docker @compose exec -T backend node dist/scripts/create-admin.js $Admin
  Assert-Ok 'Creating the admin'
}

Write-Host '== Opening the backend to the internet'
# The first time, this prints a link: open it and allow Funnel. It stays on after a restart.
tailscale funnel --bg $local.Replace('localhost', '127.0.0.1')
Assert-Ok 'Tailscale Funnel'

Write-Host '== Setting up the Minecraft server'
$serverMods = Join-Path $root 'home-server/mods'
New-Item -ItemType Directory -Force -Path $serverMods | Out-Null
$builtGuard = Join-Path $root 'mods/guard/build/libs/launcher-guard-*.jar'
if (-not (Test-Path $builtGuard) -and -not (Test-Path (Join-Path $serverMods 'launcher-guard-*.jar'))) {
  try {
    $release = Invoke-RestMethod 'https://api.github.com/repos/Albicocca224/MC-launcher/releases/latest'
    $asset = $release.assets | Where-Object { $_.name -like 'launcher-guard-*.jar' } | Select-Object -First 1
    Invoke-WebRequest $asset.browser_download_url -OutFile (Join-Path $serverMods $asset.name) -UseBasicParsing
    Write-Host "  downloaded $($asset.name)"
  } catch {
    Write-Warning 'There is no GitHub release with the guard mod yet. Run this script again after the first release.'
  }
}
& (Join-Path $PSScriptRoot 'setup-local-server.ps1') -BackendUrl $local -Memory $Memory `
  -ServerDir (Join-Path $root 'home-server') -EnvFile $envPath -Motd $ServerName

Write-Host ''
Write-Host "Launcher address:  https://$domain"
Write-Host "Admin panel:       https://$domain/admin/"
Write-Host 'Minecraft server:  home-server\start.bat (keep its window open while people play)'
