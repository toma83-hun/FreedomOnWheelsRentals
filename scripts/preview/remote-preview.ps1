# Starts the TEMPORARY password-protected remote preview (Cloudflare quick tunnel). Called by START-REMOTE-PREVIEW.bat.
$ErrorActionPreference = 'Continue'   # 'Stop' would abort on harmless docker stderr in Windows PowerShell 5.1
Set-Location (Join-Path $PSScriptRoot '..\..')
$files = @('-f', 'docker-compose.preview.yml', '-f', 'docker-compose.preview-remote.yml')

function Fail($msg) { Write-Host ""; Write-Host "  $msg" -ForegroundColor Red; Read-Host "  Press Enter to close"; exit 1 }

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail "Docker Desktop is not installed." }
docker info *> $null; if ($LASTEXITCODE -ne 0) { Fail "Docker Desktop is not running. Start it, wait until it says 'running', then try again." }

# Fresh random password for this session (no look-alike characters), e.g. k7Rm2q-Xp9tWb-4HnZs3
$chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'.ToCharArray()
$bytes = New-Object byte[] 18
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$pw = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
$pw = $pw.Insert(12, '-').Insert(6, '-')
$env:PREVIEW_ACCESS_PASSWORD = $pw

Write-Host "  Starting the website and the secure tunnel (first time: several minutes)..."
docker compose @files up -d --build
if ($LASTEXITCODE -ne 0) { Fail "Starting failed - see the messages above." }

$url = $null
for ($i = 0; $i -lt 300 -and -not $url; $i++) {
  $log = (docker compose @files logs tunnel 2>&1 | Out-String)
  $m = [regex]::Match($log, 'https://[a-z0-9-]+\.trycloudflare\.com')
  if ($m.Success) {
    try {   # the password page answering through the tunnel proves the whole chain works
      $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 "$($m.Value)/preview-access"
      if ($r.StatusCode -eq 200 -and $r.Content -match 'Preview password') { $url = $m.Value }
    } catch { }
  }
  if (-not $url) { Start-Sleep -Seconds 2 }
}
if (-not $url) { Fail "The secure address did not come up within 10 minutes. Your network may block Cloudflare tunnels. Run STOP-PREVIEW.bat and see docs\REMOTE-PREVIEW.md." }

$info = @"
Preview address:   $url
Preview password:  $pw
Owner test login:  owner@example.test  /  Preview-Owner-2026!
Guest test login:  guest@example.test  /  Preview-Guest-2026!
Owner dashboard:   $url/admin
Test data only. Payments are simulated. Please do not share this address.
"@
Set-Clipboard -Value $info
Write-Host ""
Write-Host "  ------------------------------------------------------------------------------" -ForegroundColor Green
$info -split "`n" | ForEach-Object { Write-Host "   $_" }
Write-Host "  ------------------------------------------------------------------------------" -ForegroundColor Green
Write-Host "   These lines are ALREADY COPIED: just paste them (Ctrl+V) to the reviewer."
Write-Host "   Keep this laptop awake and online during the review."
Write-Host "   When finished, run STOP-PREVIEW.bat: the address stops working immediately."
Write-Host "   Next start = new address and new password."
Start-Process $url
Read-Host "  Press Enter to close this window (the preview keeps running until STOP-PREVIEW.bat)"
