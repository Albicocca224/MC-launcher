<#
.SYNOPSIS
  Sets up a local Fabric Minecraft server for testing the launcher on your own PC.

.DESCRIPTION
  Creates ./local-server with:
    - the Fabric server launcher for the Minecraft/loader versions from your local modpack
    - authlib-injector (so the server checks logins against your local backend)
    - the mods from build/modpack/server (see scripts/prepare-modpack.mjs), or only Fabric API
      if you have not prepared a modpack
    - the guard mod if you have built or downloaded it
    - server.properties, eula.txt, config/launcher-guard.json and start.bat

  Run it again any time; it only re-downloads what is missing.
  Needs: Java 21 (on PATH, or the one the launcher installed), and the backend running (pnpm dev:backend) for the versions.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup-local-server.ps1
#>
param(
  [string]$BackendUrl = 'http://localhost:3000',
  [string]$ServerDir = (Join-Path $PSScriptRoot '..\local-server'),
  [string]$Memory = '4G',
  # The .env file with GUARD_API_KEY, and the text in the in-game server list.
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\.env'),
  [string]$Motd = 'Local test server'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # makes Invoke-WebRequest much faster

# Must match the launcher (apps/launcher/src/main/game/authlib.ts).
$AuthlibVersion = '1.2.8'
$AuthlibSha256 = '9c7f4343e6c82034958ffb48c14a2cb0c85928be7283103ce17da00c6d5a7b10'
$FabricApiVersion = '0.116.19+1.21.1'

function Get-File([string]$Url, [string]$Dest) {
  if (Test-Path $Dest) { Write-Host "  ok    $Dest"; return }
  Write-Host "  get   $Url"
  Invoke-WebRequest -Uri $Url -OutFile "$Dest.part" -UseBasicParsing
  Move-Item "$Dest.part" $Dest
}

function Read-DotEnv([string]$Path) {
  $values = @{}
  if (Test-Path $Path) {
    foreach ($line in Get-Content $Path) {
      if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*)$') { $values[$Matches[1]] = $Matches[2].Trim() }
    }
  }
  return $values
}

Write-Host '== Checking Java'
# Cobblemon refuses to start on anything but Java 21, so a newer Java does not work either.
function Test-Java21([string]$Java) {
  # java prints its version to stderr; don't let PowerShell treat that as an error.
  $ErrorActionPreference = 'Continue'
  try { return (& $Java -version 2>&1 | Select-Object -First 1).ToString() -match '"21[."]' } catch { return $false }
}
$java = 'java'
if (-not (Test-Java21 $java)) {
  # The launcher downloads its own Java 21 the first time someone presses Play. Use that one.
  $java = Get-ChildItem "$env:APPDATA\Cobblemon Launcher\runtime\java-21\jre" -Recurse -Filter java.exe -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
  if (-not $java -or -not (Test-Java21 $java)) {
    throw 'Java 21 was not found. Install Temurin 21 from https://adoptium.net and reopen the terminal.'
  }
}
Write-Host "  Java 21: $java"

Write-Host '== Reading versions from the local modpack'
try {
  $manifest = Invoke-RestMethod "$BackendUrl/api/modpack/manifest"
  $mc = $manifest.minecraftVersion
  $loader = $manifest.fabricLoaderVersion
} catch {
  throw "Could not reach $BackendUrl. Start the backend first: pnpm dev:backend"
}
Write-Host "  Minecraft $mc, Fabric loader $loader"

New-Item -ItemType Directory -Force -Path $ServerDir, "$ServerDir\mods", "$ServerDir\config" | Out-Null
$ServerDir = (Resolve-Path $ServerDir).Path

Write-Host '== Downloading server files'
# The inner ( ) matter: Windows PowerShell 5.1 otherwise pipes the whole list as one object.
$installer = ((Invoke-RestMethod 'https://meta.fabricmc.net/v2/versions/installer') |
  Where-Object { $_.stable } | Select-Object -First 1).version
$serverJar = "fabric-server-mc.$mc-loader.$loader.jar"
Get-File "https://meta.fabricmc.net/v2/versions/loader/$mc/$loader/$installer/server/jar" "$ServerDir\$serverJar"

$authlib = "$ServerDir\authlib-injector.jar"
Get-File "https://github.com/yushijinhun/authlib-injector/releases/download/v$AuthlibVersion/authlib-injector-$AuthlibVersion.jar" $authlib
if ((Get-FileHash $authlib -Algorithm SHA256).Hash.ToLower() -ne $AuthlibSha256) {
  Remove-Item $authlib
  throw 'authlib-injector download has the wrong checksum. Run the script again.'
}

$packDir = Join-Path $PSScriptRoot '..\build\modpack\server'
if (Test-Path "$packDir\mods") {
  Write-Host '== Copying the modpack prepared by scripts/prepare-modpack.mjs'
  # Replace the old mods, so two versions of the same mod never end up together. Keep the guard.
  Get-ChildItem "$ServerDir\mods" -Filter '*.jar' |
    Where-Object { $_.Name -notlike 'launcher-guard-*' } | Remove-Item
  Copy-Item "$packDir\*" $ServerDir -Recurse -Force
  Write-Host "  copied $((Get-ChildItem "$packDir\mods").Count) mods"
} else {
  $fabricApi = "fabric-api-$FabricApiVersion.jar"
  Get-File "https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/$FabricApiVersion/$fabricApi" "$ServerDir\mods\$fabricApi"
}

Write-Host '== Guard mod'
$guard = Get-ChildItem (Join-Path $PSScriptRoot '..\mods\guard\build\libs') -Filter 'launcher-guard-*.jar' -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -notmatch 'sources' } | Select-Object -First 1
if ($guard) {
  Copy-Item $guard.FullName "$ServerDir\mods\" -Force
  Write-Host "  copied $($guard.Name)"
} elseif (Get-ChildItem "$ServerDir\mods" -Filter 'launcher-guard-*.jar') {
  Write-Host '  already in mods/'
} else {
  Write-Warning ('No guard mod jar found. The server works without it (anyone with an account can join). ' +
    'To test it, download the "launcher-guard" artifact from the latest CI run on GitHub ' +
    '(Actions tab) and put the jar in local-server\mods\.')
}

Write-Host '== Writing config'
Set-Content "$ServerDir\eula.txt" 'eula=true'
if (-not (Test-Path "$ServerDir\server.properties")) {
  @(
    'online-mode=true'
    # Our auth server has no Mojang chat-signing keys.
    'enforce-secure-profile=false'
    'server-port=25565'
    'max-players=20'
    "motd=$Motd"
  ) | Set-Content "$ServerDir\server.properties"
}

$guardKey = (Read-DotEnv $EnvFile)['GUARD_API_KEY']
if (-not $guardKey) {
  Write-Warning "GUARD_API_KEY is empty in $EnvFile, so the guard mod will stay off. Set it and run this script again."
}
@{ backendUrl = $BackendUrl; apiKey = "$guardKey"; enabled = $true; timeoutSeconds = 5 } |
  ConvertTo-Json | Set-Content "$ServerDir\config\launcher-guard.json"

@"
@echo off
rem Starts the local test server. authlib-injector sends login checks to the local backend.
cd /d "%~dp0"
"$java" -Xmx$Memory -javaagent:authlib-injector.jar=$BackendUrl/api/yggdrasil -jar $serverJar nogui
pause
"@ | Set-Content "$ServerDir\start.bat" -Encoding ASCII

Write-Host ''
Write-Host "Done. Start the server with:  $ServerDir\start.bat"
