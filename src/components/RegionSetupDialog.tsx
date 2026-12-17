import { Check } from 'lucide-react'
import { useMemo, useState } from 'react'
import { t, uiLocale } from '../i18n'
import { COUNTRIES, countryForLanguages, countryName } from '../lib/countries'
import { CURRENCIES, currencyName } from '../lib/currency'
import { pinnedFirst, type RegionChoice } from '../lib/regionSetup'

const browserLanguages = (): readonly string[] =>
  typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]

/**
 * İlk açılışta bölgesel ayarlar: önce ülke (tarayıcı dilinden tahmin edilen ülke seçili ve en başta),
 * sonra para birimi (seçilen ülkenin para birimi seçili ve başta, kalanı kullanım sırasıyla).
 * Web'de uygulamanın indirildiği mağaza yok; en yakın işaret tarayıcı dilidir.
 */
export function RegionSetupDialog({ onDone }: { onDone: (choice: RegionChoice) => void }) {
  const guessed = useMemo(() => countryForLanguages(browserLanguages()), [])
  const [step, setStep] = useState<'country' | 'currency'>('country')
  const [country, setCountry] = useState(guessed.tag)
  const [currency, setCurrency] = useState(guessed.currency)

  const countries = useMemo(() => {
    const sorted = COUNTRIES.map((c) => ({ tag: c.tag, name: countryName(c.tag) })).sort((a, b) => a.name.localeCompare(b.name, uiLocale()))
    return pinnedFirst(sorted, { tag: guessed.tag, name: '' }, (a, b) => a.tag === b.tag)
  }, [guessed.tag])
  const countryCurrency = COUNTRIES.find((c) => c.tag === country)?.currency ?? guessed.currency
  const currencies = pinnedFirst(CURRENCIES, CURRENCIES.find((c) => c.code === countryCurrency), (a, b) => a.code === b.code)

  const title = step === 'country' ? t('ulke_secin') : t('para_birimi_secin')

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="card w-full sm:max-w-md max-h-[92dvh] flex flex-col p-5 sm:p-6 rounded-b-none sm:rounded-b-2xl">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-xs text-gf-secondary mt-1 mb-4">
          {t(step === 'country' ? 'region_setup_country_hint' : 'region_setup_currency_hint')}
        </p>
        <ul className="flex-1 min-h-0 overflow-y-auto space-y-1 -mx-1 px-1">
          {step === 'country'
            ? countries.map((c) => (
                <Row key={c.tag} label={c.name} selected={c.tag === country} onClick={() => setCountry(c.tag)} />
              ))
            : currencies.map((c) => (
                <Row key={c.code} label={`${c.symbol}  ${currencyName(c.code)} (${c.code})`} selected={c.code === currency} onClick={() => setCurrency(c.code)} />
              ))}
        </ul>
        <div className="flex justify-end gap-2 pt-4 pb-1">
          {step === 'currency' && (
            <button type="button" className="btn-ghost" onClick={() => setStep('country')}>{t('geri')}</button>
          )}
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              if (step === 'country') {
                // Ülke değişince önerilen para birimi de o ülkeninki olur.
                setCurrency(countryCurrency)
                setStep('currency')
              } else {
                onDone({ country, currency })
              }
            }}
          >
            {step === 'country' ? t('devam_et') : t('tamam')}
          </button>
        </div>
      </div>
    </div>
  )
}

function Row({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-left transition hover:bg-gf-bg ${
          selected ? 'text-gf-green font-semibold' : ''
        }`}
      >
        <span>{label}</span>
        {selected && <Check size={18} className="text-gf-green shrink-0" />}
      </button>
    </li>
  )
}
