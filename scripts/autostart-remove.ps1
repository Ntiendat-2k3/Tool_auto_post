$ErrorActionPreference = 'Stop'
if (Get-ScheduledTask -TaskName 'ToolAutoPost' -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName 'ToolAutoPost' -Confirm:$false
  Write-Host 'Đã xoá tác vụ ToolAutoPost'
} else {
  Write-Host 'Không có tác vụ ToolAutoPost'
}
