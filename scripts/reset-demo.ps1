<#
  Reset ITSEWU demo data (Docker PostgreSQL).
  Re-runs the DDL, seed and views from sql/ so every demo starts from the same state.
  Usage (from the project root):  powershell -ExecutionPolicy Bypass -File scripts\reset-demo.ps1
  Requires the container `itsewu_postgres` to be running (docker compose up -d).
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$container = "itsewu_postgres"
$db = "itsewu_db"
$user = "postgres"

$running = docker ps --filter "name=$container" --filter "status=running" --format "{{.Names}}"
if ($running -ne $container) {
  Write-Error "Container '$container' belum berjalan. Jalankan: docker compose up -d"
  exit 1
}

$files = @("01_ddl.sql", "02_seed.sql", "03_views.sql")
foreach ($f in $files) {
  $path = Join-Path $root "sql\$f"
  Write-Host "-> $f" -ForegroundColor Cyan
  Get-Content -Raw -Encoding UTF8 $path | docker exec -i $container psql -U $user -d $db -v ON_ERROR_STOP=1 -q
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Gagal menjalankan $f"
    exit 1
  }
}
Write-Host "Data demo berhasil direset." -ForegroundColor Green
