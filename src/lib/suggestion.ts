// Ana sayfadaki harcama önerisi kartının hesabı: birikim hedefine göre ayarlanmış günlük, haftalık
// ve dönemlik limitler ile çubuk grafiklerin verisi. Android: data/budget/SpendingSuggestions.kt,
// iOS: Domain/SpendingSuggestion.swift; üçü aynı kuralları uygular.

/** Grafikteki bir çubuk: [start, end) aralığındaki değişken harcamalar. */
export interface SpendingBar {
  start: number
  end: number
  spent: number
  /** Bugünü içeren çubuk. */
  isCurrent: boolean
}

/** Öneri satırında birikim hedefi için gösterilecek durum. */
export type SavingsGoalNote = 'NO_GOAL' | 'GOAL_REACHED' | 'RESERVED' | 'ALREADY_SAVED'

export interface SpendingSuggestion {
  /** Bu dönem birikim hedefi için harcanabilir tutardan ayrıca ayrılan pay. */
  savingsReserve: number
  goalNote: SavingsGoalNote
  /** Dönem sonuna kadar harcanabilir tutar (birikim payı düşülmüş, en az 0). */
  spendable: number
  dailyLimit: number
  /** Önümüzdeki min(7, kalan gün) için harcanabilir tutar. */
  weeklyLimit: number
  /** Haftalık çubukların çizgisi: tam bir hafta için öneri (günlük × 7). */
  weekReference: number
  /** Aylık çubukların çizgisi: dönemin değişken harcama bütçesi (harcanan + kalan). */
  periodBudget: number
  days: SpendingBar[]
  weeks: SpendingBar[]
  months: SpendingBar[]
}

/** Birikim hedefi varken dönem gelirinin en çok bu kadarı birikime ayrılır (50/30/20 kuralının birikim payı). */
export const SAVINGS_SHARE = 0.2
const DAY_BARS = 7
const WEEK_BARS = 5
const MONTH_BARS = 6

/**
 * Birikim hedefi için bu dönem ek olarak ayrılacak tutar: gelirin %20'si, bu dönem kumbaraya
 * zaten konan katkılar düşülerek; hedefe kalan tutarı aşmaz.
 */
export function savingsReserve(income: number, savingsAllocated: number, savingsTarget: number, savingsCurrent: number): number {
  if (savingsTarget <= 0 || income <= 0) return 0
  const leftToGoal = savingsTarget - savingsCurrent
  if (leftToGoal <= 0) return 0
  return Math.max(0, Math.min(income * SAVINGS_SHARE - savingsAllocated, leftToGoal))
}

export function goalNote(savingsTarget: number, savingsCurrent: number, reserve: number): SavingsGoalNote {
  if (savingsTarget <= 0) return 'NO_GOAL'
  if (savingsCurrent >= savingsTarget) return 'GOAL_REACHED'
  if (reserve > 0) return 'RESERVED'
  return 'ALREADY_SAVED'
}

export interface SuggestionInput {
  /** Değişken (tekrarlamayan) giderler: zaman ve ana para birimindeki tutar. */
  variableExpenses: { timestamp: number; amount: number }[]
  income: number
  /** Bütçe özetindeki harcanabilir tutar (gelir − giderler − ödenmemiş tekrarlar − bu dönemki birikim). */
  safeToSpend: number
  variableExpense: number
  savingsAllocated: number
  remainingDays: number
  savingsTarget: number
  savingsCurrent: number
  now: number
  /** Bir anın ait olduğu bütçe döneminin başlangıcı (00:00). */
  periodStartOf: (millis: number) => number
}

const startOfDay = (millis: number) => {
  const d = new Date(millis)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Yaz saati geçişlerinde de doğru gün sınırı için takvimle gün ekler. */
const addDays = (dayStart: number, days: number) => {
  const d = new Date(dayStart)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime()
}

function bar(expenses: SuggestionInput['variableExpenses'], start: number, end: number, isCurrent: boolean): SpendingBar {
  const spent = expenses.filter((e) => e.timestamp >= start && e.timestamp < end).reduce((s, e) => s + e.amount, 0)
  return { start, end, spent, isCurrent }
}

export function computeSuggestion(i: SuggestionInput): SpendingSuggestion {
  const rawReserve = savingsReserve(i.income, i.savingsAllocated, i.savingsTarget, i.savingsCurrent)
  // Harcanabilir tutardan fazlası ayrılamaz.
  const reserve = Math.min(rawReserve, Math.max(0, i.safeToSpend))
  const days = Math.max(1, i.remainingDays)
  const spendable = Math.max(0, i.safeToSpend - reserve)
  const hasIncome = i.income > 0
  const daily = hasIncome ? spendable / days : 0
  const periodBudget = hasIncome ? Math.max(0, i.variableExpense + i.safeToSpend - reserve) : 0

  const todayStart = startOfDay(i.now)
  const tomorrowStart = addDays(todayStart, 1)
  const dayBars: SpendingBar[] = []
  for (let back = DAY_BARS - 1; back >= 0; back--) {
    const start = addDays(todayStart, -back)
    dayBars.push(bar(i.variableExpenses, start, addDays(start, 1), back === 0))
  }
  const weekBars: SpendingBar[] = []
  for (let back = WEEK_BARS - 1; back >= 0; back--) {
    const end = addDays(tomorrowStart, -7 * back)
    weekBars.push(bar(i.variableExpenses, addDays(end, -7), end, back === 0))
  }
  const periodStarts: number[] = []
  let start = i.periodStartOf(i.now)
  for (let k = 0; k < MONTH_BARS; k++) {
    periodStarts.unshift(start)
    start = i.periodStartOf(addDays(start, -1))
  }
  const monthBars = periodStarts.map((s, idx) =>
    bar(i.variableExpenses, s, idx + 1 < periodStarts.length ? periodStarts[idx + 1] : Number.MAX_SAFE_INTEGER, idx === periodStarts.length - 1),
  )

  return {
    savingsReserve: reserve,
    goalNote: goalNote(i.savingsTarget, i.savingsCurrent, rawReserve),
    spendable: hasIncome ? spendable : 0,
    dailyLimit: daily,
    weeklyLimit: daily * Math.min(7, days),
    weekReference: daily * 7,
    periodBudget,
    days: dayBars,
    weeks: weekBars,
    months: monthBars,
  }
}
