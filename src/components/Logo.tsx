export function Logo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 240" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="lgTop" x1="60" y1="34" x2="202" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34F59B" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id="lgWarm" x1="56" y1="108" x2="178" y2="202" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="55%" stopColor="#FF5A5F" />
          <stop offset="100%" stopColor="#FF7A3D" />
        </linearGradient>
      </defs>
      <path d="M58,198 C58,108 86,36 198,36 C198,69 177,85 148,85 C112,85 96,104 88,136 L180,136 C180,158 165,170 142,170 L82,170 C78,181 75,190 74,198 Z" fill="url(#lgTop)" />
      <path d="M58,198 C66,154 88,112 180,112 L180,136 L108,136 C93,154 82,176 74,198 Z" fill="url(#lgWarm)" />
    </svg>
  )
}
