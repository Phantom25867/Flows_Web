import { useApp } from '../AppContext'

/** Profil fotoğrafı; yoksa Google fotoğrafı, o da yoksa baş harfler. */
export function Avatar({ size = 80, className = '' }: { size?: number; className?: string }) {
  const { user, profile } = useApp()
  const name = profile.displayName || user.displayName || user.email || '?'
  const src = profile.photoData || user.photoURL
  const style = { width: size, height: size }
  if (src) {
    return <img src={src} alt="" style={style} className={`rounded-full object-cover shrink-0 ${className}`} referrerPolicy="no-referrer" />
  }
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase('tr-TR'))
    .join('')
  return (
    <span
      style={{ ...style, fontSize: size * 0.32 }}
      className={`rounded-full grid place-items-center shrink-0 bg-gf-green/15 text-gf-green font-extrabold ${className}`}
    >
      {initials}
    </span>
  )
}
