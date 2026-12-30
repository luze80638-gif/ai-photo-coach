import { useState } from 'react'
import {
  APP_VERSION,
  CHANGELOG,
  hasUnseenUpdate,
  markCurrentVersionSeen,
} from '../constants/changelog.js'

export default function LaunchScreen({ isStarting, errorMessage, onStart }) {
  const [isUnseen, setIsUnseen] = useState(() => hasUnseenUpdate())
  const [showHistory, setShowHistory] = useState(false)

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
    <main className="relative flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-zinc-950 px-5 py-6 text-white select-none">
      {/* 背景柔和光晕 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.08)_0%,rgba(9,9,11,0)_62%)]"
      />

      {/* 顶部版本号徽章 */}
      <div
        className="relative z-10 flex w-full max-w-sm items-center justify-between"
        style={{ paddingTop: 'max(4px, env(safe-area-inset-top))' }}
      >
        <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] tracking-widest text-white/75">
          JINGYU · AI LENS DIRECTOR
        </span>
        <button
          type="button"
          onClick={handleOpenHistory}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium tabular-nums text-zinc-200 transition active:scale-95"
        >
          <span>{APP_VERSION}</span>
          {isUnseen && (
            <span className="rounded-full bg-emerald-400 px-1.5 py-[1px] text-[9px] font-bold text-zinc-950">
              NEW
            </span>
          )}
        </button>
      </div>

      {/* 中央主标题（「镜语 · Jingyu」斜体艺术字）与启动按钮 */}
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
        <div className="mb-6 flex flex-col items-center">
          <img
            src="/brand/jingyu-wordmark-light.png"
            alt="镜语 Jingyu"
            draggable={false}
            className="h-24 w-auto object-contain drop-shadow-[0_4px_24px_rgba(255,255,255,0.2)]"
          />
          <h1 className="sr-only">镜语 · AI 实时人像摄影导演</h1>
          <p className="mt-1.5 text-sm font-medium tracking-wide text-zinc-200">
            AI 实时人像摄影导演
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            点击下方按钮授权摄像头与陀螺仪，开启实时构图与语音指挥
          </p>
        </div>

        <button
          type="button"
          onClick={handleStartClick}
          disabled={isStarting}
          className="inline-flex min-w-[220px] items-center justify-center gap-2.5 rounded-full bg-white px-8 py-4 text-base font-semibold text-zinc-950 shadow-[0_0_40px_rgba(255,255,255,0.18)] transition-transform duration-150 hover:bg-zinc-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isStarting ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-900/25 border-t-zinc-900" />
              <span>正在申请权限...</span>
            </>
          ) : (
            <span>开启镜语导演</span>
          )}
        </button>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 w-full rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left text-xs leading-relaxed text-red-200"
          >
            {errorMessage}
          </div>
        )}
      </div>

      {/* 底部精简更新公告卡片 */}
      {latestRelease && (
        <section
          aria-label="最新更新公告"
          className="relative z-10 w-full max-w-sm rounded-2xl border border-white/12 bg-white/[0.04] p-3.5 text-left backdrop-blur-md"
          style={{ marginBottom: 'max(4px, env(safe-area-inset-bottom))' }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="rounded-md bg-sky-400/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-sky-300">
                {latestRelease.version}
              </span>
              <span className="truncate text-xs font-semibold text-white">
                {latestRelease.title}
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenHistory}
              className="shrink-0 text-[11px] text-sky-300 underline-offset-2 hover:underline active:opacity-75"
            >
              历史版本
            </button>
          </div>

          <ul className="space-y-1 text-[11px] leading-relaxed text-zinc-300">
            {latestRelease.highlights.slice(0, 3).map((item, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                <span className="line-clamp-2">{item}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 历史版本更新记录弹窗 */}
      {showHistory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="历史版本更新日志"
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 px-5 backdrop-blur-md"
          onClick={() => setShowHistory(false)}
        >
          <div
            className="flex max-h-[82dvh] w-full max-w-sm flex-col rounded-3xl border border-white/15 bg-zinc-900/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">版本更新公告</h2>
                <p className="text-[11px] text-zinc-400">
                  当前运行版本：{APP_VERSION}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="关闭更新日志"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-300 active:scale-90"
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
                      ? 'border-sky-400/35 bg-sky-500/10'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                        {release.version}
                      </span>
                      {idx === 0 && (
                        <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                          当前最新
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] tabular-nums text-zinc-400">
                      {release.date}
                    </span>
                  </div>

                  <p className="mb-1.5 text-xs font-semibold text-zinc-100">
                    {release.title}
                  </p>

                  <ul className="space-y-1 text-[11px] leading-relaxed text-zinc-300">
                    {release.highlights.map((line, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-zinc-400" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>

                  {Array.isArray(release.references) && release.references.length > 0 && (
                    <div className="mt-2.5 border-t border-white/10 pt-2">
                      <p className="mb-1 text-[10px] font-medium text-zinc-400">
                        参考开源项目与学术资料
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {release.references.map((ref, rIdx) => (
                          <a
                            key={rIdx}
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={ref.note || ref.name}
                            className="inline-flex items-center rounded-full border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/20"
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
              className="mt-4 w-full rounded-full bg-white py-2.5 text-sm font-semibold text-zinc-950 active:scale-95"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
