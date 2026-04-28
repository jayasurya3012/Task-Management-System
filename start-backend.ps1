# Kill any process on port 3000
$owners = Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess | Sort-Object -Unique
foreach ($p in $owners) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }

Set-Location "$PSScriptRoot\apps\api"
Write-Host "Starting TaskVault API on http://localhost:3000/api" -ForegroundColor Green
node dist/main.js
