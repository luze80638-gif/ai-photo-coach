import { useEffect, useState } from 'react'

function checkIsMobileLandscape() {
  if (typeof window === 'undefined') return false

  const isTouchOrMobile =
    window.matchMedia?.('(pointer: coarse)').matches ||
    window.matchMedia?.('(hover: none)').matches ||
    /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent)

  if (!isTouchOrMobile) return false

  const isLandscapeViewport =
    window.matchMedia?.('(orientation: landscape)').matches ||
    window.innerWidth > window.innerHeight

  return isLandscapeViewport
}

export default function PortraitLockOverlay() {
  const [isLandscape, setIsLandscape] = useState(() => checkIsMobileLandscape())

  useEffect(() => {
    const updateOrientation = () => {
      setIsLandscape(checkIsMobileLandscape())
    }

    const orientationMedia = window.matchMedia?.('(orientation: landscape)')

    updateOrientation()
    window.addEventListener('resize', updateOrientation)
    window.addEventListener('orientationchange', updateOrientation)
    window.screen?.orientation?.addEventListener?.('change', updateOrientation)
    orientationMedia?.addEventListener?.('change', updateOrientation)

    return () => {
      window.removeEventListener('resize', updateOrientation)
      window.removeEventListener('orientationchange', updateOrientation)
      window.screen?.orientation?.removeEventListener?.('change', updateOrientation)
      orientationMedia?.removeEventListener?.('change', updateOrientation)
    }
  }, [])

  if (!isLandscape) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="请保持竖屏拍摄"
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col items-center justify-center bg-zinc-950/95 px-8 text-center text-white backdrop-blur-md select-none touch-none"
    >
      {/* 竖屏引导图标 */}
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/5">
        <svg
          className="h-9 w-9 text-white"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="7" y="2.5" width="10" height="19" rx="2.2" />
          <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" />
        </svg>
      </div>

      <h2 className="text-lg font-semibold tracking-tight text-white">
        请竖直握持手机
      </h2>
      <p className="mt-2 max-w-xs text-xs leading-relaxed text-zinc-300">
        为保证人像构图与脚底安全线位置准确，本应用仅支持竖屏拍摄。
      </p>

      <div className="mt-5 max-w-sm rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs leading-relaxed text-zinc-200">
        建议从屏幕右上角下滑打开控制中心，开启
        <span className="mx-1 font-semibold text-white">「竖排方向锁定」</span>
        防止拍摄时误旋转
      </div>
    </div>
  )
}
