// Saf yardımcılar (DOM'a bağlı değil; vitest ile test edilir).

/** Android biçimini uygular: %1$s, %2$d ... ve %% → %. */
export function format(text: string, args: (string | number)[]): string {
  return text.replace(/%(?:(\d+)\$[sdf]|%)/g, (m, n: string | undefined) => {
    if (m === '%%') return '%'
    const v = args[Number(n) - 1]
    return v === undefined ? m : String(v)
  })
}

/** Dilin çoğul kuralına göre "key#one" / "key#other" ... anahtarını seçer; yoksa #other. */
export function pluralKey(dict: Record<string, string>, key: string, count: number, locale: string): string {
  const form = new Intl.PluralRules(locale).select(count)
  const exact = `${key}#${form}`
  return exact in dict ? exact : `${key}#other`
}
