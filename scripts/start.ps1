$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

$logDir = Join-Path $repo 'data\logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("app-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))

function Write-Log([string]$msg) {
  "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg | Out-File -FilePath $log -Append -Encoding utf8
}

function Fail([string]$msg) {
  Write-Log "LỖI: $msg"
  exit 1
}

function Test-Native([scriptblock]$cmd) {
  try {
    & $cmd *> $null
    return ($LASTEXITCODE -eq 0)
  } catch {
    return $false
  }
}

function Invoke-Logged([string]$what, [scriptblock]$cmd) {
  Write-Log "== $what"
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $cmd *>&1 | ForEach-Object { "$_" | Out-File -FilePath $log -Append -Encoding utf8 }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  if ($code -ne 0) { Fail "$what thất bại (mã $code)" }
}

Write-Log 'Bắt đầu khởi động Tool Auto Post'

# 1. Đợi Docker (tối đa 5 phút)
$deadline = (Get-Date).AddMinutes(5)
while (-not (Test-Native { docker info })) {
  if ((Get-Date) -gt $deadline) { Fail 'Docker không sẵn sàng sau 5 phút' }
  Start-Sleep -Seconds 5
}
Write-Log 'Docker đã sẵn sàng'

# 2. Bật Postgres
Invoke-Logged 'docker compose up -d db' { docker compose up -d db }

# 3. Đợi Postgres nhận kết nối (tối đa 2 phút)
$deadline = (Get-Date).AddMinutes(2)
while (-not (Test-Native { docker compose exec -T db pg_isready -U postgres -d tool_auto_post })) {
  if ((Get-Date) -gt $deadline) { Fail 'Postgres không sẵn sàng sau 2 phút' }
  Start-Sleep -Seconds 2
}
Write-Log 'Postgres đã sẵn sàng'

# 4. Migrate
Invoke-Logged 'db:migrate' { pnpm --filter server db:migrate }

# 5. Chạy app (chặn đến khi app dừng)
Invoke-Logged 'pnpm start' { pnpm start }
Write-Log 'App đã dừng'
