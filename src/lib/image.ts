import { t } from '../i18n'
// Profil fotoğrafını tarayıcıda küçültür. Fotoğraf kare kırpılır ve JPEG olarak
// Firestore'daki profil belgesine sığacak boyuta (birkaç on KB) indirilir.

export const PHOTO_SIZE = 256
export const MAX_PHOTO_CHARS = 200_000

export async function photoToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Lütfen bir resim dosyası seçin.')
  const bitmap = await loadImage(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - side) / 2
  const sy = (bitmap.height - side) / 2
  const canvas = document.createElement('canvas')
  canvas.width = PHOTO_SIZE
  canvas.height = PHOTO_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Resim işlenemedi.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
  for (const q of [0.85, 0.7, 0.5]) {
    const url = canvas.toDataURL('image/jpeg', q)
    if (url.length <= MAX_PHOTO_CHARS) return url
  }
  throw new Error('Resim çok büyük, başka bir fotoğraf deneyin.')
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(t('web_image_open_failed')))
    }
    img.src = url
  })
}
