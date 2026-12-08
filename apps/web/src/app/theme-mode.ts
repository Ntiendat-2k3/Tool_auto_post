import { useSyncExternalStore } from 'react'

export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'tap.theme'

const DARK_QUERY = '(prefers-color-scheme: dark)'

export function initialMode(
  stored: string | null,
  prefersDark: boolean,
): ThemeMode {
  if (stored === 'dark' || stored === 'light') return stored
  return prefersDark ? 'dark' : 'light'
}

export function readStoredMode(): ThemeMode | null {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY)
    return v === 'dark' || v === 'light' ? v : null
  } catch {
    return null
  }
}

function prefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DARK_QUERY).matches
  )
}

function currentMode(): ThemeMode {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(THEME_STORAGE_KEY)
  } catch {
    stored = null
  }
  return initialMode(stored, prefersDark())
}

function applyToDocument(mode: ThemeMode) {
  const root = document.documentElement
  root.style.colorScheme = mode
  root.dataset.theme = mode
}

const listeners = new Set<() => void>()
let mode: ThemeMode = currentMode()
if (typeof document !== 'undefined') applyToDocument(mode)

function update(next: ThemeMode) {
  if (next === mode) return
  mode = next
  applyToDocument(mode)
  for (const l of listeners) l()
}

export function setMode(next: ThemeMode) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // trình duyệt chặn localStorage: vẫn đổi theme cho phiên hiện tại
  }
  mode = next
  applyToDocument(next)
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const mq =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DARK_QUERY)
      : null
  const onChange = () => {
    if (readStoredMode() === null) update(currentMode())
  }
  mq?.addEventListener('change', onChange)
  return () => {
    listeners.delete(listener)
    mq?.removeEventListener('change', onChange)
  }
}

export function useThemeMode(): { mode: ThemeMode; setMode: typeof setMode } {
  const value = useSyncExternalStore(subscribe, () => mode)
  return { mode: value, setMode }
}
