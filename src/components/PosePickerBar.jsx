import { POSE_TEMPLATES } from '../constants/poseTemplates.js'

/**
 * 底部轻量人像 Pose 模板选择条
 * - 展开时位于快门上方（替换变焦条位置，绝不重叠遮挡）
 * - 支持横向滚动选择 6 款常用摆姿 + 一键左右镜像翻转 + 关闭模板 + 收起面板
 */

export default function PosePickerBar({
  activePoseId,
  mirrored,
  onSelectPose,
  onToggleMirror,
  onClose,
}) {
  const activeTemplate =
    POSE_TEMPLATES.find((p) => p.id === activePoseId) || null

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-x-0 z-[25] mx-auto flex w-[min(94vw,420px)] flex-col gap-2 rounded-3xl border border-white/15 bg-black/72 p-3 text-white shadow-2xl backdrop-blur-md"
      style={{ bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + 88px)' }}
    >
      {/* 顶部栏：当前动作口诀 + 左右翻转 + 完成收起 */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">
            {activeTemplate ? `${activeTemplate.name} · 摆姿引导` : '选择人像摆姿参考线框'}
          </p>
          <p className="truncate text-[10px] text-zinc-300">
            {activeTemplate
              ? activeTemplate.tip
              : '半透明线框仅用于取景参考，不会拍进照片'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeTemplate && (
            <button
              type="button"
              onClick={onToggleMirror}
              aria-label="左右镜像翻转摆姿"
              className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition active:scale-90 ${
                mirrored
                  ? 'border-sky-400/55 bg-sky-500/25 text-sky-200'
                  : 'border-white/15 bg-white/10 text-zinc-200'
              }`}
            >
              <span>⇄</span>
              <span>翻转</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="收起摆姿选择条"
            className="flex h-7 items-center rounded-full bg-white px-2.5 text-[11px] font-semibold text-zinc-950 active:scale-90"
          >
            完成
          </button>
        </div>
      </div>

      {/* 横向滑动模板缩略图列表 */}
      <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5">
        {/* 关闭模板卡片 */}
        <button
          type="button"
          onClick={() => onSelectPose('')}
          className={`flex w-16 shrink-0 flex-col items-center justify-center rounded-2xl border p-2 transition active:scale-95 ${
            !activePoseId
              ? 'border-amber-300 bg-amber-400/20 text-amber-200'
              : 'border-white/12 bg-white/5 text-zinc-300'
          }`}
        >
          <span className="text-lg leading-none">⊘</span>
          <span className="mt-1.5 text-[10px] font-medium">无模板</span>
        </button>

        {POSE_TEMPLATES.map((pose) => {
          const isSelected = pose.id === activePoseId
          return (
            <button
              key={pose.id}
              type="button"
              onClick={() => onSelectPose(pose.id)}
              className={`flex w-[72px] shrink-0 flex-col items-center rounded-2xl border px-1.5 py-1.5 transition active:scale-95 ${
                isSelected
                  ? 'border-amber-300 bg-amber-400/20 text-amber-200 shadow-sm'
                  : 'border-white/12 bg-white/5 text-zinc-200'
              }`}
            >
              <svg
                viewBox="0 0 300 400"
                className="h-12 w-10"
                style={{
                  transform: isSelected && mirrored ? 'scaleX(-1)' : undefined,
                }}
              >
                <g
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {pose.paths.map((d, idx) => (
                    <path key={idx} d={d} />
                  ))}
                </g>
              </svg>
              <span className="mt-1 max-w-full truncate text-[10px] font-medium">
                {pose.name}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
