import { useState } from 'react'
import { useApp } from '../AppContext'
import { COUNTRIES } from '../lib/countries'
import { CURRENCIES, convert } from '../lib/currency'
import { changeMainCurrency, saveSettings } from '../lib/repo'

export function Settings() {
  const { uid, settings, budget, contributions, rates, hideBalances, setHideBalances, user } = useApp()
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
        setError('Döviz kurları alınamadı; limitler çevrilemiyor. İnternet bağlantınızı kontrol edin.')
        return
      }
      limits[k] = Math.round(c * 100) / 100
    }
    const target = conv(budget.savingsTarget)
    const current = conv(budget.savingsCurrent)
    if (target === null || current === null) {
      setError('Döviz kurları alınamadı; birikim tutarları çevrilemiyor.')
      return
    }
    const newContributions = contributions.map((c) => ({ ...c, amount: Math.round((conv(c.amount) ?? c.amount) * 100) / 100 }))
    void changeMainCurrency(
      uid,
      to,
      { categoryLimits: limits, savingsTarget: Math.round(target * 100) / 100, savingsCurrent: Math.round(current * 100) / 100 },
      newContributions,
    )
    setPendingCurrency(null)
    setError(null)
  }

  return (
    <div className="max-w-2xl space-y-5">
      <section className="card p-5 space-y-4">
        <h3 className="font-bold">Ortak ayarlar</h3>
        <p className="text-xs text-gf-secondary -mt-2">Bu ayarlar telefondaki uygulamayla eşitlenir.</p>

        <div>
          <label className="label" htmlFor="main-currency">Ana para birimi</label>
          <select
            id="main-currency"
            className="input"
            value={pendingCurrency ?? settings.mainCurrency}
            onChange={(e) => setPendingCurrency(e.target.value === settings.mainCurrency ? null : e.target.value)}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.symbol} {c.name} ({c.code})</option>
            ))}
          </select>
          {pendingCurrency && (
            <div className="mt-3 rounded-xl border border-gf-orange/40 bg-gf-orange/10 p-3 text-xs space-y-2">
              <p>
                Ana para birimi {settings.mainCurrency} → {pendingCurrency} olacak. Kategori limitleri ve birikim tutarları güncel kurla çevrilir.
                İşlemler kendi para birimlerinde kalır, toplamlar yeni birimde gösterilir.
              </p>
              {error && <p className="text-gf-red">{error}</p>}
              <div className="flex gap-2">
                <button type="button" className="btn-primary py-1.5" onClick={confirmCurrencyChange}>Değiştir</button>
                <button type="button" className="btn-ghost py-1.5" onClick={() => { setPendingCurrency(null); setError(null) }}>Vazgeç</button>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="label" htmlFor="country">Ülke (sayı biçimi)</label>
          <select id="country" className="input" value={settings.country} onChange={(e) => void saveSettings(uid, { country: e.target.value })}>
            {!COUNTRIES.some((c) => c.tag === settings.country) && <option value={settings.country}>{settings.country}</option>}
            {COUNTRIES.map((c) => (
              <option key={c.tag} value={c.tag}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="start-day">Bütçe dönemi başlangıç günü</label>
            <select
              id="start-day"
              className="input"
              value={settings.budgetStartDay}
              onChange={(e) => void saveSettings(uid, { budgetStartDay: Number(e.target.value) })}
            >
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>Ayın {d}. günü</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="horizon">Yaklaşan ödemeler</label>
            <select
              id="horizon"
              className="input"
              value={settings.storyHorizonDays}
              onChange={(e) => void saveSettings(uid, { storyHorizonDays: Number(e.target.value) })}
            >
              {[3, 5, 7, 10, 14, 21, 30].map((d) => (
                <option key={d} value={d}>{d} gün içinde</option>
              ))}
            </select>
          </div>
        </div>

        <Toggle
          label="Bütçe uyarıları (telefonda bildirim)"
          checked={settings.budgetAlertsEnabled}
          onChange={(v) => void saveSettings(uid, { budgetAlertsEnabled: v })}
        />
        <Toggle
          label="Ödeme hatırlatıcıları (telefonda bildirim)"
          checked={settings.paymentRemindersEnabled}
          onChange={(v) => void saveSettings(uid, { paymentRemindersEnabled: v })}
        />
      </section>

      <section className="card p-5 space-y-4">
        <h3 className="font-bold">Bu cihaz</h3>
        <Toggle label="Bakiyeleri gizle" checked={hideBalances} onChange={setHideBalances} />
        <p className="text-xs text-gf-secondary">
          Oturum: {user.email}
          {rates && <> · Döviz kurları: {new Date(rates.updatedAt).toLocaleString('tr-TR')} (ExchangeRate-API)</>}
        </p>
      </section>
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`w-11 h-6 rounded-full relative transition ${checked ? 'bg-gf-green' : 'bg-gf-divider'}`}
      >
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${checked ? 'left-5.5' : 'left-0.5'}`} />
      </button>
    </label>
  )
}
