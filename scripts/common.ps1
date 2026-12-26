# Phần dùng chung của cai-dat.ps1, cap-nhat.ps1 và chay-tool.ps1 (nạp bằng dấu chấm).
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

function Write-Step([string]$msg) {
  Write-Host ''
  Write-Host "== $msg" -ForegroundColor Cyan
}

function Stop-WithError([string]$msg) {
  Write-Host ''
  Write-Host "LỖI: $msg" -ForegroundColor Red
  exit 1
}

function Test-Command([string]$name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Test-Native([scriptblock]$cmd) {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $cmd *> $null
    return ($LASTEXITCODE -eq 0)
  } catch {
    return $false
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Invoke-Step([string]$what, [scriptblock]$cmd) {
  Write-Step $what
  & $cmd
  if ($LASTEXITCODE -ne 0) {
    Stop-WithError "$what thất bại (mã $LASTEXITCODE). Xem thông báo phía trên, sửa xong thì chạy lại file này."
  }
}

function Assert-Tools {
  Write-Step 'Kiểm tra phần mềm cần có'
  if (-not (Test-Command 'node')) {
    Stop-WithError 'Chưa có Node.js. Tải bản LTS tại https://nodejs.org, cài xong thì chạy lại file này.'
  }
  $major = [int]((node -v) -replace '^v(\d+)\..*$', '$1')
  if ($major -lt 22) {
    Stop-WithError "Node.js đang là bản $major, cần 22 trở lên. Tải tại https://nodejs.org."
  }
  if (-not (Test-Command 'docker')) {
    Stop-WithError 'Chưa có Docker Desktop. Tải tại https://www.docker.com/products/docker-desktop, cài xong thì khởi động lại máy rồi chạy lại file này.'
  }
  if (-not (Test-Command 'pnpm')) {
    Invoke-Step 'Cài pnpm' { npm install -g pnpm@10 }
    if (-not (Test-Command 'pnpm')) {
      Stop-WithError 'Đã cài pnpm nhưng cửa sổ này chưa nhận. Đóng cửa sổ rồi chạy lại file này.'
    }
  }
  Write-Host 'Đủ phần mềm.'
}

function Start-Docker {
  if (Test-Native { docker info }) { return }
  Write-Step 'Bật Docker Desktop (có thể mất vài phút)'
  # docker.exe nằm ở <thư mục cài>\resources\bin, dù cài cho cả máy hay cho riêng người dùng.
  $cli = (Get-Command docker -CommandType Application | Select-Object -First 1).Source
  $exe = Join-Path (Split-Path (Split-Path (Split-Path $cli))) 'Docker Desktop.exe'
  if (Test-Path $exe) {
    Start-Process $exe
  } else {
    Write-Host 'Hãy tự mở Docker Desktop, cửa sổ này sẽ đợi.'
  }
  $deadline = (Get-Date).AddMinutes(5)
  while (-not (Test-Native { docker info })) {
    if ((Get-Date) -gt $deadline) {
      Stop-WithError 'Docker chưa sẵn sàng sau 5 phút. Mở Docker Desktop xem có thông báo gì, rồi chạy lại file này.'
    }
    Start-Sleep -Seconds 3
  }
  Write-Host 'Docker đã sẵn sàng.'
}

function Get-AppTask {
  return Get-ScheduledTask -TaskName 'ToolAutoPost' -ErrorAction SilentlyContinue |
    Where-Object { $_.Actions.Arguments -like "*$repo\scripts\start.ps1*" }
}

# Tắt bản tool đang chạy từ đúng thư mục này (không đụng chương trình Node khác).
function Stop-App {
  $task = Get-AppTask
  if ($task -and $task.State -eq 'Running') { $task | Stop-ScheduledTask }
  $path = [regex]::Escape($repo) -replace '\\\\', '[\\/]'
  $procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
      $_.CommandLine -match "$path[\\/]" -and
      $_.CommandLine -match 'concurrently|tsx|vite[\\/]bin'
    })
  if ($procs.Count -eq 0) { return }
  Write-Step 'Tắt tool đang chạy'
  foreach ($p in $procs) {
    [void](Test-Native { taskkill /PID $p.ProcessId /T /F })
  }
  Start-Sleep -Seconds 2
}

function Start-Database {
  Invoke-Step 'Bật database' { docker compose up -d db }
  $deadline = (Get-Date).AddMinutes(2)
  while (-not (Test-Native { docker compose exec -T db pg_isready -U postgres -d tool_auto_post })) {
    if ((Get-Date) -gt $deadline) { Stop-WithError 'Database chưa sẵn sàng sau 2 phút.' }
    Start-Sleep -Seconds 2
  }
  Invoke-Step 'Cập nhật bảng trong database' { pnpm --filter server db:migrate }
}

function Install-App {
  Invoke-Step 'Cài thư viện' { pnpm install --frozen-lockfile }
  Invoke-Step 'Kiểm tra file .env' { pnpm run setup }
  Start-Database
}

# Đợi tool trả lời rồi mở trình duyệt.
$openWhenReady = {
  param($url)
  $deadline = (Get-Date).AddMinutes(5)
  while ((Get-Date) -lt $deadline) {
    try {
      Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 3 | Out-Null
      Start-Process $url
      return $true
    } catch {
      Start-Sleep -Seconds 2
    }
  }
  return $false
}

function Get-AppUrl {
  $port = '3000'
  $m = Select-String -Path (Join-Path $repo '.env') -Pattern '^PORT=(\d+)' | Select-Object -First 1
  if ($m) { $port = $m.Matches[0].Groups[1].Value }
  return "http://127.0.0.1:$port"
}

function Test-AppRunning {
  try {
    $health = Invoke-RestMethod "$(Get-AppUrl)/api/health" -TimeoutSec 5
    return ($health.api -eq 'ok')
  } catch {
    return $false
  }
}

function Start-App {
  $url = Get-AppUrl

  $task = Get-AppTask
  if ($task) {
    Write-Step 'Bật tool chạy ngầm'
    $task | Start-ScheduledTask
    if (-not (& $openWhenReady $url)) {
      Stop-WithError "Tool chưa chạy sau 5 phút. Xem log trong $repo\data\logs."
    }
    Write-Host "Xong. Tool đang chạy ngầm tại $url, có thể đóng cửa sổ này." -ForegroundColor Green
    return
  }

  Write-Step "Bật tool tại $url"
  Write-Host 'Trình duyệt sẽ tự mở. ĐỪNG ĐÓNG cửa sổ này: đóng là tool ngừng đăng bài.' -ForegroundColor Yellow
  Start-Job -ScriptBlock $openWhenReady -ArgumentList $url | Out-Null
  pnpm start
}
