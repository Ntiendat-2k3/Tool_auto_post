import type { TargetStatus } from '@tap/shared'
import { alpha, PALETTE, STATUS_COLOR } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'

export function TargetStatusBadge({
  status,
  label,
}: {
  status: TargetStatus
  label: string
}) {
  const { mode } = useThemeMode()
  const color = PALETTE[mode][STATUS_COLOR[status]]
  return (
    <span
      style={{
        display: 'inline-block',
        flex: 'none',
        padding: '6px 12px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: 'nowrap',
        color,
        background: alpha(color),
      }}
    >
      {label}
    </span>
  )
}
