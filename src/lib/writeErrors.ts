// Firestore yazımları beklenmez (çevrimdışıyken de hemen yansısın diye). Kurallar bir yazımı
// reddederse SDK değişikliği yerel önbellekten geri alır; eskiden bu yalnızca konsola düşüyordu ve
// kullanıcı eklediği kaydın neden kaybolduğunu göremiyordu. Hatalar buradan arayüze duyurulur.

type Listener = (what: string) => void

const listeners = new Set<Listener>()

export function reportWriteFailure(what: string, error: unknown) {
  console.warn(`[Flows] ${what} yazılamadı`, error)
  for (const l of listeners) l(what)
}

/** Yazım hatası dinleyicisi ekler; dönen fonksiyon dinleyiciyi kaldırır. */
export function onWriteFailure(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
