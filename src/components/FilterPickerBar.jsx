import { buildCssFilterString } from '../constants/filters.js'

/**
 * 底部轻量人像滤镜选择条（内置 7 款 + 用户自定义滤镜 + 强度滑块 + 「+ 调色」入口）
 * 展开时替代变焦条位置，绝不重叠遮挡。
 */

export default function FilterPickerBar({
  filters,
  activeFilterId,
  intensity,
  onSelectFilter,
  onChangeIntensity,
  onOpenStudio,
  onEditCustomFilter,
  onClose,
}) {
  const activeFilter = filters.find((f) => f.id === activeFilterId) || filters[0]
  const showIntensity = activeFilter && activeFilter.id !== 'original'

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-x-0 z-[25] mx-auto flex w-[min(94vw,430px)] flex-col gap-2 rounded-3xl border border-white/15 bg-black/75 p-3 text-white shadow-2xl backdrop-blur-md"
      style={{ bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + 88px)' }}
    >
      {/* 顶部栏：当前滤镜名 / 强度滑块 / 自建调色按钮 / 完成 */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-semibold text-white">
            {activeFilter?.name || '原图'}
          </span>
          {activeFilter?.isCustom && (
            <button
              type="button"
              onClick={() => onEditCustomFilter(activeFilter)}
              className="rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 active:scale-90"
            >
              微调
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenStudio}
            className="flex h-7 items-center gap-1 rounded-full border border-sky-400/45 bg-sky-500/20 px-2.5 text-[11px] font-medium text-sky-200 active:scale-90"
          >
            <span>+ 调色</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 items-center rounded-full bg-white px-2.5 text-[11px] font-semibold text-zinc-950 active:scale-90"
          >
            完成
          </button>
        </div>
      </div>

      {/* 强度滑块（非原图时显示） */}
      {showIntensity && (
        <div className="flex items-center gap-2.5 px-1">
          <span className="shrink-0 text-[10px] text-zinc-400">强度</span>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={Math.round(intensity * 100)}
            onChange={(e) => onChangeIntensity(Number(e.target.value) / 100)}
            className="h-1.5 flex-1 accent-amber-300"
          />
          <span className="w-8 shrink-0 text-right text-[10px] font-semibold tabular-nums text-amber-200">
            {Math.round(intensity * 100)}%
          </span>
        </div>
      )}

      {/* 横向滤镜卡片列表 */}
      <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5">
        {filters.map((item) => {
          const isSelected = item.id === activeFilterId
          const previewFilter = buildCssFilterString(item, 1, 1)

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectFilter(item.id)}
              className={`relative flex w-16 shrink-0 flex-col items-center rounded-2xl border p-1.5 transition active:scale-95 ${
                isSelected
                  ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                  : 'border-white/12 bg-white/5 text-zinc-200'
              }`}
            >
              {/* 迷你色感预览球 */}
              <div
                className="relative h-9 w-full overflow-hidden rounded-xl border border-white/15"
                style={{
                  background:
                    'linear-gradient(135deg, #fae0cc 0%, #c89f82 48%, #588a63 76%, #7bb3e0 100%)',
                  filter: previewFilter === 'none' ? undefined : previewFilter,
                }}
              >
                {item.tint && (
                  <span
                    className="absolute inset-0"
                    style={{
                      backgroundColor: item.tint.color,
                      mixBlendMode: item.tint.blend,
                    }}
                  />
                )}
              </div>

              <span className="mt-1 max-w-full truncate text-[10px] font-medium">
                {item.name}
              </span>

              {item.isCustom && (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-sky-400" />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
