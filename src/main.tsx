import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initI18n } from './i18n'
import '@fontsource-variable/inter'
import './index.css'

// Önce arayüz dili yüklenir; uygulama modülleri (menü metinleri gibi) ondan sonra içe aktarılır.
void initI18n().then(async () => {
  const { default: App } = await import('./App')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
