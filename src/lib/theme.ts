// Tema modu (Android: Ayarlar → Tema → Tema modu). Dil gibi cihaza özeldir; localStorage'da tutulur.
export type ThemeMode = 'system' | 'light' | 'dark'

const KEY = 'flows.themeMode'
const META_COLOR = { light: '#F4F6F8', dark: '#0E1216' } as const

export function themeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

const systemDark = () => typeof matchMedia !== 'function' || matchMedia('(prefers-color-scheme: dark)').matches

/** Seçili moda göre <html data-theme> ve tarayıcı çubuğu rengini ayarlar. */
export function applyTheme(mode: ThemeMode = themeMode()) {
  const resolved = mode === 'system' ? (systemDark() ? 'dark' : 'light') : mode
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOR[resolved])
}

export function setThemeMode(mode: ThemeMode) {
  try {
    if (mode === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, mode)
  } catch {
    // Gizli sekmede localStorage kapalı olabilir; tema yine bu oturum için uygulanır.
  }
  applyTheme(mode)
}

/** Sistem teması değişince "Sistem" seçiliyse sayfayı ona uydurur. */
export function watchSystemTheme() {
  if (typeof matchMedia !== 'function') return
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode() === 'system') applyTheme('system')
  })
}
