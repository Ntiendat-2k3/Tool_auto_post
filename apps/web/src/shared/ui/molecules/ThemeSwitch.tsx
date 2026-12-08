import { Button } from 'antd'
import { PALETTE } from '../../../app/theme'
import type { ThemeMode } from '../../../app/theme-mode'

const OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'dark', label: 'Tối' },
  { value: 'light', label: 'Sáng' },
]

export function ThemeSwitch({
  mode,
  setMode,
}: {
  mode: ThemeMode
  setMode: (m: ThemeMode) => void
}) {
  const p = PALETTE[mode]
  return (
    <fieldset
      aria-label="Giao diện"
      style={{
        display: 'flex',
        gap: 4,
        margin: 0,
        border: 0,
        padding: 4,
        borderRadius: 999,
        background: p.chip,
      }}
    >
      {OPTIONS.map((o) => {
        const on = o.value === mode
        return (
          <Button
            key={o.value}
            shape="round"
            type={on ? 'primary' : 'text'}
            aria-pressed={on}
            onClick={() => setMode(o.value)}
            style={{
              flex: 1,
              height: 40,
              fontWeight: 600,
              color: on ? p.onAccent : p.muted,
            }}
          >
            {o.label}
          </Button>
        )
      })}
    </fieldset>
  )
}
