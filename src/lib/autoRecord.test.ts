import { describe, expect, it } from 'vitest'
import { pendingRecurringOccurrences } from './autoRecord'
import { stopRecurringPlan } from './budget'
import type { Transaction } from './model'

// Android RecurringAutoRecordTest ile aynı durumlar.
const at = (y: number, m: number, d: number, h = 10) => new Date(y, m, d, h, 0, 0, 0).getTime()

function rent(ts: number, id = 'rent'): Transaction {
  return {
    id, title: 'Kira', amount: 1000, currencyCode: 'TRY', type: 'EXPENSE', categoryId: 'exp_housing', subCategoryId: null,
    accountId: 'default', timestamp: ts, note: '', paymentMethod: 'CASH', isAiScanned: false, isRecurring: true,
    recurringPeriod: 'MONTHLY', recurringDayOfWeek: 1, recurringDayOfMonth: 5, recurringId: 'rent',
  }
}

const DEC = 11
const OCT = 9
const NOV = 10

describe('pendingRecurringOccurrences', () => {
  it('aylık ödeme gününde kaydedilir', () => {
    const out = pendingRecurringOccurrences([rent(at(2026, OCT, 5))], at(2026, DEC, 16), 1)
    expect(out).toHaveLength(1)
    expect(out[0].id).toBe('auto_rent_20261205')
    expect(out[0].timestamp).toBe(at(2026, DEC, 5))
    expect(out[0].recurringId).toBe('rent')
  })

  it('gününden önce kaydedilmez', () => {
    expect(pendingRecurringOccurrences([rent(at(2026, OCT, 5))], at(2026, DEC, 4), 1)).toEqual([])
  })

  it('bu ay elle ödendiyse yeniden kaydedilmez', () => {
    const list = [rent(at(2026, OCT, 5)), rent(at(2026, DEC, 7), 'manual')]
    expect(pendingRecurringOccurrences(list, at(2026, DEC, 16), 1)).toEqual([])
  })

  it('ilk ay planın kendisi sayılır', () => {
    expect(pendingRecurringOccurrences([rent(at(2026, DEC, 2))], at(2026, DEC, 16), 1)).toEqual([])
  })

  it('silinen otomatik kayıt silinmiş kalır', () => {
    expect(pendingRecurringOccurrences([rent(at(2026, OCT, 5))], at(2026, DEC, 16), 1, new Set(['auto_rent_20261205']))).toEqual([])
  })

  it('haftalık plan geçen her haftanın gününü doldurur', () => {
    // 1 Aralık 2026 Salı; plan Pazartesi (Android DAY_OF_WEEK 2): 7 ve 14 Aralık.
    const gym: Transaction = { ...rent(at(2026, NOV, 2), 'gym'), recurringPeriod: 'WEEKLY', recurringDayOfWeek: 2, recurringId: 'gym' }
    const out = pendingRecurringOccurrences([gym], at(2026, DEC, 16), 1)
    expect(new Set(out.map((t) => t.id))).toEqual(new Set(['auto_gym_20261207', 'auto_gym_20261214']))
  })

  it('durdurulmuş plan ve transfer yok sayılır', () => {
    expect(pendingRecurringOccurrences([{ ...rent(at(2026, OCT, 5)), isRecurring: false, recurringId: null }], at(2026, DEC, 16), 1)).toEqual([])
    expect(pendingRecurringOccurrences([{ ...rent(at(2026, OCT, 5)), type: 'TRANSFER' }], at(2026, DEC, 16), 1)).toEqual([])
  })

  it('bütçe dönemi başlangıç gününe göre bakılır', () => {
    // Dönem 15'inde başlar: 16 Aralık'ta dönem 15 Ara–14 Oca; ayın 5'i bu dönemde henüz gelmedi.
    expect(pendingRecurringOccurrences([rent(at(2026, OCT, 5))], at(2026, DEC, 16), 15)).toEqual([])
  })

  it('tekrar kapatılınca planın bütün kayıtları sonlanır, otomatik kayıt üretilmez', () => {
    const list = [rent(at(2026, OCT, 5)), rent(at(2026, NOV, 5), 'nov'), rent(at(2026, NOV, 9), 'other')]
    list[2] = { ...list[2], recurringId: 'baska' }
    // Kullanıcı en yeni kaydın tekrarını kapattı; diğer kayıtlar da kapanmalı.
    const edited = { ...list[1], isRecurring: false, recurringPeriod: null, recurringId: null }
    const others = stopRecurringPlan(list, 'rent', 'nov')
    expect(others.map((t) => t.id)).toEqual(['rent'])
    expect(others[0]).toMatchObject({ isRecurring: false, recurringPeriod: null, recurringId: null })
    expect(pendingRecurringOccurrences([...others, edited], at(2026, DEC, 16), 1)).toEqual([])
    // Kapatılmasaydı eski kayıt planı sürdürürdü.
    expect(pendingRecurringOccurrences([list[0], edited], at(2026, DEC, 16), 1).map((t) => t.id)).toEqual(['auto_rent_20261205'])
  })
})
