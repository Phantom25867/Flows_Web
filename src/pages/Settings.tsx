import { useMemo, useState } from 'react'
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth'
import { clearIndexedDbPersistence, terminate } from 'firebase/firestore'
import { useApp } from '../AppContext'
import { BackupSection } from '../components/BackupSection'
import { CityField, useScanCreditsText } from '../components/MarketPrices'
import { LANGUAGES, type Language, deviceLanguage, languageName, languageSetting, setLanguageSetting, t, tp, uiLocale } from '../i18n'
import { type ThemeMode, setThemeMode, themeMode } from '../lib/theme'
import { db } from '../lib/firebase'
import { COUNTRIES, countryName } from '../lib/countries'
import { CURRENCIES, convert, currencyName } from '../lib/currency'
import { leaveAllHouseholds } from '../lib/familyRepo'
import { changeMainCurrency, deleteAllUserData, saveSettings } from '../lib/repo'
import { loadRegionChoice, pinnedFirst } from '../lib/regionSetup'

export function Settings() {
  const { uid, settings, budget, contributions, rates, hideBalances, setHideBalances, user } = useApp()
  const regionChoice = useMemo(() => loadRegionChoice(uid), [uid])
  const [pendingCurrency, setPendingCurrency] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function confirmCurrencyChange() {
    if (!pendingCurrency) return
    const from = settings.mainCurrency
    const to = pendingCurrency
    const conv = (v: number) => convert(v, from, to, rates)
    const limits: Record<string, number> = {}
    for (const [k, v] of Object.entries(budget.categoryLimits)) {
      const c = conv(v)
      if (c === null) {
        setError(t('mevcut_tutarlari_cevirmek_icin'))
        return
      }
      limits[k] = Math.round(c * 100) / 100
    }
    const target = conv(budget.savingsTarget)
    const current = conv(budget.savingsCurrent)
    const monthly = conv(budget.monthlyLimit ?? 0)
    if (target === null || current === null || monthly === null) {
      setError(t('mevcut_tutarlari_cevirmek_icin'))
      return
    }
    const newContributions = contributions.map((c) => ({ ...c, amount: Math.round((conv(c.amount) ?? c.amount) * 100) / 100 }))
    void changeMainCurrency(
      uid,
      to,
      {
        categoryLimits: limits,
        savingsTarget: Math.round(target * 100) / 100,
        savingsCurrent: Math.round(current * 100) / 100,
        monthlyLimit: Math.round(monthly * 100) / 100,
      },
      newContributions,
    )
    setPendingCurrency(null)
    setError(null)
  }

  return (
    <div className="max-w-2xl space-y-5">
      <section className="card p-5 space-y-4">
        <h3 className="font-bold">{t('web_shared_settings')}</h3>
        <p className="text-xs text-gf-secondary -mt-2">{t('web_shared_settings_hint')}</p>

        <div>
          <label className="label" htmlFor="main-currency">{t('ana_para_birimi')}</label>
          <select
            id="main-currency"
            className="input"
            value={pendingCurrency ?? settings.mainCurrency}
            onChange={(e) => setPendingCurrency(e.target.value === settings.mainCurrency ? null : e.target.value)}
          >
            {/* İlk açılışta seçilen para birimi en üstte, kalanı kullanım sırasıyla. */}
            {pinnedFirst(CURRENCIES, CURRENCIES.find((c) => c.code === regionChoice?.currency), (a, b) => a.code === b.code).map((c) => (
              <option key={c.code} value={c.code}>{c.symbol} {currencyName(c.code)} ({c.code})</option>
            ))}
          </select>
          {pendingCurrency && (
            <div className="mt-3 rounded-xl border border-gf-orange/40 bg-gf-orange/10 p-3 text-xs space-y-2">
              <p className="font-semibold">{t('ana_para_birimi_2', settings.mainCurrency, pendingCurrency)}</p>
              <p>{t('kategori_limitlerin_ve_birikim', pendingCurrency)}</p>
              <p>{t('eski_islemlerin_olarak_kalir', settings.mainCurrency, pendingCurrency, pendingCurrency)}</p>
              {error && <p className="text-gf-red">{error}</p>}
              <div className="flex gap-2">
                <button type="button" className="btn-primary py-1.5" onClick={confirmCurrencyChange}>{t('uygula')}</button>
                <button type="button" className="btn-ghost py-1.5" onClick={() => { setPendingCurrency(null); setError(null) }}>{t('vazgec')}</button>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="label" htmlFor="country">{t('ulke')}</label>
          <select id="country" className="input" value={settings.country} onChange={(e) => void saveSettings(uid, { country: e.target.value })}>
            {!COUNTRIES.some((c) => c.tag === settings.country) && <option value={settings.country}>{settings.country}</option>}
            {/* İlk açılışta seçilen ülke en üstte, kalanı alfabetik. */}
            {pinnedFirst(
              COUNTRIES.map((c) => ({ tag: c.tag, name: countryName(c.tag) })).sort((a, b) => a.name.localeCompare(b.name, uiLocale())),
              regionChoice ? { tag: regionChoice.country, name: '' } : null,
              (a, b) => a.tag === b.tag,
            )
              .map((c) => (
                <option key={c.tag} value={c.tag}>{c.name}</option>
              ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="start-day">{t('butce_donem_baslangici')}</label>
            <select
              id="start-day"
              className="input"
              value={settings.budgetStartDay}
              onChange={(e) => void saveSettings(uid, { budgetStartDay: Number(e.target.value) })}
            >
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{t('ayin_gunu', d)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="horizon">{t('yaklasan_odemeler')}</label>
            <select
              id="horizon"
              className="input"
              value={settings.storyHorizonDays}
              onChange={(e) => void saveSettings(uid, { storyHorizonDays: Number(e.target.value) })}
            >
              {horizonOptions(settings.storyHorizonDays).map((d) => (
                <option key={d} value={d}>{tp('within_days', d, d)}</option>
              ))}
            </select>
          </div>
        </div>

        <Toggle
          label={t('butce_siniri_uyarilari')}
          checked={settings.budgetAlertsEnabled}
          onChange={(v) => void saveSettings(uid, { budgetAlertsEnabled: v })}
        />
        <Toggle
          label={t('odeme_hatirlaticilari')}
          checked={settings.paymentRemindersEnabled}
          onChange={(v) => void saveSettings(uid, { paymentRemindersEnabled: v })}
        />
      </section>

      <PrivacySection uid={uid} sharePrices={settings.sharePrices} />

      <section className="card p-5 space-y-4">
        <h3 className="font-bold">{t('web_this_device')}</h3>
        <LanguagePicker />
        <ThemePicker />
        <Toggle label={t('bakiyeleri_gizle')} checked={hideBalances} onChange={setHideBalances} />
        <p className="text-xs text-gf-secondary">
          {t('web_signed_in_as', user.email ?? '')}
          {rates && <> · {t('doviz_kurlari')}: {new Date(rates.updatedAt).toLocaleString(uiLocale())} (ExchangeRate-API)</>}
        </p>
      </section>

      <BackupSection />

      <DeleteAccount user={user} uid={uid} />
    </div>
  )
}

/**
 * Gizlilik: fişten fiyatların ortak listeye isimsiz paylaşılması (cihazlar arası ortak ayar; tarama
 * telefonda yapıldığı için web yalnızca onayı değiştirir), fiş tarama hakkı özeti ve ürün aramasının şehri.
 */
function PrivacySection({ uid, sharePrices }: { uid: string; sharePrices: boolean }) {
  const credits = useScanCreditsText()
  return (
    <section className="card p-5 space-y-4">
      <h3 className="font-bold">{t('gizlilik')}</h3>
      <Toggle
        label={t('share_prices_setting')}
        description={t('share_prices_setting_desc')}
        checked={sharePrices}
        onChange={(v) => void saveSettings(uid, { sharePrices: v })}
      />
      <div className="border-t border-gf-divider pt-4">
        <div className="text-sm font-semibold">{t('market_prices_title')}</div>
        {credits ? (
          <p className="text-sm mt-1">
            {credits.title}
            {credits.detail && <span className="text-gf-secondary"> · {credits.detail}</span>}
          </p>
        ) : (
          <div className="skeleton h-5 w-48 mt-1" />
        )}
        <p className="text-xs text-gf-secondary mt-1">{t('web_scan_credits_hint')}</p>
      </div>
      <CityField id="settings-city" />
    </section>
  )
}

/** Tema modu (Android: Ayarlar → Tema → Tema modu). Cihaza özeldir; seçim hemen uygulanır. */
function ThemePicker() {
  const [mode, setMode] = useState<ThemeMode>(themeMode)
  const options: { value: ThemeMode; label: string }[] = [
    { value: 'system', label: t('tema_modu_sistem') },
    { value: 'light', label: t('tema_modu_acik') },
    { value: 'dark', label: t('tema_modu_koyu') },
  ]
  return (
    <div>
      <span className="label">{t('tema_modu')}</span>
      <div className="grid grid-cols-3 bg-gf-bg p-1 rounded-xl border border-gf-divider" role="radiogroup" aria-label={t('tema_modu')}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={mode === o.value}
            onClick={() => {
              setMode(o.value)
              setThemeMode(o.value)
            }}
            className={`py-1.5 text-sm font-semibold rounded-lg ${mode === o.value ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Arayüz dili (Android: Ayarlar → Uygulama Dili). Cihaza özeldir; seçince sayfa yeni dille yeniden yüklenir. */
function LanguagePicker() {
  const current = languageSetting()
  return (
    <div>
      <label className="label" htmlFor="language">{t('uygulama_dili')}</label>
      <select
        id="language"
        className="input"
        value={current ?? ''}
        onChange={(e) => setLanguageSetting((e.target.value || null) as Language | null)}
      >
        <option value="">{t('cihaz_dili', languageName(deviceLanguage()))}</option>
        {LANGUAGES.map((code) => (
          <option key={code} value={code}>{languageName(code)}</option>
        ))}
      </select>
    </div>
  )
}

/**
 * Hesabı ve buluttaki bütün verileri kalıcı olarak siler (uygulama mağazalarının istediği
 * uygulama içi silme). Firebase yakın zamanda giriş istediği için önce yeniden doğrulanır.
 */
function DeleteAccount({ user, uid }: { user: User; uid: string }) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const usesPassword = user.providerData.some((p) => p.providerId === 'password')
  const usesGoogle = user.providerData.some((p) => p.providerId === 'google.com')
  const confirmWord = t('web_delete_confirm_word')

  async function run() {
    setError(null)
    setBusy(true)
    try {
      if (usesPassword) {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', password))
      } else if (usesGoogle) {
        await reauthenticateWithPopup(user, new GoogleAuthProvider())
      }
      // Önce aileden çıkılır (tek üyeyse aile silinir), sonra kişisel veri.
      await leaveAllHouseholds(uid)
      await deleteAllUserData(uid)
      await deleteUser(user)
      // Bu tarayıcıdaki çevrimdışı kopya da silinir.
      await terminate(db).catch(() => undefined)
      await clearIndexedDbPersistence(db).catch(() => undefined)
      window.location.reload()
    } catch (err) {
      const code = (err as { code?: string }).code ?? ''
      setError(
        code === 'auth/invalid-credential' || code === 'auth/wrong-password'
          ? t('web_wrong_password')
          : code === 'auth/popup-closed-by-user'
            ? t('web_google_popup_closed')
            : t('hesap_silinemedi'),
      )
      setBusy(false)
    }
  }

  return (
    <section className="card p-5 space-y-3 border border-gf-red/30">
      <h3 className="font-bold text-gf-red">{t('hesabi_sil')}</h3>
      <p className="text-xs text-gf-secondary">{t('hesabi_sil_uyari')}</p>
      {!open ? (
        <button type="button" className="btn-ghost py-1.5 text-gf-red" onClick={() => setOpen(true)}>
          {t('hesabi_sil')}
        </button>
      ) : (
        <div className="space-y-3">
          {!usesPassword && usesGoogle && <p className="text-xs text-gf-secondary">{t('hesap_silme_google')}</p>}
          {usesPassword && (
            <input
              type="password"
              className="input w-full"
              placeholder={t('hesap_silme_sifre')}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          <input
            className="input w-full"
            placeholder={t('web_type_to_confirm', confirmWord)}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          {error && <p className="text-xs text-gf-red">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary py-1.5 bg-gf-red"
              disabled={busy || confirmText.trim().toLocaleUpperCase(uiLocale()) !== confirmWord.toLocaleUpperCase(uiLocale()) || (usesPassword && !password)}
              onClick={() => void run()}
            >
              {busy ? t('drive_isleniyor') : t('kalici_olarak_sil')}
            </button>
            <button type="button" className="btn-ghost py-1.5" disabled={busy} onClick={() => { setOpen(false); setError(null) }}>
              {t('vazgec')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function Toggle({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
      {description ? (
        <span className="min-w-0">
          <span className="block">{label}</span>
          <span className="block text-xs text-gf-secondary mt-0.5">{description}</span>
        </span>
      ) : (
        label
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`w-11 h-6 shrink-0 rounded-full relative transition ${checked ? 'bg-gf-green' : 'bg-gf-divider'}`}
      >
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${checked ? 'left-5.5' : 'left-0.5'}`} />
      </button>
    </label>
  )
}

/** Telefondakiyle ve Yaklaşan Ödemeler sayfasıyla aynı seçenekler; eskiden kaydedilmiş başka bir değer de listede kalır. */
function horizonOptions(current: number): number[] {
  return [...new Set([3, 7, 14, 30, current])].sort((a, b) => a - b)
}
