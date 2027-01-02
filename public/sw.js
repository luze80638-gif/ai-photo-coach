/**
 * 镜语 · Jingyu 轻量级 PWA App-Shell Service Worker（v2.2.1）
 * 目标：从手机桌面图标点击启动时直接命中本地缓存（0.1~0.3s 秒开），
 * 同时后台静默检查更新，绝不拦截 /api/*，绝不预缓存大体积 MediaPipe WASM。
 */

const CACHE_NAME = 'jingyu-shell-v2.2.2'

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/brand/jingyu-wordmark-light.png',
  '/icons/icon-192.png',
  '/icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => null),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('jingyu-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

function isStaticCacheablePath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/brand/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/poses/') ||
    pathname === '/manifest.webmanifest'
  )
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // 严禁拦截云端 AI 代理与 26MB+ MediaPipe WASM（后者交由浏览器原生 HTTP 强缓存管理）
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/mediapipe/')) {
    return
  }

  // 1. 页面导航（点击桌面图标 / 打开网页）：本地秒出 + 后台静默拉新
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match('/index.html')) || (await cache.match('/'))
        const networkPromise = fetch(request, { cache: 'no-cache' })
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put('/index.html', response.clone()).catch(() => {})
              cache.put('/', response.clone()).catch(() => {})
            }
            return response
          })
          .catch(() => null)

        if (cached) {
          event.waitUntil(networkPromise)
          return cached
        }

        const fresh = await networkPromise
        return (
          fresh ||
          new Response('网络连接异常，请检查网络后重试。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        )
      }),
    )
    return
  }

  // 2. Vite 带内容指纹的 /assets/*（JS/CSS）：Cache-First 永久本地秒读
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached

        const response = await fetch(request)
        if (response && response.ok && response.type === 'basic') {
          cache.put(request, response.clone()).catch(() => {})
        }
        return response
      }),
    )
    return
  }

  // 3. 品牌字、图标、摆姿 PNG 与 manifest：Stale-While-Revalidate
  if (isStaticCacheablePath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request)
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone()).catch(() => {})
            }
            return response
          })
          .catch(() => null)

        if (cached) {
          event.waitUntil(networkPromise)
          return cached
        }

        const fresh = await networkPromise
        return fresh || fetch(request)
      }),
    )
  }
})
