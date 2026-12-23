import { describe, expect, it } from 'vitest'
import { format, pluralKey } from './format'
import en from './locales/en.json'
import ko from './locales/ko.json'
import pl from './locales/pl.json'
import tr from './locales/tr.json'

// Kaynak dosyalar metin olarak (Vite özelliği; Node türlerine gerek yok).
const SOURCES = import.meta.glob<string>(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true })

describe('çeviriler', () => {
  it('koddaki her anahtar sözlükte var', () => {
    const missing: string[] = []
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20)
    for (const [file, code] of Object.entries(SOURCES)) {
      for (const m of code.matchAll(/\b(?:t|tr|tp)\(\s*'([a-z0-9_]+)'/g)) {
        const key = m[1]
        const found = key in tr || `${key}#other` in tr
        if (!found) missing.push(`${file}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('yerleşik kategorilerin adları her dilde var', async () => {
    const { BUILT_IN_CATEGORIES } = await import('../lib/builtInCategories')
    for (const dict of [tr, en, ko] as Record<string, string>[]) {
      for (const c of BUILT_IN_CATEGORIES) {
        expect(dict[c.id]).toBeTruthy()
        for (const s of c.subcategories) expect(dict[s.id]).toBeTruthy()
      }
    }
  })

  it('ana ekran kartlarının adları her dilde var', async () => {
    const { DASHBOARD_CARDS } = await import('../lib/dashboardCards')
    for (const dict of [tr, en, ko, pl] as Record<string, string>[]) {
      for (const c of DASHBOARD_CARDS) {
        expect(dict[c.title]).toBeTruthy()
        expect(dict[c.description]).toBeTruthy()
      }
    }
  })

  it('belirteçleri doldurur', () => {
    expect(format('Kalan: %1$s (limit %2$s).', ['₺5', '₺10'])).toBe('Kalan: ₺5 (limit ₺10).')
    expect(format('Ay %%%1$s tamamlandı', [40])).toBe('Ay %40 tamamlandı')
  })

  it('dilin çoğul kuralını kullanır', () => {
    expect(pluralKey(en, 'islem_silindi', 1, 'en')).toBe('islem_silindi#one')
    expect(pluralKey(en, 'islem_silindi', 3, 'en')).toBe('islem_silindi#other')
    expect(pluralKey(pl, 'islem_secildi', 3, 'pl')).toBe('islem_secildi#few')
    expect(pluralKey(pl, 'islem_secildi', 5, 'pl')).toBe('islem_secildi#many')
    expect(pluralKey(ko, 'islem_secildi', 1, 'ko')).toBe('islem_secildi#other')
  })
})

describe('Çince dil seçimi', () => {
  it('yazı sistemine, yoksa bölgeye göre ayrılır', async () => {
    const { chineseVariant } = await import('./index')
    expect(chineseVariant('zh-CN')).toBe('zh-Hans')
    expect(chineseVariant('zh')).toBe('zh-Hans')
    expect(chineseVariant('zh-TW')).toBe('zh-Hant')
    expect(chineseVariant('zh-HK')).toBe('zh-Hant')
    expect(chineseVariant('zh-Hans-HK')).toBe('zh-Hans')
    expect(chineseVariant('zh-Hant-MO')).toBe('zh-Hant')
    expect(chineseVariant('nl-NL')).toBeNull()
  })
})
