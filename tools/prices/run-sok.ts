// ŞOK fiyat toplayıcısı: Market kategorisinin liste sayfalarını sırayla okur, ürünleri ve fiyatları
// çıkarır. Varsayılan olarak yalnız dosyaya yazar (deneme); --write ile Firestore'a (prices +
// priceIndex) yazar. Node 22.18+ (TypeScript doğrudan çalışır):
//
//   node tools/prices/run-sok.ts                 # deneme: out/sok-YYYY-MM-DD.jsonl
//   node tools/prices/run-sok.ts --pages 3       # yalnız ilk 3 sayfa
//   node tools/prices/run-sok.ts --write         # Firestore'a yazar (GOOGLE_APPLICATION_CREDENTIALS gerekir)
//   node tools/prices/run-sok.ts --write --from out/sok-2026-12-18.jsonl   # siteye gitmeden, denemenin dosyasından yazar
//
// Nezaket kuralları: robots.txt'ye uyulur, istekler arası en az 3 sn beklenir, tek bağlantı,
// açık User-Agent. Site 403/429/5xx döner ya da bot denetimi gösterirse toplayıcı durur; engeli
// aşmaya çalışmaz. Ayrıntılar: tools/prices/README.md.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type IndexSnapshot,
  type SokProduct,
  SOK_CHAIN,
  SOK_ORIGIN,
  disallowedPaths,
  isDisallowed,
  listingUrl,
  looksBlocked,
  newReportId,
  parseListingPage,
  shouldWrite,
  toPriceDocs,
} from './sok.ts'

const MIN_DELAY_MS = 3000

interface Options {
  write: boolean
  pages: number | null
  delayMs: number
  outDir: string
  project: string
  /** Siteye gitmek yerine ürünleri bu JSONL dosyasından okur (önceki denemenin çıktısı). */
  from: string | null
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { write: false, pages: null, delayMs: MIN_DELAY_MS, outDir: 'out', project: 'flowsbudget', from: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => argv[++i] ?? ''
    if (a === '--write') opts.write = true
    else if (a === '--pages') opts.pages = Math.max(1, Number(next()) || 1)
    else if (a === '--delay-ms') opts.delayMs = Math.max(MIN_DELAY_MS, Number(next()) || MIN_DELAY_MS)
    else if (a === '--out') opts.outDir = next()
    else if (a === '--project') opts.project = next()
    else if (a === '--from') opts.from = next()
    else throw new Error(`Bilinmeyen seçenek: ${a}`)
  }
  return opts
}

const userAgent = () => {
  const contact = process.env.COLLECTOR_CONTACT?.trim()
  return `FlowsFiyatBot/0.1${contact ? ` (+${contact})` : ''}`
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

class StopError extends Error {}

/** Tek istek; ağ hatasında 30 sn bekleyip bir kez daha dener. 403/429/5xx ve bot denetiminde durur. */
async function fetchPage(url: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': userAgent(), 'Accept-Language': 'tr-TR,tr;q=0.9' },
        redirect: 'follow',
        signal: AbortSignal.timeout(60_000),
      })
    } catch (e) {
      if (attempt === 0) {
        await sleep(30_000)
        continue
      }
      throw new StopError(`Ağ hatası (${url}): ${(e as Error).message}`)
    }
    const body = await res.text()
    if (res.status === 403 || res.status === 429 || res.status >= 500) {
      throw new StopError(`Site ${res.status} döndü (${url}); toplayıcı durdu, yeniden denemedi.`)
    }
    if (!res.ok) throw new StopError(`Beklenmeyen yanıt ${res.status} (${url}).`)
    if (new URL(res.url).origin !== SOK_ORIGIN) throw new StopError(`Başka bir adrese yönlendirildi: ${res.url}`)
    if (looksBlocked(body)) throw new StopError(`Sayfa bot denetimi ya da engel gösteriyor (${url}); toplayıcı durdu.`)
    return body
  }
}

async function collect(opts: Options): Promise<SokProduct[]> {
  const robots = await fetchPage(`${SOK_ORIGIN}/robots.txt`)
  const disallow = disallowedPaths(robots)
  const byId = new Map<string, SokProduct>()
  let totalPages = 1
  for (let page = 1; page <= totalPages; page++) {
    const url = listingUrl(page)
    const u = new URL(url)
    if (isDisallowed(u.pathname + u.search, disallow)) throw new StopError(`robots.txt bu adresi kapatıyor: ${url}`)
    await sleep(opts.delayMs)
    const parsed = parseListingPage(await fetchPage(url))
    if (!parsed) throw new StopError(`Sayfada ürün verisi bulunamadı (${url}); sitenin yapısı değişmiş olabilir.`)
    if (page === 1) {
      totalPages = opts.pages ? Math.min(opts.pages, parsed.totalPages) : parsed.totalPages
      console.log(`Market kategorisi: ${parsed.totalElements} ürün, ${parsed.totalPages} sayfa; ${totalPages} sayfa okunacak.`)
    }
    if (!parsed.products.length && page < parsed.totalPages) {
      throw new StopError(`Sayfa ${page} boş geldi; sitenin yapısı değişmiş olabilir.`)
    }
    for (const p of parsed.products) if (!byId.has(p.id)) byId.set(p.id, p)
    if (page % 10 === 0 || page === totalPages) console.log(`  sayfa ${page}/${totalPages}: ${byId.size} ürün`)
  }
  return [...byId.values()]
}

/** Firestore'a yazar: değişen ya da 7 günden eski fiyatlar için prices + priceIndex. */
async function writeToFirestore(products: SokProduct[], opts: Options, now: number) {
  // firebase-admin yalnız yazarken gerekir: npm install --prefix tools/prices
  const { initializeApp, applicationDefault } = await import('firebase-admin/app')
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore')
  initializeApp({ credential: applicationDefault(), projectId: opts.project })
  const db = getFirestore()

  const prev = new Map<string, IndexSnapshot>()
  const snap = await db.collection('priceIndex').where('chain', '==', SOK_CHAIN).get()
  for (const d of snap.docs) {
    const v = d.data()
    if (typeof v.price === 'number' && typeof v.observedAt === 'number') {
      prev.set(d.id, { price: v.price, currency: String(v.currency ?? ''), observedAt: v.observedAt })
    }
  }

  let batch = db.batch()
  let ops = 0
  let written = 0
  let unchanged = 0
  let skipped = 0
  const seenKeys = new Set<string>()
  for (const p of products) {
    if (p.inStock === false) {
      skipped++
      continue
    }
    const docs = toPriceDocs(p, now, newReportId())
    if (!docs || seenKeys.has(docs.index.key)) {
      skipped++
      continue
    }
    seenKeys.add(docs.index.key)
    if (!shouldWrite(prev.get(docs.index.key) ?? null, p, now)) {
      unchanged++
      continue
    }
    batch.set(db.collection('prices').doc(docs.report.id), { ...docs.report, createdAt: FieldValue.serverTimestamp() })
    batch.set(
      db.collection('priceIndex').doc(docs.index.key),
      { ...docs.index, lastAt: FieldValue.serverTimestamp(), count: FieldValue.increment(1) },
      { merge: true },
    )
    ops += 2
    written++
    if (ops >= 400) {
      await batch.commit()
      batch = db.batch()
      ops = 0
    }
  }
  if (ops) await batch.commit()
  console.log(`Firestore: ${written} fiyat yazıldı, ${unchanged} değişmedi, ${skipped} atlandı (stokta yok ya da tekrar).`)
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const now = Date.now()
  let products: SokProduct[]
  if (opts.from) {
    products = readFileSync(opts.from, 'utf8')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as SokProduct)
    console.log(`${products.length} ürün dosyadan okundu: ${opts.from}`)
  } else {
    products = await collect(opts)
    const day = new Date(now).toISOString().slice(0, 10)
    mkdirSync(opts.outDir, { recursive: true })
    const file = join(opts.outDir, `sok-${day}.jsonl`)
    writeFileSync(file, products.map((p) => JSON.stringify(p)).join('\n') + '\n')
    const discounted = products.filter((p) => p.regularPrice !== null).length
    const outOfStock = products.filter((p) => p.inStock === false).length
    console.log(`${products.length} ürün okundu (${discounted} indirimli, ${outOfStock} stokta yok) → ${file}`)
  }
  if (opts.write) await writeToFirestore(products, opts, now)
  else console.log('Deneme modu: Firestore\'a yazılmadı (--write ile yazar).')
}

main().catch((e) => {
  console.error(e instanceof StopError ? `DURDU: ${e.message}` : e)
  process.exit(1)
})
