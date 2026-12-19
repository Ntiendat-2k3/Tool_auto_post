import { Link } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'
import { useState } from 'react'
import { AVATAR_COLORS, PALETTE, type Palette } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'

// Các mảnh giao diện lặp lại theo mockup "nhịp.": tiêu đề lớn, nhãn in hoa, chip, nút bo tròn.

export function usePalette(): Palette {
  const { mode } = useThemeMode()
  return PALETTE[mode]
}

export function PageHeader({
  eyebrow,
  title,
  actions,
  size = 64,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  actions?: ReactNode
  size?: number
}) {
  const p = usePalette()
  return (
    <header
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        gap: 24,
      }}
    >
      <div>
        {eyebrow && (
          <p
            style={{
              margin: '0 0 14px',
              fontSize: 13,
              letterSpacing: '.16em',
              textTransform: 'uppercase',
              color: p.dim,
              fontWeight: 600,
            }}
          >
            {eyebrow}
          </p>
        )}
        <h1
          style={{
            margin: 0,
            fontSize: `clamp(34px, 10vw, ${size}px)`,
            lineHeight: size >= 60 ? 1 : 1.05,
            letterSpacing: size >= 60 ? '-0.045em' : '-0.035em',
            fontWeight: 800,
            maxWidth: 820,
          }}
        >
          {title}
        </h1>
      </div>
      {actions && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {actions}
        </div>
      )}
    </header>
  )
}

export function Accent({ children }: { children: ReactNode }) {
  const p = usePalette()
  return <span style={{ color: p.accentText }}>{children}</span>
}

export function fieldLabelStyle(p: Palette): CSSProperties {
  return {
    display: 'block',
    padding: 0,
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '.1em',
    textTransform: 'uppercase',
    color: p.dim,
    marginBottom: 12,
  }
}

/** Padding co lại trên điện thoại qua biến --pad (global.css). */
export function scalePad(padding: number | string): string {
  const s = typeof padding === 'number' ? `${padding}px` : padding
  return s.replace(/(\d+(?:\.\d+)?)px/g, 'calc($1px * var(--pad, 1))')
}

export function panelStyle(p: Palette, padding: number | string = 28) {
  return {
    boxSizing: 'border-box' as const,
    padding: scalePad(padding),
    borderRadius: 10,
    background: p.panel,
  }
}

export function SectionTitle({
  children,
  link,
}: {
  children: ReactNode
  link?: { to: string; label: string }
}) {
  const p = usePalette()
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        gap: 12,
        marginBottom: 14,
      }}
    >
      <h2
        style={{
          margin: 0,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: '-0.02em',
        }}
      >
        {children}
      </h2>
      {link && (
        <Link
          to={link.to}
          style={{ color: p.accentText, fontSize: 14, fontWeight: 600 }}
        >
          {link.label}
        </Link>
      )}
    </div>
  )
}

// Chip vuông nhỏ in hoa: chế độ đăng, trạng thái token.
export function Tag({
  children,
  color,
  bg,
}: {
  children: ReactNode
  color: string
  bg: string
}) {
  return (
    <span
      style={{
        flex: 'none',
        padding: '5px 10px',
        borderRadius: 8,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '.04em',
        background: bg,
        color,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  )
}

export function ModeTag({ mode }: { mode: 'tool' | 'facebook' }) {
  const p = usePalette()
  return mode === 'facebook' ? (
    <Tag color={p.lilac} bg="rgba(180,163,242,.16)">
      FB TỰ ĐĂNG
    </Tag>
  ) : (
    <Tag color={p.text} bg={p.chip}>
      TOOL ĐĂNG
    </Tag>
  )
}

export function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const pick =
    words.length >= 2
      ? (words[0]?.[0] ?? '') + (words[words.length - 1]?.[0] ?? '')
      : name.slice(0, 2)
  return pick.toUpperCase()
}

export function avatarColor(seed: string): string {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length] as string
}

export function PageAvatar({
  name,
  pictureUrl,
  size = 40,
  round = false,
}: {
  name: string
  pictureUrl?: string | null
  size?: number
  round?: boolean
}) {
  const radius = round ? size / 2 : size >= 50 ? 8 : 6
  // Link ảnh Facebook hết hạn sau vài ngày: lỗi thì quay về chữ cái đầu.
  const [broken, setBroken] = useState<string | null>(null)
  if (pictureUrl && broken !== pictureUrl) {
    return (
      <img
        src={pictureUrl}
        alt=""
        width={size}
        height={size}
        onError={() => setBroken(pictureUrl)}
        style={{ flex: 'none', borderRadius: radius, objectFit: 'cover' }}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: radius,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: Math.round(size * 0.33),
        background: avatarColor(name),
        color: '#1A1820',
      }}
    >
      {initials(name)}
    </span>
  )
}

type BtnVariant = 'primary' | 'outline'

export function pillStyle(
  p: Palette,
  variant: BtnVariant,
  height = 46,
): CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: height,
    padding: '0 20px',
    borderRadius: 999,
    fontSize: 14,
    fontWeight: variant === 'primary' ? 700 : 600,
    textDecoration: 'none',
    cursor: 'pointer',
    boxSizing: 'border-box',
    border: variant === 'primary' ? 0 : `1px solid ${p.lineStrong}`,
    background: variant === 'primary' ? p.accent : 'transparent',
    color: variant === 'primary' ? p.onAccent : p.text,
  }
}

export function PillLink({
  to,
  children,
  variant = 'primary',
}: {
  to: string
  children: ReactNode
  variant?: BtnVariant
}) {
  const p = usePalette()
  return (
    <Link to={to} style={pillStyle(p, variant)}>
      {children}
    </Link>
  )
}

// Nhóm ô chọn: fieldset bỏ viền, xếp hàng ngang.
export function ChoiceGroup({
  label,
  children,
  style,
}: {
  label: string
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <fieldset
      aria-label={label}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        margin: 0,
        padding: 0,
        border: 0,
        minWidth: 0,
        ...style,
      }}
    >
      {children}
    </fieldset>
  )
}

// Ô chọn dạng pill: input radio/checkbox thật (ẩn) bọc trong nhãn.
export function Choice({
  type,
  name,
  checked,
  onChange,
  style,
  children,
}: {
  type: 'radio' | 'checkbox'
  name: string
  checked: boolean
  onChange: () => void
  style: CSSProperties
  children: ReactNode
}) {
  return (
    <label
      className="choice"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        cursor: 'pointer',
        userSelect: 'none',
        ...style,
      }}
    >
      <input
        type={type}
        name={name}
        className="sr-only"
        checked={checked}
        onChange={onChange}
      />
      {children}
    </label>
  )
}

// Nhóm nút chọn một: nền input, mục đang chọn nổi lên màu chip.
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  stretch = false,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
  stretch?: boolean
}) {
  const p = usePalette()
  return (
    <ChoiceGroup
      label={label}
      style={{
        gap: 6,
        padding: 6,
        borderRadius: 8,
        background: p.inputBg,
        width: stretch ? undefined : 'fit-content',
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Choice
            key={o.value}
            type="radio"
            name={label}
            checked={on}
            onChange={() => onChange(o.value)}
            style={{
              flex: stretch ? '1 1 140px' : undefined,
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 6,
              border: 0,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              background: on ? p.chip : 'transparent',
              color: on ? p.text : p.muted,
            }}
          >
            {o.label}
          </Choice>
        )
      })}
    </ChoiceGroup>
  )
}

// Công tắc một dòng: input checkbox role=switch thật (ẩn) bọc trong nhãn.
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  const p = usePalette()
  return (
    <label
      className="choice"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        minHeight: 52,
        cursor: 'pointer',
      }}
    >
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        className="sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: 12, color: p.muted }}>{hint}</span>
      </span>
      <span
        aria-hidden="true"
        style={{
          flex: 'none',
          width: 46,
          height: 26,
          borderRadius: 13,
          boxSizing: 'border-box',
          padding: 3,
          display: 'flex',
          justifyContent: checked ? 'flex-end' : 'flex-start',
          background: checked ? p.accent : p.inputBorder,
        }}
      >
        <span
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            background: checked ? p.onAccent : p.muted,
          }}
        />
      </span>
    </label>
  )
}
