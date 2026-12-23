import { describe, expect, it } from 'vitest'
import { decodeBackup, encodeBackup } from './backup'
import type { Transaction } from './model'

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 't1', title: 'Market', amount: 120.5, currencyCode: 'TRY', type: 'EXPENSE', categoryId: 'exp_dining',
  subCategoryId: 'exp_dining_groceries', accountId: 'default', timestamp: 1_700_000_000_000, note: 'not',
  paymentMethod: 'CASH', isAiScanned: false, isRecurring: false, recurringPeriod: null, recurringDayOfWeek: 1,
  recurringDayOfMonth: 1, recurringId: null, transferToAccountId: null, transferToAmount: null, ...over,
})

describe('JSON yedek', () => {
  it('Android biçiminde yazar: bölümler JSON metni, kategori adı enum', () => {
    const root = JSON.parse(encodeBackup({ transactions: [tx()], categoryLimits: { exp_dining: 500 }, mainCurrency: 'TRY' }))
    expect(typeof root.transactions_json).toBe('string')
    const [t] = JSON.parse(root.transactions_json)
    expect(t.category).toBe('DINING')
    expect(t.timestampMillis).toBe(1_700_000_000_000)
    expect(JSON.parse(root.category_limits_json)).toEqual({ DINING: 500 })
    expect(root.main_currency).toBe('TRY')
    expect(root.accounts_json).toBeUndefined()
  })

  it('yazıp okuyunca aynı veriyi verir', () => {
    const transfer = tx({ id: 't2', type: 'TRANSFER', categoryId: 'transfer', subCategoryId: null, transferToAccountId: 'acc', transferToAmount: 3 })
    const recurring = tx({ id: 't3', categoryId: 'custom_expense_x', subCategoryId: null, isRecurring: true, recurringPeriod: 'WEEKLY', recurringId: 't3' })
    const back = decodeBackup(
      encodeBackup({
        transactions: [tx(), transfer, recurring],
        customCategories: [{ id: 'custom_expense_x', type: 'EXPENSE', name: 'Kedi', iconName: 'pets', colorHex: '#FF10B981', sortOrder: 3 }],
        customSubs: [
          { id: 'custom_sub_a', parentCategoryId: 'custom_expense_x', name: 'Mama', iconName: 'category', sortOrder: 0 },
          { id: 'custom_sub_b', parentCategoryId: 'exp_dining', name: 'Fırın', iconName: 'category', sortOrder: 1 },
        ],
        contributions: [{ id: 'c1', amount: 50, timestamp: 1, fromBudget: true }, { id: 'c2', amount: 20, timestamp: 2, fromBudget: false }],
        savingsTarget: 1000,
        savingsCurrent: 50,
      }),
    )!
    expect(back.transactions).toEqual([tx(), transfer, recurring])
    expect(back.customCategories).toHaveLength(1)
    expect(back.customSubs?.map((s) => s.parentCategoryId)).toEqual(['custom_expense_x', 'exp_dining'])
    expect(back.contributions).toEqual([
      { id: 'c1', amount: 50, timestamp: 1, fromBudget: true },
      { id: 'c2', amount: 20, timestamp: 2, fromBudget: false },
    ])
    expect(back.savingsTarget).toBe(1000)
    expect(back.accounts).toBeUndefined()
  })

  it('eski yedekte fromBudget yoksa birikim bütçeden düşülmüş sayılır', () => {
    const back = decodeBackup(JSON.stringify({ savings_contributions_json: JSON.stringify([{ id: 'c1', amount: 10, timestampMillis: 5 }]) }))!
    expect(back.contributions).toEqual([{ id: 'c1', amount: 10, timestamp: 5, fromBudget: true }])
  })

  it('eski yedekte yalnızca enum adı varsa kimliği ondan bulur, tür uymuyorsa Diğer’e düşer', () => {
    const raw = JSON.stringify({
      transactions_json: JSON.stringify([
        { id: 'a', type: 'EXPENSE', amount: 10, category: 'HEALTH' },
        { id: 'b', type: 'INCOME', amount: 10, category: 'HEALTH', categoryId: 'exp_health' },
        { id: 'c', type: 'EXPENSE', amount: -1 },
      ]),
    })
    const back = decodeBackup(raw)!
    expect(back.transactions?.map((t) => t.categoryId)).toEqual(['exp_health', 'inc_other'])
  })

  it('Flows yedeği olmayan ya da bozuk dosyayı reddeder', () => {
    expect(decodeBackup('[]')).toBeNull()
    expect(decodeBackup('{"foo":1}')).toBeNull()
    expect(decodeBackup('{"transactions_json":"{bozuk"}')).toBeNull()
    expect(decodeBackup(JSON.stringify({ transactions_json: JSON.stringify([{ type: 'X', amount: 1 }]) }))).toBeNull()
    expect(decodeBackup(JSON.stringify({ savings_target: 'abc' }))).toBeNull()
  })
})
