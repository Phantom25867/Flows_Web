// Bütçe özeti ve yaklaşan ödemeler. Android'deki computeMonthBudgetSnapshot,
// expectedOccurrencesInMonth ve UpcomingPayments.compute ile aynı kurallar.
import { periodOf, periodRange, samePeriod, type Period } from './period'
import type { Contribution, RecurringPeriod, Transaction, TxType } from './model'

const DAY = 86_400_000

export interface BudgetItem {
  id: string
  title: string
  type: TxType
  amount: number
  currencyCode: string
  /** Ana para birimindeki tutar; kur yoksa null. */
  mainAmount: number | null
  categoryId: string
  timestamp: number
  isRecurring: boolean
  recurringPeriod: RecurringPeriod | null
  recurringDayOfWeek: number
  recurringDayOfMonth: number
  recurringId: string | null
}

export const recurringKey = (t: Pick<BudgetItem, 'id' | 'recurringId'>) =>
  t.recurringId && t.recurringId.trim() ? t.recurringId : t.id

export function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function addDays(dayStart: number, days: number): number {
  const d = new Date(dayStart)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

/** JS getDay (0 = Pazar) → Android Calendar.DAY_OF_WEEK (1 = Pazar … 7 = Cumartesi). */
const androidDow = (ms: number) => new Date(ms).getDay() + 1

export function periodLengthDays(p: Period, startDay: number): number {
  const [a, b] = periodRange(p, startDay)
  return Math.max(1, Math.round((b - a) / DAY))
}

export function dayIndexInPeriod(ms: number, startDay: number): number {
  const [a] = periodRange(periodOf(ms, startDay), startDay)
  return Math.round((startOfDay(ms) - a) / DAY) + 1
}

/**
 * Bir tekrar şablonunun seçilen dönemde kaç kez planlandığı. [planStart] planın en eski kaydının
 * zamanıdır (Android expectedOccurrencesInMonth / recurringPlanStarts); verilmezse şablonun zamanı.
 */
export function expectedOccurrences(t: BudgetItem, p: Period, startDay: number, planStart: number = t.timestamp): number {
  if (!t.isRecurring) return 0
  const days = periodLengthDays(p, startDay)
  const start = periodOf(planStart, startDay)
  if (p.year * 12 + p.month < start.year * 12 + start.month) return 0
  const isStart = samePeriod(p, start)
  const first = isStart ? Math.min(days, Math.max(1, dayIndexInPeriod(planStart, startDay))) : 1
  const [periodStart] = periodRange(p, startDay)
  switch (t.recurringPeriod) {
    case 'DAILY':
      return Math.max(1, days - first + 1)
    case 'WEEKLY': {
      const dow = Math.min(7, Math.max(1, t.recurringDayOfWeek))
      let n = 0
      for (let i = first; i <= days; i++) if (androidDow(addDays(periodStart, i - 1)) === dow) n++
      const startIsDay = androidDow(planStart) === dow
      return Math.max(1, n + (isStart && !startIsDay ? 1 : 0))
    }
    default:
      return 1
  }
}

/** Her tekrar planının başlangıcı: planın en eski kaydının zamanı (Android recurringPlanStarts). */
export function recurringPlanStarts(items: Pick<BudgetItem, 'id' | 'recurringId' | 'isRecurring' | 'timestamp'>[]): Map<string, number> {
  const starts = new Map<string, number>()
  for (const t of items) {
    if (!t.isRecurring) continue
    const key = recurringKey(t)
    const cur = starts.get(key)
    if (cur === undefined || t.timestamp < cur) starts.set(key, t.timestamp)
  }
  return starts
}

export interface BudgetSnapshot {
  income: number
  fixedExpense: number
  variableExpense: number
  unpaidReserve: number
  unpaidCount: number
  savingsAllocated: number
  safeToSpend: number
  daysInPeriod: number
  remainingDays: number
  dailySafeLimit: number
  isCurrent: boolean
}

/** Harcanabilir tutar: gelir − sabit − değişken gider − ödenmemiş tekrarlar − birikime ayrılan. */
export function budgetSnapshot(
  items: BudgetItem[],
  contributions: Contribution[],
  p: Period,
  startDay: number,
  now = Date.now(),
): BudgetSnapshot {
  const isCurrent = samePeriod(periodOf(now, startDay), p)
  const inPeriod = items.filter((t) => samePeriod(periodOf(t.timestamp, startDay), p))
  const amt = (t: BudgetItem) => t.mainAmount ?? 0
  const expenses = inPeriod.filter((t) => t.type === 'EXPENSE')
  const income = inPeriod.filter((t) => t.type === 'INCOME').reduce((s, t) => s + amt(t), 0)
  const fixedExpense = expenses.filter((t) => t.isRecurring).reduce((s, t) => s + amt(t), 0)
  const variableExpense = expenses.filter((t) => !t.isRecurring).reduce((s, t) => s + amt(t), 0)

  let unpaidCount = 0
  let unpaidReserve = 0
  if (isCurrent) {
    const paid = new Map<string, number>()
    for (const t of expenses) if (t.isRecurring) paid.set(recurringKey(t), (paid.get(recurringKey(t)) ?? 0) + 1)
    const seen = new Set<string>()
    // Beklenen ödeme sayısı planın en eski kaydından sayılır; en yeni kayıttan sayılırsa (ör. bu ay elle
    // ödenmiş bir kayıt) günlük/haftalık planlarda ödenmemiş tutar eksik ayrılırdı.
    const planStarts = recurringPlanStarts(items)
    const templates = items.filter((t) => t.type === 'EXPENSE' && t.isRecurring).sort((a, b) => b.timestamp - a.timestamp)
    for (const t of templates) {
      const key = recurringKey(t)
      if (seen.has(key)) continue
      seen.add(key)
      const unpaid = Math.max(0, expectedOccurrences(t, p, startDay, planStarts.get(key) ?? t.timestamp) - (paid.get(key) ?? 0))
      unpaidCount += unpaid
      unpaidReserve += unpaid * amt(t)
    }
  }

  // Yalnızca bütçeden düşülen birikimler harcanabilir tutarı azaltır (Android computeMonthBudgetSnapshot).
  const savingsAllocated = contributions
    .filter((c) => c.fromBudget !== false && samePeriod(periodOf(c.timestamp, startDay), p))
    .reduce((s, c) => s + c.amount, 0)
  const safeToSpend = income - fixedExpense - variableExpense - unpaidReserve - savingsAllocated
  const daysInPeriod = periodLengthDays(p, startDay)
  const elapsed = isCurrent ? Math.min(daysInPeriod, Math.max(1, dayIndexInPeriod(now, startDay))) : daysInPeriod
  const remainingDays = isCurrent ? Math.max(1, daysInPeriod - elapsed + 1) : 1
  const dailySafeLimit = isCurrent && safeToSpend > 0 ? safeToSpend / remainingDays : 0
  return {
    income, fixedExpense, variableExpense, unpaidReserve, unpaidCount, savingsAllocated,
    safeToSpend, daysInPeriod, remainingDays, dailySafeLimit, isCurrent,
  }
}

export interface UpcomingPayment {
  key: string
  title: string
  amount: number
  currencyCode: string
  categoryId: string
  frequency: RecurringPeriod
  dueMillis: number
  /** 0 = bugün, 1 = yarın … */
  daysLeft: number
}

function isScheduled(t: BudgetItem, day: number): boolean {
  switch (t.recurringPeriod) {
    case 'DAILY':
      return true
    case 'WEEKLY':
      return androidDow(day) === Math.min(7, Math.max(1, t.recurringDayOfWeek))
    default: {
      const d = new Date(day)
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
      return d.getDate() === Math.min(last, Math.min(31, Math.max(1, t.recurringDayOfMonth)))
    }
  }
}

/**
 * Ödendi sayma (Android UpcomingPayments.isPaid): aylık planda vadenin bütçe döneminde, haftalıkta
 * vadeden önceki 7 gün içinde, günlükte aynı gün bir kayıt. Dönem bütçe hesabıyla aynı olmalı ki
 * "Yaklaşan ödemeler" ile bütçedeki ödenmemiş tekrar rezervi çelişmesin.
 */
function isPaid(freq: RecurringPeriod | null, due: number, paidDays: number[], startDay: number): boolean {
  if (freq === 'DAILY') return paidDays.includes(due)
  if (freq === 'WEEKLY') {
    const from = addDays(due, -6)
    return paidDays.some((p) => p >= from && p <= due)
  }
  const duePeriod = periodOf(due, startDay)
  return paidDays.some((p) => samePeriod(periodOf(p, startDay), duePeriod))
}

/** Bugünden itibaren horizonDays gün içinde vadesi gelen, henüz ödenmemiş tekrarlayan giderler. */
export function upcomingPayments(items: BudgetItem[], horizonDays: number, now = Date.now(), startDay = 1): UpcomingPayment[] {
  const today = startOfDay(now)
  const horizon = Math.min(60, Math.max(0, Math.round(horizonDays)))
  const groups = new Map<string, BudgetItem[]>()
  for (const t of items) {
    if (t.type !== 'EXPENSE' || !t.isRecurring) continue
    const k = recurringKey(t)
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  const out: UpcomingPayment[] = []
  for (const [key, group] of groups) {
    const template = group.reduce((a, b) => (b.timestamp > a.timestamp ? b : a))
    const firstDay = startOfDay(Math.min(...group.map((t) => t.timestamp)))
    const paidDays = group.map((t) => startOfDay(t.timestamp))
    for (let offset = 0; offset <= horizon; offset++) {
      const day = addDays(today, offset)
      if (day < firstDay || !isScheduled(template, day)) continue
      if (isPaid(template.recurringPeriod, day, paidDays, startDay)) continue
      out.push({
        key,
        title: template.title,
        amount: template.amount,
        currencyCode: template.currencyCode,
        categoryId: template.categoryId,
        frequency: template.recurringPeriod ?? 'MONTHLY',
        dueMillis: day,
        daysLeft: offset,
      })
      break
    }
  }
  return out.sort((a, b) => a.dueMillis - b.dueMillis)
}

/**
 * Bir kaydın tekrarı kapatılınca bağlı plan da sonlanır (Android saveTransaction → recurrenceToStop):
 * aynı plana ([key]) ait diğer kayıtların tekrarı kapatılmış kopyaları; [exceptId] (düzenlenen kayıt) hariç.
 * Yalnızca bir kayıt kapatılırsa planın eski kayıtları tekrarlı kalır ve telefonlar ile web ödemeyi
 * üretmeye, "Yaklaşan ödemeler" göstermeye devam ederdi.
 */
export function stopRecurringPlan(items: Transaction[], key: string, exceptId: string): Transaction[] {
  return items
    .filter((t) => t.id !== exceptId && (t.isRecurring || !!t.recurringId) && recurringKey(t) === key)
    .map((t) => ({ ...t, isRecurring: false, recurringPeriod: null, recurringId: null }))
}

/** Tekrar planlarının en güncel şablonu (her plan için bir kayıt). */
export function recurringPlans<T extends BudgetItem>(items: T[]): T[] {
  const latest = new Map<string, T>()
  for (const t of items) {
    if (!t.isRecurring) continue
    const k = recurringKey(t)
    const cur = latest.get(k)
    if (!cur || t.timestamp > cur.timestamp) latest.set(k, t)
  }
  return [...latest.values()].sort((a, b) => a.title.localeCompare(b.title, 'tr'))
}
