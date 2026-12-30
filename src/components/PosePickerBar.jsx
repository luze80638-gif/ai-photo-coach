import { useRef } from 'react'
import { POSE_TEMPLATES } from '../constants/poseTemplates.js'

/**
 * 底部轻量人像 Pose 模板选择与微调条（v1.9.0）
 * - 支持「+ 导入照片」：端侧 MediaPipe 人像分割一键提取去背景纯白轮廓线稿 + 半透明原图叠影双模式
 * - 支持 6 款精绘柔光预设模板 + 透明度/大小缩放滑块 + 一键左右镜像翻转 + 删除自建模板
 */

export default function PosePickerBar({
  activePoseId,
  customPoses = [],
  mirrored,
  opacity = 0.8,
  scale = 1,
  displayMode = 'lineart',
  isExtracting = false,
  onSelectPose,
  onImportPhotoFile,
  onDeleteCustomPose,
  onToggleMirror,
  onChangeOpacity,
  onChangeScale,
  onToggleDisplayMode,
  onClose,
}) {
  const fileInputRef = useRef(null)
  const activeTemplate =
    customPoses.find((p) => p.id === activePoseId) ||
    POSE_TEMPLATES.find((p) => p.id === activePoseId) ||
    null

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    // 清空 value 以便连续重选同一张图也能触发
    e.target.value = ''
    if (file && onImportPhotoFile) {
      onImportPhotoFile(file)
    }
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-x-0 z-[25] mx-auto flex w-[min(94vw,430px)] flex-col gap-2 rounded-3xl border border-white/15 bg-black/78 p-3 text-white shadow-2xl backdrop-blur-md"
      style={{ bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + 88px)' }}
    >
      {/* 隐藏的本地选图输入框 */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 顶部栏：当前动作口诀 + 导入照片 / 线稿叠影切换 / 翻转 / 删除 / 完成 */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">
            {activeTemplate ? `${activeTemplate.name} · 摆姿引导` : '人像摆姿引导'}
          </p>
          <p className="truncate text-[10px] text-zinc-300">
            {isExtracting
              ? '正在端侧 AI 识别人物轮廓，请稍候...'
              : activeTemplate
                ? activeTemplate.tip
                : '支持精绘预设，或导入相册美照一键提取姿势轮廓'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-7 items-center gap-1 rounded-full border border-sky-400/50 bg-sky-500/20 px-2.5 text-[11px] font-medium text-sky-200 active:scale-90 disabled:opacity-50"
          >
            {isExtracting ? (
              <>
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-sky-200/30 border-t-sky-200" />
                <span>提取中</span>
              </>
            ) : (
              <span>+ 导入照片</span>
            )}
          </button>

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

      {/* 选中姿势后的快捷操作 + 透明度/大小双滑块 */}
      {activeTemplate && (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMirror}
                aria-label="左右镜像翻转摆姿"
                className={`flex h-6 items-center gap-1 rounded-full border px-2 text-[10px] font-medium transition active:scale-90 ${
                  mirrored
                    ? 'border-sky-400/55 bg-sky-500/25 text-sky-200'
                    : 'border-white/15 bg-white/10 text-zinc-200'
                }`}
              >
                <span>⇄</span>
                <span>左右翻转</span>
              </button>

              {activeTemplate.isCustom && (
                <button
                  type="button"
                  onClick={onToggleDisplayMode}
                  className={`flex h-6 items-center rounded-full border px-2 text-[10px] font-medium transition active:scale-90 ${
                    displayMode === 'ghost'
                      ? 'border-amber-300/55 bg-amber-400/20 text-amber-200'
                      : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  {displayMode === 'ghost' ? '模式：原图叠影' : '模式：纯白线稿'}
                </button>
              )}
            </div>

            {activeTemplate.isCustom && onDeleteCustomPose && (
              <button
                type="button"
                onClick={() => onDeleteCustomPose(activeTemplate.id)}
                className="flex h-6 items-center rounded-full border border-rose-400/35 bg-rose-500/15 px-2 text-[10px] text-rose-200 active:scale-90"
              >
                删除
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[10px] text-zinc-400">透明</span>
              <input
                type="range"
                min="15"
                max="95"
                step="5"
                value={Math.round(opacity * 100)}
                onChange={(e) => onChangeOpacity?.(Number(e.target.value) / 100)}
                className="h-1 flex-1 accent-amber-300"
              />
              <span className="w-7 shrink-0 text-right text-[10px] tabular-nums text-amber-200">
                {Math.round(opacity * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[10px] text-zinc-400">大小</span>
              <input
                type="range"
                min="75"
                max="130"
                step="5"
                value={Math.round(scale * 100)}
                onChange={(e) => onChangeScale?.(Number(e.target.value) / 100)}
                className="h-1 flex-1 accent-amber-300"
              />
              <span className="w-7 shrink-0 text-right text-[10px] tabular-nums text-amber-200">
                {Math.round(scale * 100)}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 横向滑动模板缩略图列表（无模板 + 自建照片姿势 + 6 款精绘预设） */}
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

        {/* 用户导入提取的自建姿势 */}
        {customPoses.map((pose) => {
          const isSelected = pose.id === activePoseId
          return (
            <button
              key={pose.id}
              type="button"
              onClick={() => onSelectPose(pose.id)}
              className={`relative flex w-[72px] shrink-0 flex-col items-center rounded-2xl border px-1.5 py-1.5 transition active:scale-95 ${
                isSelected
                  ? 'border-amber-300 bg-amber-400/20 text-amber-200 shadow-sm'
                  : 'border-white/12 bg-white/5 text-zinc-200'
              }`}
            >
              <div className="relative flex h-12 w-10 items-center justify-center overflow-hidden rounded-lg bg-zinc-900/90">
                <img
                  src={pose.ghostDataUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-35"
                />
                <img
                  src={pose.lineartDataUrl}
                  alt={pose.name}
                  className="relative h-full w-full object-contain"
                  style={{
                    transform: isSelected && mirrored ? 'scaleX(-1)' : undefined,
                  }}
                />
              </div>
              <span className="mt-1 max-w-full truncate text-[10px] font-medium">
                {pose.name}
              </span>
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-sky-400" />
            </button>
          )
        })}

        {/* 6 款精绘内置预设 */}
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
                  fill="currentColor"
                  fillOpacity="0.14"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {(pose.silhouettePaths || []).map((d, idx) => (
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
