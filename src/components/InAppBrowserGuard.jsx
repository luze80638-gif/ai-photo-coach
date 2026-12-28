import { useMemo, useState } from 'react'

function detectInAppBrowser() {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent || ''

  if (/MicroMessenger/i.test(ua)) return '微信'
  if (/\bQQ\/|\bTIM\//i.test(ua)) return 'QQ'
  if (/Weibo/i.test(ua)) return '微博'
  if (/BytedanceWebview|Aweme|Douyin/i.test(ua)) return '抖音'
  if (/DingTalk/i.test(ua)) return '钉钉'
  if (/AlipayClient/i.test(ua)) return '支付宝'

  return null
}

export default function InAppBrowserGuard() {
  const inAppName = useMemo(() => detectInAppBrowser(), [])
  const [dismissed, setDismissed] = useState(false)
  const [copied, setCopied] = useState(false)

  if (!inAppName || dismissed) return null

  const currentUrl = typeof window !== 'undefined' ? window.location.href : ''

  const handleCopyUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(currentUrl)
      } else {
        const input = document.createElement('input')
        input.value = currentUrl
        document.body.appendChild(input)
        input.select()
        document.execCommand('copy')
        document.body.removeChild(input)
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="请使用系统浏览器打开"
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col items-center justify-between bg-zinc-950/96 px-6 py-8 text-white backdrop-blur-md select-none"
    >
      {/* 右上角引导箭头 */}
      <div className="flex w-full justify-end pr-2">
        <div className="flex flex-col items-end text-right">
          <svg
            className="h-10 w-10 text-sky-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 17L17 7" />
            <path d="M9 7h8v8" />
          </svg>
          <span className="mt-1 rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-200">
            点右上角「···」用浏览器打开
          </span>
        </div>
      </div>

      {/* 中央说明卡片 */}
      <div className="flex max-w-sm flex-col items-center text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-2xl">
          🌐
        </div>
        <h2 className="text-lg font-semibold text-white">
          请用系统浏览器打开本页面
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-300">
          检测到你正在 <span className="font-semibold text-white">{inAppName}</span>{' '}
          内置浏览器中访问，内置浏览器会限制摄像头变焦、陀螺仪及语音播报。
        </p>

        <div className="mt-5 w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-left text-xs leading-6 text-zinc-200">
          <p>1. 点击屏幕右上角 <span className="font-semibold text-white">「···」</span> 菜单</p>
          <p>
            2. 选择 <span className="font-semibold text-white">「在默认浏览器打开」</span>
            （推荐 华为浏览器 / Chrome / Safari）
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyUrl}
          className="mt-5 w-full rounded-full bg-white py-3 text-sm font-semibold text-zinc-950 active:scale-95"
        >
          {copied ? '已复制网址，去浏览器粘贴打开' : '复制当前网址'}
        </button>
      </div>

      {/* 底部兜底跳过按钮 */}
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="text-xs text-zinc-500 underline underline-offset-4 active:text-zinc-300"
      >
        仍尝试在当前页面继续
      </button>
    </div>
  )
}
