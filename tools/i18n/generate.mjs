#!/usr/bin/env node
// Flows web çeviri üreticisi.
//
// tools/i18n/<dil>.tsv   : Android ile ortak anahtarlar (Flows_Android/tools/i18n'den birebir kopya; elle düzenleme).
// tools/i18n/web/<dil>.tsv: yalnızca web'e özgü anahtarlar (`web_` önekli).
// İkisi birleştirilip src/i18n/locales/<dil>.json yazılır.
//
// tr.tsv anahtar setini tanımlar; eksik/fazla anahtar, `web_` öneki olmayan web anahtarı ya da
// belirteç (%1$s, %1$d) uyuşmazlığında hata verir. Çoğul biçimler "key#one", "key#other" ... olarak kalır.
//
// Kullanım:  npm run i18n            (üret)
//            npm run i18n -- --check (yalnızca denetle; CI'da kullanılır)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '..', '..', 'src', 'i18n', 'locales')
export const LANGS = ['en', 'tr', 'de', 'fr', 'es', 'pt', 'it', 'pl', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'nl']
const PLACEHOLDER = /%(\d+)\$([sdf])/g

function readTsv(path) {
  const map = {}
  if (!existsSync(path)) return map
  readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (!line.trim()) return
      const tab = line.indexOf('\t')
      if (tab < 0) throw new Error(`${path}:${i + 1}: TAB yok`)
      const key = line.slice(0, tab)
      if (key in map) throw new Error(`${path}:${i + 1}: yinelenen anahtar ${key}`)
      map[key] = line.slice(tab + 1)
    })
  return map
}

const placeholders = (text) => [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1] + m[2]))].sort().join(',')

function load(lang) {
  const shared = readTsv(join(HERE, `${lang}.tsv`))
  const web = readTsv(join(HERE, 'web', `${lang}.tsv`))
  const errors = []
  for (const k of Object.keys(web)) {
    if (!k.startsWith('web_')) errors.push(`web/${lang}.tsv: ${k} "web_" önekiyle başlamalı`)
    if (k in shared) errors.push(`web/${lang}.tsv: ${k} ortak dosyada da var`)
  }
  return { data: { ...shared, ...web }, errors }
}

const check = process.argv.includes('--check')
const base = load('tr')
const errors = [...base.errors]
const singles = (d) => new Set(Object.keys(d).filter((k) => !k.includes('#')))
const roots = (d) => new Set(Object.keys(d).filter((k) => k.includes('#')).map((k) => k.split('#')[0]))
const diff = (a, b) => [...a].filter((x) => !b.has(x))

// Yerleşik kategori adlarının tüm dillerdeki karşılıkları (src/i18n/builtInCategoryNames.json).
// Eski sürümler boş açıklamalı işlemlere kategori adını o anki dilde başlık olarak yazıyordu; bu başlıklar
// gösterilirken güncel dildeki kategori adıyla değiştirilir (Android shownTitle, Flows_Android #56).
const BUILT_IN_CATEGORY_KEY = /^((exp|inc)_[a-z]+|transfer)$/
const builtInNames = new Set()

for (const lang of LANGS) {
  const { data, errors: e } = lang === 'tr' ? base : load(lang)
  for (const [k, v] of Object.entries(data)) if (BUILT_IN_CATEGORY_KEY.test(k) && v.trim()) builtInNames.add(v.trim())
  if (lang !== 'tr') errors.push(...e)
  const s = singles(data)
  const bs = singles(base.data)
  const missing = diff(bs, s)
  const extra = diff(s, bs)
  if (missing.length || extra.length) errors.push(`${lang}: eksik ${missing.slice(0, 8)} fazla ${extra.slice(0, 8)}`)
  const r = roots(data)
  const br = roots(base.data)
  if (diff(r, br).length || diff(br, r).length) errors.push(`${lang}: çoğul kökleri farklı`)
  for (const [k, v] of Object.entries(data)) {
    const ref = base.data[k] ?? base.data[k.split('#')[0] + '#other']
    if (ref === undefined) continue
    if (placeholders(ref) !== placeholders(v)) {
      // Çoğulun "one" biçimi sayıyı yazmayabilir; yalnızca fazladan belirteç hatadır.
      const sub = placeholders(v).split(',').filter(Boolean).every((p) => placeholders(ref).includes(p))
      if (!(k.includes('#') && sub)) errors.push(`${lang}:${k}: belirteç uyuşmazlığı`)
    }
  }
  if (!check) {
    const sorted = Object.fromEntries(Object.entries(data).sort(([a], [b]) => (a < b ? -1 : 1)))
    writeFileSync(join(OUT, `${lang}.json`), JSON.stringify(sorted, null, 0) + '\n')
  } else {
    const path = join(OUT, `${lang}.json`)
    const current = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
    const same = Object.keys(current).length === Object.keys(data).length && Object.entries(data).every(([k, v]) => current[k] === v)
    if (!same) errors.push(`${lang}.json tsv dosyalarıyla uyuşmuyor; "npm run i18n" çalıştır`)
  }
}

const NAMES_PATH = join(HERE, '..', '..', 'src', 'i18n', 'builtInCategoryNames.json')
const namesJson = JSON.stringify([...builtInNames].sort(), null, 0) + '\n'
if (!check) writeFileSync(NAMES_PATH, namesJson)
else if (!existsSync(NAMES_PATH) || readFileSync(NAMES_PATH, 'utf8') !== namesJson) {
  errors.push('builtInCategoryNames.json tsv dosyalarıyla uyuşmuyor; "npm run i18n" çalıştır')
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(check ? `${LANGS.length} dil denetlendi` : `${LANGS.length} dil yazıldı -> src/i18n/locales`)
