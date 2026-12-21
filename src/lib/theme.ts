export interface ChromeTheme {
  window: string
  panel: string
  accent: string
}

export const DEFAULT_THEME: ChromeTheme = {
  window: '#070c0e',
  panel: '#122022',
  accent: '#69BFE0',
}

export const THEME_PRESETS: {
  id: string
  name: string
  theme: ChromeTheme
  scene?: { background: string; label: string }
}[] = [
  { id: 'teal', name: 'Teal', theme: DEFAULT_THEME },
  { id: 'slate', name: 'Slate', theme: { window: '#0b1020', panel: '#1e293b', accent: '#38BDF8' } },
  { id: 'ink', name: 'Ink', theme: { window: '#09090b', panel: '#18181b', accent: '#A78BFA' } },
  { id: 'light', name: 'Light', theme: { window: '#e4ecee', panel: '#f4f7f8', accent: '#0f766e' } },
  {
    id: 'tron',
    name: 'Tron',
    theme: { window: '#010308', panel: '#071018', accent: '#00E5FF' },
    scene: { background: '#02060c', label: '#D7FBFF' },
  },
  {
    id: 'synth80',
    name: '80 Synth',
    theme: { window: '#12061f', panel: '#1c0b2e', accent: '#FF4FD8' },
    scene: { background: '#14081f', label: '#FFE6FB' },
  },
]

function isHexColor(value: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)
}

function expandHex(value: string): string {
  if (value.length === 4) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
  }
  return value
}

function channels(value: string): [number, number, number] {
  const hex = expandHex(value)
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]
}

function toHex(channel: number): string {
  return Math.round(Math.min(255, Math.max(0, channel)))
    .toString(16)
    .padStart(2, '0')
}

function mix(from: string, to: string, amount: number): string {
  const start = channels(from)
  const end = channels(to)
  return `#${start.map((channel, index) => toHex(channel + (end[index] - channel) * amount)).join('')}`
}

function luminance(value: string): number {
  const linear = channels(value).map((channel) => {
    const scaled = channel / 255
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrastText(background: string): string {
  return luminance(background) > 0.45 ? '#142024' : '#EDE6D9'
}

export function normalizeThemeColor(value: string, fallback: string): string {
  return isHexColor(value) ? value : fallback
}

export function resolveTheme(theme: Partial<ChromeTheme> | null | undefined): ChromeTheme {
  return {
    window: normalizeThemeColor(theme?.window ?? '', DEFAULT_THEME.window),
    panel: normalizeThemeColor(theme?.panel ?? '', DEFAULT_THEME.panel),
    accent: normalizeThemeColor(theme?.accent ?? '', DEFAULT_THEME.accent),
  }
}

export function applyTheme(theme: Partial<ChromeTheme> | null | undefined): void {
  const resolved = resolveTheme(theme)
  const text = contrastText(resolved.panel)
  const surface =
    luminance(resolved.panel) > 0.45
      ? mix(resolved.panel, '#000000', 0.06)
      : mix(resolved.panel, '#000000', 0.28)
  const root = document.documentElement
  root.style.setProperty('--theme-window', resolved.window)
  root.style.setProperty('--theme-panel', resolved.panel)
  root.style.setProperty('--theme-surface', surface)
  root.style.setProperty('--theme-border', mix(resolved.panel, resolved.accent, 0.32))
  root.style.setProperty('--theme-text', text)
  root.style.setProperty('--theme-muted', mix(text, resolved.panel, 0.42))
  root.style.setProperty('--theme-accent', resolved.accent)
  root.style.setProperty('--theme-accent-text', contrastText(resolved.accent))
  root.style.colorScheme = luminance(resolved.panel) > 0.45 ? 'light' : 'dark'
}
