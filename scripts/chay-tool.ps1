# Bật tool hằng ngày: tự bật Docker, database rồi mở trình duyệt.
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not (Test-Path (Join-Path $repo '.env')) -or -not (Test-Path (Join-Path $repo 'node_modules'))) {
  Stop-WithError 'Tool chưa được cài. Hãy bấm đúp cai-dat.bat trước (chỉ cần một lần).'
}

Assert-Tools
Start-Docker
Start-Database

if (Test-AppRunning) {
  Write-Host ''
  Write-Host 'Tool đang chạy sẵn, chỉ mở trình duyệt. Có thể đóng cửa sổ này.' -ForegroundColor Green
  Start-Process (Get-AppUrl)
  exit 0
}

Start-App
