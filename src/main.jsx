import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 仅在生产环境注册轻量 App-Shell Service Worker（在首屏 load 之后注册，绝不拖慢首次渲染）
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        // 回前台时偶尔静默检查更新，确保 PWA 桌面版能及时拿到新版本
        let lastCheckAt = Date.now()
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && Date.now() - lastCheckAt > 30 * 60 * 1000) {
            lastCheckAt = Date.now()
            reg.update().catch(() => {})
          }
        })
      })
      .catch(() => {})
  })
}
