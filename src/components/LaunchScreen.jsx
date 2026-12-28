export default function LaunchScreen({ isStarting, errorMessage, onStart }) {
  return (
    <main className="relative flex h-[100dvh] w-screen flex-col items-center justify-center overflow-hidden bg-zinc-950 px-6 text-white select-none">
      {/* 背景柔和光晕 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.08)_0%,rgba(9,9,11,0)_62%)]"
      />

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
        <div className="mb-8 flex flex-col items-center">
          <span className="mb-3 inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs tracking-widest text-white/70">
            AI PORTRAIT DIRECTOR
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            AI 实时人像摄影指导助手
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
            点击下方按钮授权后置摄像头与陀螺仪，进入全屏取景器
          </p>
        </div>

        <button
          type="button"
          onClick={onStart}
          disabled={isStarting}
          className="inline-flex min-w-[220px] items-center justify-center gap-2.5 rounded-full bg-white px-8 py-4 text-base font-semibold text-zinc-950 shadow-[0_0_40px_rgba(255,255,255,0.18)] transition-transform duration-150 hover:bg-zinc-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isStarting ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-900/25 border-t-zinc-900" />
              <span>正在申请权限...</span>
            </>
          ) : (
            <span>开启 AI 摄影导演</span>
          )}
        </button>

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 w-full rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left text-xs leading-relaxed text-red-200"
          >
            {errorMessage}
          </div>
        )}
      </div>
    </main>
  )
}
