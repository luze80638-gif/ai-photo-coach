import { useEffect, useState } from 'react'
import {
  APP_VERSION,
  CHANGELOG,
  hasUnseenUpdate,
  markCurrentVersionSeen,
} from '../constants/changelog.js'

/**
 * 哈苏极简黑白启动页
 * - 纯粹暗夜单色美学（#050507 + #fafafa），大面积呼吸留白托起极简光学取景框徽标
 * - 底部一行克制入口提供「更新日志与开源致谢」及「安装到桌面」两步指引（已从主屏幕打开时自动隐藏安装入口）
 */

function detectStandaloneMode() {
  if (typeof window === 'undefined') return false
  return Boolean(
    window.navigator?.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)')?.matches,
  )
}

export default function LaunchScreen({ isStarting, errorMessage, onStart }) {
  const [isUnseen, setIsUnseen] = useState(() => hasUnseenUpdate())
  const [showHistory, setShowHistory] = useState(false)
  const [showInstallGuide, setShowInstallGuide] = useState(false)
  const [isStandalone, setIsStandalone] = useState(() => detectStandaloneMode())
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null)

  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredInstallPrompt(e)
    }
    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null)
      setIsStandalone(true)
      setShowInstallGuide(false)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const handleTriggerNativeInstall = async () => {
    if (!deferredInstallPrompt) return
    try {
      deferredInstallPrompt.prompt()
      const choice = await deferredInstallPrompt.userChoice
      if (choice?.outcome === 'accepted') {
        setDeferredInstallPrompt(null)
        setShowInstallGuide(false)
      }
    } catch {
      // 忽略异常，保留下方手动步骤指引
    }
  }

  const latestRelease = CHANGELOG[0]

  const handleStartClick = () => {
    markCurrentVersionSeen()
    setIsUnseen(false)
    onStart()
  }

  const handleOpenHistory = () => {
    markCurrentVersionSeen()
    setIsUnseen(false)
    setShowHistory(true)
  }

  return (
    <main className="relative flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-[#050507] px-7 py-7 text-[#fafafa] select-none">
      {/* 极克制单色中心微光 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.06)_0%,rgba(5,5,7,0)_60%)]"
      />

      {/* 顶部极简单行：左英文副标 / 右版本号 */}
      <header
        className="relative z-10 flex w-full max-w-sm items-center justify-between"
        style={{ paddingTop: 'max(6px, env(safe-area-inset-top))' }}
      >
        <span className="text-[11px] font-light tracking-[0.28em] text-white/55">
          AI PHOTO COACH
        </span>
        <button
          type="button"
          onClick={handleOpenHistory}
          className="inline-flex items-center gap-1.5 py-1 text-xs font-light tabular-nums tracking-wider text-white/65 transition hover:text-white active:opacity-70"
        >
          <span>{APP_VERSION}</span>
          {isUnseen && (
            <span
              aria-label="有新版本更新"
              className="h-1.5 w-1.5 rounded-full bg-white"
            />
          )}
        </button>
      </header>

      {/* 中央美术馆留白主视觉：极简光学取景框徽标 + 纤细标题 + 极简启动键 */}
      <section className="relative z-10 my-auto flex w-full max-w-sm flex-col items-center text-center">
        <svg
          width="68"
          height="68"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className="drop-shadow-[0_6px_28px_rgba(255,255,255,0.16)]"
        >
          <path
            d="M12 22V12H22M42 12H52V22M52 42V52H42M22 52H12V42"
            stroke="#FAFAFA"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.9"
          />
          <circle cx="32" cy="32" r="12" stroke="#FAFAFA" strokeWidth="1.5" />
          <circle cx="32" cy="32" r="6" stroke="#FAFAFA" strokeWidth="0.9" opacity="0.45" />
          <circle cx="32" cy="32" r="2.2" fill="#FAFAFA" />
        </svg>
        <h1 className="mt-5 text-[26px] font-light tracking-[0.24em] text-[#fafafa]">
          AI 摄影导演
        </h1>

        <span
          aria-hidden="true"
          className="my-5 block h-px w-10 bg-white/25"
        />

        <p className="text-xs font-light tracking-[0.22em] text-white/60">
          镜头语言 · 实时人像构图指导
        </p>

        <button
          type="button"
          onClick={handleStartClick}
          disabled={isStarting}
          className="mt-12 inline-flex min-w-[208px] items-center justify-center gap-2.5 rounded-full bg-white px-9 py-3.5 text-sm font-medium tracking-[0.14em] text-[#050507] shadow-[0_0_36px_rgba(255,255,255,0.14)] transition-transform duration-150 hover:bg-zinc-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isStarting ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-900/25 border-t-zinc-900" />
              <span>正在开启</span>
            </>
          ) : (
            <>
              <span>开启取景</span>
              <span className="text-xs opacity-60">→</span>
            </>
          )}
        </button>

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 w-full rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-left text-xs leading-relaxed text-zinc-200 backdrop-blur-md"
          >
            {errorMessage}
          </div>
        )}
      </section>

      {/* 底部极简一行细字入口：更新日志 + 安装到桌面指引 */}
      <footer
        className="relative z-10 flex w-full max-w-sm flex-col items-center gap-2"
        style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}
      >
        <div className="inline-flex max-w-full items-center gap-2.5 text-[11px] font-light tracking-wide text-white/50">
          {latestRelease && (
            <button
              type="button"
              onClick={handleOpenHistory}
              className="inline-flex max-w-[200px] items-center gap-1.5 transition hover:text-white/90 active:opacity-70"
            >
              <span className="truncate">{latestRelease.version} 更新日志</span>
            </button>
          )}
          {!isStandalone && (
            <>
              <span className="opacity-40">·</span>
              <button
                type="button"
                onClick={() => setShowInstallGuide(true)}
                className="shrink-0 text-white/75 underline underline-offset-4 transition hover:text-white active:opacity-70"
              >
                安装到桌面
              </button>
            </>
          )}
        </div>
      </footer>

      {/* 安装到手机桌面 2 步指引弹窗（全屏无地址栏原生体验） */}
      {showInstallGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="安装应用到手机桌面"
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/80 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="flex w-full max-w-sm flex-col rounded-3xl border border-white/12 bg-[#0b0b0e]/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/icons/icon-192.png"
                  alt="桌面图标"
                  className="h-9 w-9 rounded-xl border border-white/15"
                />
                <div>
                  <h2 className="text-sm font-medium text-white">安装到手机桌面</h2>
                  <p className="text-[11px] font-light text-zinc-400">
                    安装后全屏启动，无浏览器地址栏遮挡
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="关闭安装指引"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-xs text-zinc-300 active:scale-90"
              >
                ✕
              </button>
            </div>

            {deferredInstallPrompt && (
              <button
                type="button"
                onClick={handleTriggerNativeInstall}
                className="mb-3.5 w-full rounded-full bg-white py-2.5 text-xs font-semibold tracking-wider text-[#050507] active:scale-95"
              >
                立即一键安装到桌面
              </button>
            )}

            <div className="space-y-2.5 text-left text-xs leading-relaxed">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <p className="mb-1.5 font-medium text-white">
                  iPhone（请使用 Safari 浏览器）
                </p>
                <ol className="list-decimal space-y-1 pl-4 text-[11px] font-light text-zinc-300">
                  <li>点击屏幕底部中间的「分享」图标（方框带向上箭头）</li>
                  <li>下滑找到并点击「添加到主屏幕」→ 右上角点「添加」</li>
                </ol>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <p className="mb-1.5 font-medium text-white">
                  安卓 / 华为 / vivo 手机
                </p>
                <ol className="list-decimal space-y-1 pl-4 text-[11px] font-light text-zinc-300">
                  <li>Chrome / Edge：点菜单「⋮」→「添加到主屏幕 / 安装应用」</li>
                  <li>自带浏览器：点底部「≡」→「添加到桌面」（按提示允许桌面快捷方式）</li>
                </ol>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="mt-4 w-full rounded-full border border-white/15 bg-white/[0.06] py-2.5 text-xs font-medium tracking-widest text-white active:scale-95"
            >
              知道了
            </button>
          </div>
        </div>
      )}

      {/* 历史版本更新记录与开源致谢抽屉（极简纯黑白毛玻璃） */}
      {showHistory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="历史版本更新日志"
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/80 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setShowHistory(false)}
        >
          <div
            className="flex max-h-[82dvh] w-full max-w-sm flex-col rounded-3xl border border-white/12 bg-[#0b0b0e]/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium tracking-wide text-white">
                  版本更新日志
                </h2>
                <p className="mt-0.5 text-[11px] font-light text-zinc-400">
                  当前版本 {APP_VERSION}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="关闭更新日志"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-xs text-zinc-300 active:scale-90"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              {CHANGELOG.map((release, idx) => (
                <div
                  key={release.version}
                  className={`rounded-2xl border p-3.5 ${
                    idx === 0
                      ? 'border-white/25 bg-white/[0.06]'
                      : 'border-white/10 bg-white/[0.02]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium tabular-nums text-white">
                        {release.version}
                      </span>
                      {idx === 0 && (
                        <span className="rounded-full border border-white/25 px-1.5 py-[1px] text-[9px] tracking-wider text-white/80">
                          LATEST
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] tabular-nums text-zinc-500">
                      {release.date}
                    </span>
                  </div>

                  <p className="mb-2 text-xs font-medium text-zinc-100">
                    {release.title}
                  </p>

                  <ul className="space-y-1 text-[11px] font-light leading-relaxed text-zinc-400">
                    {release.highlights.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-white/40" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>

                  {Array.isArray(release.references) && release.references.length > 0 && (
                    <div className="mt-2.5 border-t border-white/10 pt-2">
                      <p className="mb-1.5 text-[10px] font-light tracking-wide text-zinc-500">
                        开源项目与学术致谢
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {release.references.map((ref, rIdx) => (
                          <a
                            key={rIdx}
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={ref.note || ref.name}
                            className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-white/35 hover:text-white"
                          >
                            {ref.name}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="mt-4 w-full rounded-full bg-white py-2.5 text-xs font-medium tracking-widest text-[#050507] active:scale-95"
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
