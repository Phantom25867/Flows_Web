/// <reference types="vite/client" />

/** package.json sürümü (vite.config.ts → define). */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** Ayarlar → Hakkında → Geri bildirim gönder adresi (.env); yoksa satır gizlenir. */
  readonly VITE_SUPPORT_EMAIL?: string
}
