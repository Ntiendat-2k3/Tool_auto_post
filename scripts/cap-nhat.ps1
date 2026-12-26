# Lấy bản mới từ GitHub rồi chạy lại tool. Dữ liệu và .env giữ nguyên.
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not (Test-Path (Join-Path $repo '.env'))) {
  Stop-WithError 'Tool chưa được cài. Hãy chạy cai-dat.bat trước.'
}
if (-not (Test-Command 'git')) {
  Stop-WithError 'Chưa có Git. Tải tại https://git-scm.com, cài xong thì chạy lại file này.'
}
if (-not (Test-Path (Join-Path $repo '.git'))) {
  Stop-WithError 'Thư mục này không phải bản tải bằng git clone nên không tự cập nhật được.'
}

Assert-Tools
Start-Docker
# Lấy code trước khi tắt tool: mất mạng thì bản đang chạy vẫn chạy tiếp.
Invoke-Step 'Lấy bản mới' { git pull --ff-only }
Stop-App
Install-App
Start-App
