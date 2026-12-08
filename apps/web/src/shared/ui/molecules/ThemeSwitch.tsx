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
        background: p.card2,
      }}
    >
      {OPTIONS.map((o) => {
        const on = o.value === mode
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => setMode(o.value)}
            style={{
              flex: 1,
              minHeight: 40,
              border: 0,
              borderRadius: 999,
              fontFamily: 'inherit',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              background: on ? p.panel : 'transparent',
              color: on ? p.text : p.muted,
            }}
          >
            {o.label}
          </button>
        )
      })}
    </fieldset>
  )
}
