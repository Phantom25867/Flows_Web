import { beforeAll, describe, expect, it } from 'vitest'
import { setDictionary } from '../i18n'
import trDict from '../i18n/locales/tr.json'
import {
  type FamilyTransaction,
  familyLimitState,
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
