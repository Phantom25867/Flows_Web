import { describe, expect, it } from 'vitest'
import builtInCategoryNames from '../i18n/builtInCategoryNames.json'
import { editableTitle, shownTitle } from './categories'

// Android TransactionTitleTest ile aynı durumlar.
describe('başlık gösterimi', () => {
  const builtIn = new Set(['Salary', 'Maaş', 'Food & Dining', 'Beslenme'])

  it('boş başlık kategori adını gösterir', () => {
    expect(shownTitle('', 'Maaş', builtIn)).toBe('Maaş')
    expect(shownTitle('   ', 'Maaş', builtIn)).toBe('Maaş')
  })

  it('eski İngilizce kategori adı güncel dilde gösterilir', () => {
    expect(shownTitle('Food & Dining', 'Beslenme', builtIn)).toBe('Beslenme')
    expect(shownTitle('Salary', 'Maaş', builtIn)).toBe('Maaş')
  })

  it('kullanıcının metni olduğu gibi kalır', () => {
    expect(shownTitle(' Market alışverişi ', 'Beslenme', builtIn)).toBe('Market alışverişi')
    expect(shownTitle('Salary bonusu', 'Maaş', builtIn)).toBe('Salary bonusu')
  })

  it('düzenleme formu yerleşik adı boş gösterir', () => {
    expect(editableTitle('Food & Dining', builtIn)).toBe('')
    expect(editableTitle('  ', builtIn)).toBe('')
    expect(editableTitle('Market', builtIn)).toBe('Market')
  })

  it('üretilen liste tüm dillerdeki yerleşik adları içerir', () => {
    expect(builtInCategoryNames).toContain('Salary')
    expect(builtInCategoryNames).toContain('Maaş')
    expect(shownTitle('Salary', 'Maaş')).toBe('Maaş')
  })
})
