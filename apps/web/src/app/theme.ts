import type { TargetStatus } from '@tap/shared'
import { theme as antdTheme, type ThemeConfig } from 'antd'
import type { ThemeMode } from './theme-mode'

export type Palette = {
  bg: string
  nav: string
  navBorder: string
  panel: string
  card2: string
  sel: string
  text2: string
  active: string
  chip: string
  text: string
  muted: string
  dim: string
  rowLine: string
  lineStrong: string
  inputBg: string
  inputBorder: string
  accent: string
  onAccent: string
  accentText: string
  mint: string
  amber: string
  lilac: string
  rose: string
  sky: string
  warnBg: string
  warnBorder: string
  warnText: string
  badgeBg: string
}

export const PALETTE: Record<ThemeMode, Palette> = {
  dark: {
    bg: '#131218',
    nav: '#17161D',
    navBorder: '#2A2932',
    panel: '#1B1A21',
    card2: '#1F1E26',
    sel: '#23222A',
    text2: '#D8D1C6',
    active: '#25232D',
    chip: '#2A2833',
    text: '#ECE6DC',
    muted: '#A39DAF',
    dim: '#8A8496',
    rowLine: '#26252D',
    lineStrong: '#3A3843',
    inputBg: '#15141A',
    inputBorder: '#33313C',
    accent: '#F2A86F',
    onAccent: '#24160A',
    accentText: '#F2A86F',
    mint: '#86CFB4',
    amber: '#E6C36B',
    lilac: '#B4A3F2',
    rose: '#EE8F8F',
    sky: '#8EC1F0',
    warnBg: '#221F1A',
    warnBorder: '#3A3124',
    warnText: '#B9B2A6',
    badgeBg: '#3A2F22',
  },
  light: {
    bg: '#F3F0E9',
    nav: '#ECE8DF',
    navBorder: '#DDD8CD',
    panel: '#FBF9F5',
    card2: '#E4DFD5',
    sel: '#F7F2EA',
    text2: '#3C3944',
    active: '#E2DDD2',
    chip: '#E9E4DA',
    text: '#1F1D25',
    muted: '#5C5766',
    dim: '#6B6674',
    rowLine: '#ECE7DE',
    lineStrong: '#CFC9BD',
    inputBg: '#F6F3ED',
    inputBorder: '#D6D0C4',
    accent: '#F2A86F',
    onAccent: '#24160A',
    accentText: '#A6501A',
    mint: '#2E7A5E',
    amber: '#855F0C',
    lilac: '#5F4BB8',
    rose: '#B03A3A',
    sky: '#2D6698',
    warnBg: '#F7EEDA',
    warnBorder: '#E8D5A8',
    warnText: '#6B5A3A',
    badgeBg: '#F1E2BE',
  },
}

export const STATUS_COLOR: Record<TargetStatus, keyof Palette> = {
  draft: 'muted',
  queued: 'amber',
  scheduled_on_fb: 'lilac',
  publishing: 'muted',
  published: 'mint',
  failed: 'rose',
  missed: 'sky',
  cancelled: 'muted',
}

// Màu nền ô viết tắt tên trang, chọn ổn định theo tên.
export const AVATAR_COLORS = [
  '#F2A86F',
  '#86CFB4',
  '#B4A3F2',
  '#E6C36B',
  '#8EC1F0',
  '#EE8F8F',
]

// Thêm kênh alpha 14% (0x24) vào màu hex 6 chữ số, dùng cho nền badge.
export function alpha(hex: string): string {
  return `${hex}24`
}

export function buildTheme(mode: ThemeMode): ThemeConfig {
  const p = PALETTE[mode]
  return {
    algorithm:
      mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
      colorPrimary: p.accent,
      colorBgLayout: p.bg,
      colorBgContainer: p.panel,
      colorBgElevated: p.panel,
      colorText: p.text,
      colorTextSecondary: p.muted,
      colorBorder: p.inputBorder,
      borderRadius: 8,
      borderRadiusLG: 10,
    },
    components: {
      Button: { borderRadius: 999, primaryColor: p.onAccent },
      Input: { colorBgContainer: p.inputBg, activeBg: p.inputBg },
      InputNumber: { colorBgContainer: p.inputBg },
      Select: { colorBgContainer: p.inputBg },
      DatePicker: { colorBgContainer: p.inputBg },
      Layout: { siderBg: p.nav },
    },
  }
}
