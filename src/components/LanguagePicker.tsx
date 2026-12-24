import { Globe } from 'lucide-react'
import { LANGUAGES, type Language, deviceLanguage, languageName, languageSetting, setLanguageSetting, t } from '../i18n'

/**
 * Arayüz dili (Android: Ayarlar → Uygulama Dili). Cihaza özeldir (localStorage); seçince sayfa yeni dille yeniden
 * yüklenir. Kayıtlı seçim yoksa tarayıcının dili kullanılır. Giriş ekranında `compact` olarak, Ayarlar'da etiketli
 * gösterilir; ikisi aynı kaydı kullandığı için girişte seçilen dil oturum açıldıktan sonra da geçerlidir.
 */
export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const current = languageSetting()
  const options = (
    <>
      <option value="">{t('cihaz_dili', languageName(deviceLanguage()))}</option>
      {LANGUAGES.map((code) => (
        <option key={code} value={code}>{languageName(code)}</option>
      ))}
    </>
  )
  const onChange = (value: string) => setLanguageSetting((value || null) as Language | null)

  if (compact) {
    return (
      <label className="flex items-center gap-1.5 rounded-xl border border-gf-divider bg-gf-card/80 px-2.5 py-1.5 text-xs text-gf-secondary hover:text-white focus-within:border-gf-green">
        <Globe size={14} aria-hidden />
        <span className="sr-only">{t('uygulama_dili')}</span>
        <select
          className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer max-w-40"
          value={current ?? ''}
          onChange={(e) => onChange(e.target.value)}
        >
          {options}
        </select>
      </label>
    )
  }

  return (
    <div>
      <label className="label" htmlFor="language">{t('uygulama_dili')}</label>
      <select id="language" className="input" value={current ?? ''} onChange={(e) => onChange(e.target.value)}>
        {options}
      </select>
    </div>
  )
}
