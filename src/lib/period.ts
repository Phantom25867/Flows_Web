// Bütçe dönemi: başlangıç günü 1 değilse ay, o günden başlar. Android: yearMonthOf / periodStartMillis.

export interface Period {
  year: number
  month: number // 0-11
}

const clampDay = (d: number) => Math.min(28, Math.max(1, Math.round(d)))

export function periodOf(millis: number, startDay: number): Period {
  const d = new Date(millis)
  const year = d.getFullYear()
  const month = d.getMonth()
  if (d.getDate() < clampDay(startDay)) return shift({ year, month }, -1)
  return { year, month }
}

export function shift(p: Period, by: number): Period {
  const total = p.year * 12 + p.month + by
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 }
}

export function periodStart(p: Period, startDay: number): number {
  return new Date(p.year, p.month, clampDay(startDay), 0, 0, 0, 0).getTime()
}

/** [başlangıç, bitiş) aralığı. */
export function periodRange(p: Period, startDay: number): [number, number] {
  return [periodStart(p, startDay), periodStart(shift(p, 1), startDay)]
}

export function samePeriod(a: Period, b: Period): boolean {
  return a.year === b.year && a.month === b.month
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
const SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']

export function periodLabel(p: Period, startDay: number): string {
  const base = `${MONTHS[p.month]} ${p.year}`
  if (clampDay(startDay) <= 1) return base
  const [start, end] = periodRange(p, startDay)
  const s = new Date(start)
  const e = new Date(end - 1)
  return `${base} (${s.getDate()} ${SHORT[s.getMonth()]} – ${e.getDate()} ${SHORT[e.getMonth()]})`
}
