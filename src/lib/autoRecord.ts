// Tekrarlayan kayıtların otomatik işlenmesi: Android ui/screen/RecurringAutoRecord.kt ile aynı kurallar.
//
// Her tekrar planı (aynı recurringKey) için bu bütçe döneminde bugüne kadar gelmiş ödeme günleri
// bulunur. O günlerin sayısı dönemde zaten kayıtlı olan kayıtlardan fazlaysa eksikler eklenir.
// Kimlikler gün bazında sabittir (auto_<plan>_<yyyyMMdd>): telefon ve web aynı günü birbirinden
// habersiz eklese de bulutta tek kayıt olur. Kullanıcının sildiği otomatik kayıtlar
// (autoRecordDismissals) bir daha eklenmez.
import { periodLengthDays, recurringKey, startOfDay } from './budget'
import type { Transaction } from './model'
import { periodOf, periodStart, samePeriod } from './period'

export const AUTO_RECURRING_PREFIX = 'auto_'

/** Cihaza özel ayar (Android: Ayarlar → Bütçe ayarları → Tekrarlayanları otomatik işle; varsayılan açık). */
const SETTING_KEY = 'flows_auto_record'

export function autoRecordEnabled(): boolean {
  return localStorage.getItem(SETTING_KEY) !== '0'
}

export function setAutoRecordEnabled(v: boolean) {
  localStorage.setItem(SETTING_KEY, v ? '1' : '0')
}

function addDays(dayStart: number, days: number): number {
  const d = new Date(dayStart)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

const daysInMonth = (ms: number) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
}

function dayStamp(day: number): string {
  const d = new Date(day)
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

/** Planın bu dönemde bugüne (dahil) kadar gelmiş ödeme günleri (gün başı). */
export function dueDaysInPeriod(template: Transaction, planStart: number, start: number, periodDays: number, today: number): number[] {
  const days: number[] = []
  for (let i = 0; i < periodDays; i++) {
    const day = addDays(start, i)
    if (day >= planStart && day <= today) days.push(day)
  }
  if (!days.length) return []
  // Planın başladığı gün her zaman ilk ödemedir (kaydın kendisi).
  const startsThisPeriod = planStart >= start
  let scheduled: number[]
  switch (template.recurringPeriod) {
    case 'DAILY':
      scheduled = days
      break
    case 'WEEKLY': {
      const dow = Math.min(7, Math.max(1, template.recurringDayOfWeek))
      // JS getDay (0 = Pazar) → Android Calendar.DAY_OF_WEEK (1 = Pazar).
      scheduled = days.filter((d) => new Date(d).getDay() + 1 === dow)
      break
    }
    default:
      scheduled = startsThisPeriod
        ? []
        : days
            .filter((d) => new Date(d).getDate() === Math.min(Math.max(1, template.recurringDayOfMonth), daysInMonth(d)))
            .slice(0, 1)
  }
  return startsThisPeriod && !scheduled.includes(planStart) ? [planStart, ...scheduled] : scheduled
}

export function pendingRecurringOccurrences(
  all: Transaction[],
  now: number,
  startDay: number,
  dismissedIds: Set<string> = new Set(),
): Transaction[] {
  const period = periodOf(now, startDay)
  const today = startOfDay(now)
  const start = periodStart(period, startDay)
  const days = periodLengthDays(period, startDay)
  const groups = new Map<string, Transaction[]>()
  for (const t of all) {
    if (!t.isRecurring || t.type === 'TRANSFER') continue
    const key = recurringKey(t)
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const result: Transaction[] = []
  for (const [key, records] of groups) {
    const template = records.reduce((a, b) => (b.timestamp > a.timestamp ? b : a))
    const planStart = startOfDay(Math.min(...records.map((r) => r.timestamp)))
    const inPeriod = records.filter((r) => samePeriod(periodOf(r.timestamp, startDay), period))
    const due = dueDaysInPeriod(template, planStart, start, days, today)
    let missing = due.length - inPeriod.length
    if (missing <= 0) continue
    const recorded = new Set(inPeriod.map((r) => startOfDay(r.timestamp)))
    for (const day of [...due].sort((a, b) => b - a)) {
      if (missing <= 0) break
      if (recorded.has(day)) continue
      const id = `${AUTO_RECURRING_PREFIX}${key}_${dayStamp(day)}`
      missing--
      if (dismissedIds.has(id)) continue
      result.push({
        ...template,
        id,
        timestamp: day + (template.timestamp - startOfDay(template.timestamp)),
        recurringId: key,
        isAiScanned: false,
      })
    }
  }
  return result
}
