import { useEffect, useState } from 'react'
import {
  BUILTIN_FILTERS,
  TINT_PRESETS,
  getTintById,
} from '../constants/filters.js'

/**
 * 底部半透明「自定义调色滤镜工坊」抽屉
 * 上半屏保持实时摄像头画面，下半屏拉滑块所见即所得，一键保存为个人专属滤镜配方！
 */

function createDraftFromFilter(baseFilter, editingCustom = null) {
  const src = editingCustom || baseFilter || BUILTIN_FILTERS[0]
  const c = src.css || {}
  return {
    id: editingCustom ? editingCustom.id : '',
    name: editingCustom ? editingCustom.name : '',
    brightness: c.brightness ?? 1,
    contrast: c.contrast ?? 1,
    saturate: c.saturate ?? 1,
    sepia: c.sepia ?? 0,
    hueRotate: c.hueRotate ?? 0,
    grayscale: c.grayscale ?? 0,
    tintId: src.tintId || 'none',
    vignette: src.vignette ?? 0,
  }
}

function draftToFilterDef(draft) {
  return {
    id: draft.id || '__draft__',
    name: draft.name.trim() || '自定义滤镜',
    isCustom: true,
    css: {
      brightness: draft.brightness,
      contrast: draft.contrast,
      saturate: draft.saturate,
      sepia: draft.sepia,
      hueRotate: draft.hueRotate,
      grayscale: draft.grayscale,
    },
    tintId: draft.tintId,
    tint: getTintById(draft.tintId),
    vignette: draft.vignette,
  }
}

export default function FilterStudioSheet({
  initialBaseFilter,
  editingCustomFilter = null,
  nextDefaultIndex = 1,
  onDraftChange,
  onSaveFilter,
  onDeleteFilter,
  onClose,
}) {
  const [draft, setDraft] = useState(() =>
    createDraftFromFilter(initialBaseFilter, editingCustomFilter),
  )

  useEffect(() => {
    onDraftChange?.(draftToFilterDef(draft))
  }, [draft, onDraftChange])

  useEffect(() => {
    return () => {
      onDraftChange?.(null)
    }
  }, [onDraftChange])

  const updateField = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
  }

  const handleLoadBase = (preset) => {
    const next = createDraftFromFilter(preset, null)
    setDraft((prev) => ({
      ...next,
      id: prev.id,
      name: prev.name,
    }))
  }

  const handleResetNeutral = () => {
    handleLoadBase(BUILTIN_FILTERS[0])
  }

  const handleSave = (e) => {
    e.preventDefault()
    const finalName = draft.name.trim() || `我的滤镜 ${nextDefaultIndex}`
    const filterId = draft.id || `custom_${Date.now()}`
    const finalFilter = draftToFilterDef({
      ...draft,
      id: filterId,
      name: finalName,
    })
    onSaveFilter(finalFilter)
    onClose()
  }

  const sliders = [
    {
      key: 'brightness',
      label: '亮度',
      min: 0.72,
      max: 1.32,
      step: 0.02,
      format: (v) => `${Math.round((v - 1) * 100) >= 0 ? '+' : ''}${Math.round((v - 1) * 100)}`,
    },
    {
      key: 'contrast',
      label: '对比度',
      min: 0.75,
      max: 1.45,
      step: 0.02,
      format: (v) => `${Math.round((v - 1) * 100) >= 0 ? '+' : ''}${Math.round((v - 1) * 100)}`,
    },
    {
      key: 'saturate',
      label: '饱和度',
      min: 0,
      max: 1.6,
      step: 0.04,
      format: (v) => `${Math.round((v - 1) * 100) >= 0 ? '+' : ''}${Math.round((v - 1) * 100)}`,
    },
    {
      key: 'sepia',
      label: '复古暖调',
      min: 0,
      max: 0.6,
      step: 0.02,
      format: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: 'hueRotate',
      label: '色相微调',
      min: -20,
      max: 20,
      step: 1,
      format: (v) => `${v > 0 ? '+' : ''}${v}°`,
    },
    {
      key: 'vignette',
      label: '电影暗角',
      min: 0,
      max: 0.45,
      step: 0.02,
      format: (v) => `${Math.round(v * 100)}%`,
    },
  ]

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="false"
      aria-label="自定义调色滤镜工坊"
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[35] mx-auto flex max-h-[58dvh] w-full max-w-md flex-col rounded-t-3xl border-t border-white/20 bg-zinc-950/88 px-4 pt-3.5 text-white shadow-[0_-8px_36px_rgba(0,0,0,0.65)] backdrop-blur-xl"
      style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
    >
      {/* 顶部标题与操作 */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            {editingCustomFilter ? '微调自定义滤镜' : '自定义调色工坊'}
          </h3>
          <p className="text-[10px] text-zinc-400">
            上半屏实时预览调色，保存后直接用于拍照与后期
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetNeutral}
            className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 active:scale-90"
          >
            重置
          </button>
          {editingCustomFilter && onDeleteFilter && (
            <button
              type="button"
              onClick={() => {
                onDeleteFilter(editingCustomFilter.id)
                onClose()
              }}
              className="rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-200 active:scale-90"
            >
              删除
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭调色工坊"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs text-zinc-300 active:scale-90"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 可滚动参数区 */}
      <form onSubmit={handleSave} className="flex flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        {/* 快捷加载底稿 */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[10px] text-zinc-400">底稿:</span>
          {BUILTIN_FILTERS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleLoadBase(preset)}
              className="shrink-0 rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-[10px] text-zinc-200 active:scale-90"
            >
              {preset.name}
            </button>
          ))}
        </div>

        {/* 6 项核心调色滑块 */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          {sliders.map((s) => (
            <div key={s.key} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300">{s.label}</span>
                <span className="font-mono text-[10px] tabular-nums text-amber-200">
                  {s.format(draft[s.key])}
                </span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={draft[s.key]}
                onChange={(e) => updateField(s.key, Number(e.target.value))}
                className="h-1.5 w-full accent-amber-300"
              />
            </div>
          ))}
        </div>

        {/* 氛围叠色 + 黑白快捷开关 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-zinc-400">叠色:</span>
          {TINT_PRESETS.map((t) => {
            const active = draft.tintId === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => updateField('tintId', t.id)}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] transition ${
                  active
                    ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                    : 'border-white/12 bg-white/5 text-zinc-300'
                }`}
              >
                {t.label}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() =>
              updateField('grayscale', draft.grayscale > 0.5 ? 0 : 1)
            }
            className={`rounded-full border px-2.5 py-0.5 text-[10px] transition ${
              draft.grayscale > 0.5
                ? 'border-white bg-white text-zinc-950 font-semibold'
                : 'border-white/12 bg-white/5 text-zinc-300'
            }`}
          >
            黑白
          </button>
        </div>

        {/* 滤镜命名与保存 */}
        <div className="flex items-center gap-2 pt-0.5">
          <input
            type="text"
            maxLength={12}
            value={draft.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder={`滤镜名称（默认：我的滤镜 ${nextDefaultIndex}）`}
            className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/55 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-300"
          />
          <button
            type="submit"
            className="shrink-0 rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 active:scale-95"
          >
            保存并使用
          </button>
        </div>
      </form>
    </div>
  )
}
