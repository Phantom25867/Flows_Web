/** Telefondaki uygulamanın logosu (Android: res/drawable/app_logo.png). */
export function Logo({ className = 'w-9 h-9' }: { className?: string }) {
  return <img src="/logo.jpg?v=2" alt="Flows" className={`${className} rounded-[22%] object-cover`} draggable={false} />
}
