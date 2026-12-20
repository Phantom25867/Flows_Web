// Ekranın altında kısa süre görünen bildirim (Android Snackbar karşılığı); isteğe bağlı bir eylem düğmesi taşır.

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

type Listener = (toast: Toast | null) => void

const listeners = new Set<Listener>()
let seq = 0

/** Yeni bildirim öncekinin yerini alır (Snackbar'daki gibi tek bildirim). */
export function showToast(text: string, action?: Toast['action']) {
  const toast = { id: ++seq, text, action }
  listeners.forEach((l) => l(toast))
}

export function onToast(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
