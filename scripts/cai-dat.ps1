# Cài lần đầu. Chạy lại nhiều lần cũng không mất dữ liệu.
. (Join-Path $PSScriptRoot 'common.ps1')

Assert-Tools
Start-Docker
Stop-App
Install-App

if (-not (Get-AppTask)) {
  Write-Host ''
  $answer = Read-Host 'Tự chạy tool mỗi khi đăng nhập Windows? (c = có, Enter = không)'
  if ($answer -match '^[cy]') {
    try {
      & (Join-Path $PSScriptRoot 'autostart-install.ps1')
    } catch {
      Write-Host "Chưa bật được tự chạy: $($_.Exception.Message)" -ForegroundColor Yellow
      Write-Host 'Tool vẫn dùng bình thường. Muốn thử lại: mở PowerShell bằng quyền quản trị, chạy pnpm autostart:install.'
    }
  }
}

Start-App
