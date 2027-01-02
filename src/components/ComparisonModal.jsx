import { useEffect, useState } from 'react'
import {
  buildCssFilterString,
  renderFilteredImageFromUrl,
} from '../constants/filters.js'
import { applyWatermarkToDataUrl } from '../utils/photoCapture.js'

/**
 * 双标签「相册与后期修图」弹窗（v1.8.0）
 * - 标签 1（拍后换滤镜）：基于无滤镜原始底片，无损切换任意内置/自定义滤镜与强度、按住对比原图、长按存 iPhone 相册或一键下载
 * - 标签 2（拍前/拍后对比图）：查看并保存左右拼接对比图，支持重设“调整前”基准
 */

export default function ComparisonModal({
  records,
  capturedPhotos = [],
  filters = [],
  beforeShot,
  defaultWatermarkEnabled = false,
  onResetBaseline,
  onDownloadCollage,
  onDownloadEditedPhoto,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState(() =>
    capturedPhotos.length > 0 ? 'edit' : 'compare',
  )
  const [compareIdx, setCompareIdx] = useState(0)
  const [photoIdx, setPhotoIdx] = useState(0)
  const [exportWithWatermark, setExportWithWatermark] = useState(() =>
    Boolean(defaultWatermarkEnabled),
  )
  const [isExporting, setIsExporting] = useState(false)

  const safePhotoIdx = Math.min(photoIdx, Math.max(0, capturedPhotos.length - 1))
  const currentPhoto = capturedPhotos[safePhotoIdx] || null

  const [editFilterId, setEditFilterId] = useState(
    () => currentPhoto?.initialFilterId || 'original',
  )
  const [editIntensity, setEditIntensity] = useState(
    () => currentPhoto?.initialIntensity ?? 1,
  )
  const [renderedUrl, setRenderedUrl] = useState('')
  const [isRendering, setIsRendering] = useState(false)
  const [holdingOriginal, setHoldingOriginal] = useState(false)

  // 切换不同单张照片时，同步回显其拍摄时所用的滤镜与强度
  useEffect(() => {
    if (!currentPhoto) return
    setEditFilterId(currentPhoto.initialFilterId || 'original')
    setEditIntensity(currentPhoto.initialIntensity ?? 1)
  }, [currentPhoto?.id])

  const selectedFilter =
    filters.find((f) => f.id === editFilterId) || filters[0] || null

  // 每次切换滤镜或调整强度，在无损原始底片上重新渲染成片（支持 iOS 长按直接保存）
  useEffect(() => {
    if (activeTab !== 'edit' || !currentPhoto?.rawUrl || !selectedFilter) {
      return
    }

    let cancelled = false
    setIsRendering(true)

    renderFilteredImageFromUrl(currentPhoto.rawUrl, selectedFilter, editIntensity, 2200)
      .then((dataUrl) => {
        if (!cancelled) {
          setRenderedUrl(dataUrl)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRenderedUrl(currentPhoto.rawUrl)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsRendering(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [activeTab, currentPhoto?.rawUrl, selectedFilter, editIntensity])

  const safeCompareIdx = Math.min(compareIdx, Math.max(0, records.length - 1))
  const currentRecord = records[safeCompareIdx] || null
  const displayEditedUrl = holdingOriginal
    ? currentPhoto?.rawUrl
    : renderedUrl || currentPhoto?.rawUrl

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="相册与拍后换滤镜"
      className="fixed inset-0 z-40 flex flex-col bg-zinc-950/96 text-white backdrop-blur-md"
    >
      {/* 顶部栏 + 双标签切换 */}
      <div
        className="flex flex-col gap-2.5 border-b border-white/10 px-4 pb-3"
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">相册 & 后期换滤镜</h2>
            <p className="text-[11px] text-zinc-400">
              {activeTab === 'edit'
                ? '基于无损原始底片换滤镜 · 长按图片可直接存至相册'
                : `共 ${records.length} 组拍前/拍后对比图 · 长按可存至相册`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭相册"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 active:scale-90"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('edit')}
            className={`rounded-xl py-1.5 text-xs font-semibold transition ${
              activeTab === 'edit'
                ? 'bg-white text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            拍后换滤镜 ({capturedPhotos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compare')}
            className={`rounded-xl py-1.5 text-xs font-semibold transition ${
              activeTab === 'compare'
                ? 'bg-white text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            拍前/拍后对比 ({records.length})
          </button>
        </div>
      </div>

      {/* 标签 1：拍后无损换滤镜 */}
      {activeTab === 'edit' ? (
        <>
          <div className="flex flex-1 flex-col items-center justify-between overflow-y-auto px-4 py-3">
            {currentPhoto ? (
              <div className="flex w-full max-w-md flex-col items-center gap-3">
                {/* 照片预览区（支持 iOS 长按存储到照片 + 右下角按住对比原图） */}
                <div className="relative flex w-full justify-center">
                  <img
                    src={displayEditedUrl}
                    alt="拍后换滤镜成片"
                    className="max-h-[46dvh] w-auto max-w-full rounded-2xl border border-white/15 object-contain shadow-2xl select-auto"
                    style={{
                      WebkitTouchCallout: 'default',
                      WebkitUserSelect: 'auto',
                      userSelect: 'auto',
                    }}
                  />

                  <button
                    type="button"
                    onPointerDown={() => setHoldingOriginal(true)}
                    onPointerUp={() => setHoldingOriginal(false)}
                    onPointerLeave={() => setHoldingOriginal(false)}
                    onPointerCancel={() => setHoldingOriginal(false)}
                    className="absolute bottom-2.5 right-2.5 rounded-full border border-white/25 bg-black/65 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md active:scale-95"
                  >
                    {holdingOriginal ? '正在显示原图' : '按住看原图'}
                  </button>

                  {isRendering && (
                    <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] text-amber-200">
                      调色渲染中...
                    </span>
                  )}
                </div>

                {/* 强度滑块 */}
                {selectedFilter && selectedFilter.id !== 'original' && (
                  <div className="flex w-full items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2">
                    <span className="shrink-0 text-[11px] text-zinc-300">强度</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={Math.round(editIntensity * 100)}
                      onChange={(e) => setEditIntensity(Number(e.target.value) / 100)}
                      className="h-1 flex-1 accent-white"
                    />
                    <span className="w-9 shrink-0 text-right text-[11px] font-medium tabular-nums text-white/85">
                      {Math.round(editIntensity * 100)}%
                    </span>
                  </div>
                )}

                {/* 全部内置 + 自定义滤镜横向切换条 */}
                <div className="flex w-full items-stretch gap-2 overflow-x-auto pb-1">
                  {filters.map((item) => {
                    const isSelected = item.id === editFilterId
                    const previewCss = buildCssFilterString(item, 1, 1)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setEditFilterId(item.id)}
                        className={`relative flex w-16 shrink-0 flex-col items-center rounded-2xl border p-1.5 transition active:scale-95 ${
                          isSelected
                            ? 'border-white bg-white/15 text-white'
                            : 'border-white/10 bg-white/[0.04] text-zinc-400'
                        }`}
                      >
                        <div
                          className="relative h-8 w-full overflow-hidden rounded-lg border border-white/15"
                          style={{
                            background:
                              'linear-gradient(135deg, #fae0cc 0%, #c89f82 48%, #588a63 76%, #7bb3e0 100%)',
                            filter: previewCss === 'none' ? undefined : previewCss,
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
                          <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-white" />
                        )}
                      </button>
                    )
                  })}
                </div>

                {/* 多张照片切换缩略图 */}
                {capturedPhotos.length > 1 && (
                  <div className="flex w-full items-center gap-2 overflow-x-auto pt-1">
                    {capturedPhotos.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPhotoIdx(idx)}
                        className={`h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                          idx === safePhotoIdx
                            ? 'border-white'
                            : 'border-white/15 opacity-55'
                        }`}
                      >
                        <img
                          src={p.rawUrl}
                          alt={`已拍照片 ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="my-auto flex max-w-xs flex-col items-center text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-2xl">
                  🎨
                </div>
                <p className="text-sm font-medium text-white">还没有已拍照片</p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  按下快门拍照后，系统会自动保留最近 8 张无损原始底片，随时可以在这里重新换任意内置或自建滤镜！
                </p>
              </div>
            )}
          </div>

          <div
            className="flex items-center justify-center gap-2 border-t border-white/10 px-4 pt-3"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
          >
            {currentPhoto && (
              <div className="flex w-full max-w-md items-center gap-2">
                <button
                  type="button"
                  onClick={() => setExportWithWatermark((prev) => !prev)}
                  className={`shrink-0 rounded-full border px-3.5 py-2.5 text-xs font-medium transition active:scale-95 ${
                    exportWithWatermark
                      ? 'border-white bg-white/15 text-white'
                      : 'border-white/15 bg-white/[0.04] text-zinc-400'
                  }`}
                >
                  {exportWithWatermark ? '水印 开' : '水印 关'}
                </button>
                <button
                  type="button"
                  disabled={isRendering || isExporting || !renderedUrl}
                  onClick={async () => {
                    const baseUrl = renderedUrl || currentPhoto.rawUrl
                    const filterName = selectedFilter?.name || '原图'
                    if (!exportWithWatermark) {
                      onDownloadEditedPhoto?.(baseUrl, filterName)
                      return
                    }
                    setIsExporting(true)
                    try {
                      const stampedUrl = await applyWatermarkToDataUrl(baseUrl, {
                        zoom: currentPhoto.zoom || 1,
                        filterName,
                      })
                      onDownloadEditedPhoto?.(stampedUrl, filterName)
                    } finally {
                      setIsExporting(false)
                    }
                  }}
                  className="flex-1 rounded-full bg-white py-2.5 text-xs font-semibold text-zinc-950 active:scale-95 disabled:opacity-50"
                >
                  {isExporting
                    ? '正在合成参数水印...'
                    : `下载成片（${selectedFilter?.name || '原图'}）`}
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        /* 标签 2：拍前 / 拍后左右拼接对比图 */
        <>
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-4">
            {currentRecord ? (
              <div className="flex w-full max-w-md flex-col items-center">
                <img
                  src={currentRecord.collageUrl}
                  alt="调整前与 AI 指导后左右对比图"
                  className="max-h-[56dvh] w-full rounded-2xl border border-white/15 object-contain shadow-2xl select-auto"
                  style={{
                    WebkitTouchCallout: 'default',
                    WebkitUserSelect: 'auto',
                    userSelect: 'auto',
                  }}
                />

                <p className="mt-3 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1 text-[11px] text-zinc-300">
                  长按上方图片选择「存储到“照片”」即可保存至相册
                </p>

                {records.length > 1 && (
                  <div className="mt-4 flex w-full gap-2 overflow-x-auto pb-1">
                    {records.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCompareIdx(idx)}
                        className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                          idx === safeCompareIdx
                            ? 'border-white'
                            : 'border-white/15 opacity-55'
                        }`}
                      >
                        <img
                          src={item.collageUrl}
                          alt={`对比记录 ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex max-w-xs flex-col items-center text-center">
                {beforeShot?.imageUrl ? (
                  <div className="mb-4 overflow-hidden rounded-2xl border border-white/15 bg-black/40 p-2">
                    <img
                      src={beforeShot.imageUrl}
                      alt="已记录的调整前初始画面"
                      className="max-h-52 rounded-xl object-contain"
                    />
                    <p className="mt-2 text-[11px] text-zinc-300">
                      已自动锁定「调整前」初始帧
                      {beforeShot.score != null ? `（初始评分 ${beforeShot.score} 分）` : ''}
                    </p>
                  </div>
                ) : (
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-2xl">
                    🖼️
                  </div>
                )}
                <p className="text-sm font-medium text-white">尚未生成对比图</p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  返回取景器按 AI 导演建议调整后按下快门，系统会自动拼接“调整前 / AI 指导后”对比图。
                </p>
              </div>
            )}
          </div>

          <div
            className="flex items-center justify-center gap-3 border-t border-white/10 px-4 pt-3"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
          >
            <button
              type="button"
              onClick={onResetBaseline}
              className="flex-1 rounded-full border border-white/15 bg-white/10 py-2.5 text-xs font-medium text-zinc-100 active:scale-95"
            >
              重设「调整前」基准
            </button>

            {currentRecord && (
              <button
                type="button"
                onClick={() => onDownloadCollage(currentRecord)}
                className="flex-1 rounded-full bg-white py-2.5 text-xs font-semibold text-zinc-950 active:scale-95"
              >
                下载对比图
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
