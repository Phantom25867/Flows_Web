import { beforeAll, describe, expect, it } from 'vitest'
import { setDictionary } from '../i18n'
import trDict from '../i18n/locales/tr.json'
import {
  type FamilyTransaction,
  MAX_FORMER_NAMES,
  canEditFamilyLimits,
  canEditFamilyTx,
  familyCsv,
  formerNameToKeep,
  clampPeriodStartDay,
  familyCopyOf,
  familyLimitState,
  familyStartDay,
  familyTransactionFromDoc,
  generateInviteCode,
  householdFromDoc,
  memberName,
  nextOwner,
  normalizeInviteCode,
  summarizeFamily,
} from './family'

const tx = (p: Partial<FamilyTransaction>): FamilyTransaction => ({
  id: 'x', title: '', amount: 10, currencyCode: 'TRY', type: 'EXPENSE', categoryId: 'exp_dining', subCategoryId: null,
  accountId: 'family', timestamp: 100, note: '', paymentMethod: 'CASH', isAiScanned: false, isRecurring: false,
  recurringPeriod: null, recurringDayOfWeek: 1, recurringDayOfMonth: 1, recurringId: null, createdBy: 'a', ...p,
})

// Metin beklentileri Türkçe arayüze göre yazıldı.
beforeAll(() => setDictionary('tr', trDict))

describe('aile', () => {
  it('davet kodu kurallara uyar', () => {
    for (let i = 0; i < 200; i++) expect(generateInviteCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/)
    expect(generateInviteCode(() => 0)).toBe('AAAAAA')
    expect(generateInviteCode(() => 0.9999999)).toBe('999999')
  })

  it('yazılan kodu düzeltir', () => {
    expect(normalizeInviteCode(' abc-def ')).toBe('ABCDEF')
    expect(normalizeInviteCode('ABCDE1')).toBeNull()
    expect(normalizeInviteCode('ABCD')).toBeNull()
  })

  it('aile belgesini okur', () => {
    expect(householdFromDoc('h', { ownerUid: 'a', memberUids: [] })).toBeNull()
    const h = householdFromDoc('h', { name: 'Ev', ownerUid: 'a', memberUids: ['a', 'b'], memberNames: { a: 'Ali' }, mainCurrency: 'eur' })!
    expect(h.mainCurrency).toBe('EUR')
    expect(memberName(h, 'a')).toBe('Ali')
    expect(memberName(h, 'b')).toBe('Üye')
    expect(memberName(h, 'z')).toBe('Eski üye')
    expect(nextOwner(h, 'a')).toBe('b')
    expect(nextOwner({ ...h, memberUids: ['a'] }, 'a')).toBeNull()
  })

  it('transferleri aile kaydı saymaz', () => {
    expect(familyTransactionFromDoc('t', { type: 'TRANSFER', amount: 1, categoryId: 'c', timestamp: 1 })).toBeNull()
    expect(familyTransactionFromDoc('t', { type: 'EXPENSE', amount: 1, categoryId: 'c', timestamp: 1, createdBy: 'b' })?.createdBy).toBe('b')
  })

  it('dönem özetini ve limitleri hesaplar', () => {
    const list = [
      tx({ id: '1', amount: 100, createdBy: 'a' }),
      tx({ id: '2', amount: 50, createdBy: 'b', categoryId: 'exp_housing' }),
      tx({ id: '3', amount: 500, type: 'INCOME', createdBy: 'a' }),
      tx({ id: '4', amount: 5, currencyCode: 'USD' }),
      tx({ id: '5', amount: 999, timestamp: 5000 }),
    ]
    const s = summarizeFamily(list, 0, 1000, (a, from) => (from === 'TRY' ? a : null))
    expect(s.income).toBe(500)
    expect(s.expense).toBe(150)
    expect(s.expenseByMember).toEqual({ a: 100, b: 50 })
    expect(s.unconverted).toBe(1)
    const st = familyLimitState({ categoryLimits: { exp_dining: 80, exp_housing: 100 }, savingsTarget: 0, savingsCurrent: 0 }, s)
    expect(st).toEqual({ total: 180, spent: 150, left: 30, over: 1 })
  })
})

describe('aile v2', () => {
  const h = householdFromDoc('h1', { ownerUid: 'a', memberUids: ['a', 'b', 'c'], periodStartDay: 15 })!

  it('dönem başlangıcı: 1..28 tam sayı, yoksa üyenin kendi günü', () => {
    expect(h.periodStartDay).toBe(15)
    expect(familyStartDay(h, 1)).toBe(15)
    const old = householdFromDoc('h2', { ownerUid: 'a', memberUids: ['a'] })!
    expect(old.periodStartDay).toBeNull()
    expect(familyStartDay(old, 7)).toBe(7)
    expect(householdFromDoc('h3', { ownerUid: 'a', memberUids: ['a'], periodStartDay: 29 })!.periodStartDay).toBeNull()
    expect(householdFromDoc('h4', { ownerUid: 'a', memberUids: ['a'], periodStartDay: 2.5 })!.periodStartDay).toBeNull()
    expect(clampPeriodStartDay(31)).toBe(28)
    expect(clampPeriodStartDay(0)).toBe(1)
  })

  it('kaydı ekleyen ya da yönetici düzenler', () => {
    expect(canEditFamilyTx(h, { createdBy: 'b' }, 'b')).toBe(true)
    expect(canEditFamilyTx(h, { createdBy: 'b' }, 'a')).toBe(true)
    expect(canEditFamilyTx(h, { createdBy: 'b' }, 'c')).toBe(false)
  })

  it('aileye kopya: yerleşik kategori korunur, özel kategori genele düşer, transfer gitmez', () => {
    const p = { ...tx({ categoryId: 'exp_dining', subCategoryId: 'exp_dining_cafes', isRecurring: true, recurringPeriod: 'MONTHLY' as const, recurringId: 'r1', accountId: 'default', isAiScanned: true }) }
    const c = familyCopyOf(p, 'n1', 'b')!
    expect(c).toMatchObject({ id: 'n1', accountId: 'family', categoryId: 'exp_dining', subCategoryId: 'exp_dining_cafes', createdBy: 'b', isRecurring: false, recurringPeriod: null, recurringId: null, isAiScanned: false, amount: 10 })
    expect(familyCopyOf({ ...p, categoryId: 'custom_x', subCategoryId: 'custom_sub_y' }, 'n2', 'b')).toMatchObject({ categoryId: 'exp_general', subCategoryId: null })
    expect(familyCopyOf({ ...p, type: 'INCOME', categoryId: 'custom_x' }, 'n3', 'b')).toMatchObject({ categoryId: 'inc_other' })
    expect(familyCopyOf({ ...p, subCategoryId: 'exp_housing_dues' }, 'n4', 'b')!.subCategoryId).toBeNull()
    expect(familyCopyOf({ ...p, type: 'TRANSFER' }, 'n5', 'b')).toBeNull()
  })
})

describe('aile v3', () => {
  const base = { name: 'Ev', ownerUid: 'a', memberUids: ['a', 'b'], memberNames: { a: 'Ali', b: 'Banu' }, mainCurrency: 'TRY' }

  it('ayrılan üyenin adı eski üye adıyla görünür', () => {
    const h = householdFromDoc('h', { ...base, formerNames: { c: 'Cem', bad: 5 } })!
    expect(h.formerNames).toEqual({ c: 'Cem' })
    expect(memberName(h, 'c')).toBe('Cem (eski üye)')
    expect(memberName(h, 'z')).toBe('Eski üye')
    // Geri dönen üye kendi adıyla görünür.
    const back = householdFromDoc('h', { ...base, memberUids: ['a', 'b', 'c'], memberNames: { ...base.memberNames, c: 'Cem K' }, formerNames: { c: 'Cem' } })!
    expect(memberName(back, 'c')).toBe('Cem K')
  })

  it('saklanacak eski üye adı', () => {
    const h = householdFromDoc('h', base)!
    expect(formerNameToKeep(h, 'b')).toBe('Banu')
    expect(formerNameToKeep(h, 'x')).toBeNull()
    const full = householdFromDoc('h', {
      ...base,
      formerNames: Object.fromEntries(Array.from({ length: MAX_FORMER_NAMES }, (_, i) => [`u${i}`, 'X'])),
    })!
    expect(formerNameToKeep(full, 'b')).toBeNull()
    expect(formerNameToKeep({ ...full, formerNames: { ...full.formerNames, b: 'eski' } }, 'b')).toBe('Banu')
  })

  it('limitleri yalnızca yönetici değiştirir', () => {
    const h = householdFromDoc('h', base)!
    expect(canEditFamilyLimits(h, 'a')).toBe(true)
    expect(canEditFamilyLimits(h, 'b')).toBe(false)
  })

  it('CSV: başlık, tarih sırası, ekleyen ve kaçış', () => {
    const h = householdFromDoc('h', { ...base, formerNames: { c: 'Cem' } })!
    const csv = familyCsv(h, [
      tx({ id: '2', timestamp: new Date(2026, 11, 5).getTime(), title: 'Market "büyük"', amount: 12.5, createdBy: 'b' }),
      tx({ id: '1', timestamp: new Date(2026, 11, 1).getTime(), type: 'INCOME', categoryId: 'inc_salary', amount: 1000, createdBy: 'c' }),
    ])
    const lines = csv.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('"Ekleyen"')
    expect(lines[1]).toMatch(/^"2026-12-01";"Gelir"/)
    expect(lines[1]).toContain('"Cem (eski üye)"')
    expect(lines[2]).toContain('"Market ""büyük"""')
    expect(lines[2]).toContain('"12,5"')
    expect(lines[2]).toContain('"Banu"')
  })
})
