import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * iPhone 原生相机风格变焦刻度盘组件
 * - 收起态：紧凑的快捷倍率圆钮（0.5× / 1× / 2× / 3×），单击直接切焦并自动切镜头
 * - 展开态：在变焦条上按住并左右滑动即平滑展开为 0.1× 高精度刻度尺，
 *   左滑放大、右滑缩小（模拟标尺在固定黄色中心指针下滑动），经过整倍焦段轻吸附，松手 1.5 秒自动收起
 */

const COLLAPSE_DELAY_MS = 1500
const DRAG_ACTIVATION_PX = 6

// 将倍率映射为视觉均匀的对数标尺像素位置（每翻一倍焦距占 108px，手感与 iPhone 相机一致）
const PX_PER_OCTAVE = 108

function zoomToTrackPx(z, minZoom) {
  const safeZ = Math.max(minZoom, z)
  return Math.log2(safeZ / minZoom) * PX_PER_OCTAVE
}

function trackPxToZoom(px, minZoom, maxZoom) {
  const raw = minZoom * Math.pow(2, px / PX_PER_OCTAVE)
  const clamped = Math.min(maxZoom, Math.max(minZoom, raw))
  return Math.round(clamped * 10) / 10
}

function formatPresetLabel(val) {
  return Number.isInteger(val) ? `${val}` : `${val}`
}

export default function ZoomControl({
  zoom,
  minZoom,
  maxZoom,
  presets,
  isPinching,
  isSwitchingLens,
  activeLensLabel,
  onSelectPreset,
  onSlideZoom,
  onDragStateChange,
  leftSlot = null,
  rightSlot = null,
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  const dragStateRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startTrackPx: 0,
    hasMoved: false,
    lastHapticPreset: null,
  })
  const collapseTimerRef = useRef(null)
  const suppressNextClickRef = useRef(false)

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current) {
      window.clearTimeout(collapseTimerRef.current)
      collapseTimerRef.current = null
    }
  }, [])

  const scheduleCollapse = useCallback(() => {
    clearCollapseTimer()
    collapseTimerRef.current = window.setTimeout(() => {
      collapseTimerRef.current = null
      setIsExpanded(false)
    }, COLLAPSE_DELAY_MS)
  }, [clearCollapseTimer])

  useEffect(() => {
    return () => {
      clearCollapseTimer()
    }
  }, [clearCollapseTimer])

  // 生成 0.1× 步进刻度表（避开高倍过密，>3× 时每 0.2× 画一道细刻度更清爽）
  const ticks = useMemo(() => {
    const list = []
    const startTenths = Math.round(minZoom * 10)
    const endTenths = Math.round(maxZoom * 10)

    for (let t = startTenths; t <= endTenths; t += 1) {
      const value = t / 10
      const isMajor =
        t === 5 || t === 10 || t === 20 || t === 30 || t === 40 || t === 50 || t === endTenths
      const isHalf = t === 15 || t === 25 || t === 35 || t === 45

      // 3× 以上仅绘制 0.2× 间隔与主要刻度，保持标尺视觉呼吸感
      if (value > 3 && !isMajor && !isHalf && t % 2 !== 0) {
        continue
      }

      list.push({
        value,
        px: zoomToTrackPx(value, minZoom),
        isMajor,
        isHalf,
      })
    }
    return list
  }, [minZoom, maxZoom])

  // 找到当前最接近的预设圆钮索引，用于在收起态高亮并展示实时倍率（如 1.7×）
  const activePresetValue = useMemo(() => {
    let best = presets[0] ?? 1
    let minDiff = Infinity
    for (const p of presets) {
      const diff = Math.abs(Math.log2(zoom / p))
      if (diff < minDiff) {
        minDiff = diff
        best = p
      }
    }
    return best
  }, [zoom, presets])

  const handlePointerDown = (e) => {
    e.stopPropagation()
    clearCollapseTimer()

    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startTrackPx: zoomToTrackPx(zoom, minZoom),
      hasMoved: false,
      lastHapticPreset: null,
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // 忽略部分浏览器不支持 pointer capture
    }
  }

  const handlePointerMove = (e) => {
    const st = dragStateRef.current
    if (!st.active || st.pointerId !== e.pointerId) return
    e.stopPropagation()

    const dx = e.clientX - st.startX
    if (!st.hasMoved && Math.abs(dx) >= DRAG_ACTIVATION_PX) {
      st.hasMoved = true
      suppressNextClickRef.current = true
      setIsExpanded(true)
      setIsDragging(true)
      onDragStateChange?.(true)
    }

    if (!st.hasMoved) return

    // 左滑（dx < 0）标尺向左移动 -> 倍率增大；右滑（dx > 0）标尺向右移动 -> 倍率减小
    const nextTrackPx = st.startTrackPx - dx
    let nextZoom = trackPxToZoom(nextTrackPx, minZoom, maxZoom)

    // 经过整倍预设时轻微吸附与触感反馈
    for (const preset of presets) {
      if (Math.abs(nextZoom - preset) <= 0.04) {
        nextZoom = preset
        if (st.lastHapticPreset !== preset) {
          st.lastHapticPreset = preset
          try {
            navigator.vibrate?.(5)
          } catch {
            // 非阻塞
          }
        }
        break
      }
    }

    onSlideZoom(nextZoom)
  }

  const finishDrag = (e) => {
    const st = dragStateRef.current
    if (!st.active || st.pointerId !== e.pointerId) return
    e.stopPropagation()

    const wasDragged = st.hasMoved
    dragStateRef.current.active = false
    dragStateRef.current.pointerId = null

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // ignore
    }

    if (wasDragged) {
      setIsDragging(false)
      onDragStateChange?.(false)
      scheduleCollapse()
      window.setTimeout(() => {
        suppressNextClickRef.current = false
      }, 120)
    } else if (isExpanded) {
      scheduleCollapse()
    }
  }

  const handlePresetClick = (e, preset) => {
    e.stopPropagation()
    if (suppressNextClickRef.current) return
    onSelectPreset(preset)
    if (isExpanded) {
      scheduleCollapse()
    }
  }

  const currentTrackPx = zoomToTrackPx(zoom, minZoom)
  const showDial = isExpanded || isPinching

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="pointer-events-none fixed inset-x-0 z-20 flex flex-col items-center gap-1.5"
      style={{ bottom: 'calc(12% + 20px)' }}
    >
      {/* 展开刻度盘或双指捏合时，顶部浮现精准倍率读数与当前镜头标（哈苏纯黑白极简风） */}
      {showDial && (
        <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-0.5 text-xs font-medium tabular-nums text-white shadow-md backdrop-blur-md">
          <span>{zoom.toFixed(1)}×</span>
          <span className="h-2.5 w-[1px] bg-white/25" />
          <span className="text-[10px] font-light text-white/75">
            {isSwitchingLens ? '切换镜头...' : activeLensLabel}
          </span>
        </div>
      )}

      {/* 交互主体：收起时两侧可挂载极简「姿势 / 滤镜」触点，滑动时平滑展开为纯白刻度滑轨 */}
      <div className="flex items-center justify-center gap-4">
        {!showDial && leftSlot}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          role="slider"
          aria-label="滑动调整相机变焦倍数"
          aria-valuemin={minZoom}
          aria-valuemax={maxZoom}
          aria-valuenow={zoom}
          className="pointer-events-auto touch-none select-none"
        >
          {showDial ? (
            <div className="relative flex h-12 w-[min(86vw,340px)] flex-col justify-center overflow-hidden rounded-full border border-white/15 bg-black/60 shadow-2xl backdrop-blur-md">
              {/* 左右渐变渐隐遮罩 */}
              <div
                className="relative h-full w-full"
                style={{
                  maskImage:
                    'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
                }}
              >
                {/* 移动的刻度尺 */}
                <div
                  className="absolute left-1/2 top-0 h-full will-change-transform"
                  style={{
                    transform: `translate3d(${-currentTrackPx}px, 0, 0)`,
                    transition: isDragging || isPinching ? 'none' : 'transform 120ms ease-out',
                  }}
                >
                  {ticks.map((tick) => (
                    <div
                      key={tick.value}
                      className="absolute top-2 flex -translate-x-1/2 flex-col items-center"
                      style={{ left: `${tick.px}px` }}
                    >
                      <span
                        className={
                          tick.isMajor
                            ? 'h-4 w-[1.5px] rounded-full bg-white'
                            : tick.isHalf
                              ? 'h-3 w-[1.2px] rounded-full bg-white/70'
                              : 'h-2 w-[1px] rounded-full bg-white/35'
                        }
                      />
                      {tick.isMajor && (
                        <span className="mt-1 text-[9px] font-light tabular-nums text-white/75">
                          {formatPresetLabel(tick.value)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 中央固定纯白光学指针 */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1.5 h-5 w-[2px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]"
              />
            </div>
          ) : (
            <div className="flex items-center gap-0.5 rounded-full border border-white/12 bg-black/45 p-1 shadow-lg backdrop-blur-md">
              {presets.map((preset) => {
                const isActive = preset === activePresetValue
                const showCustomDecimal = isActive && Math.abs(zoom - preset) >= 0.1
                const labelText = showCustomDecimal
                  ? `${zoom.toFixed(1)}×`
                  : isActive
                    ? `${formatPresetLabel(preset)}×`
                    : formatPresetLabel(preset)

                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={(e) => handlePresetClick(e, preset)}
                    className={`flex h-7 min-w-[30px] items-center justify-center rounded-full px-1.5 text-[11px] font-medium tabular-nums transition-all duration-150 active:scale-90 ${
                      isActive
                        ? 'bg-white text-[#050507] shadow-sm'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {labelText}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {!showDial && rightSlot}
      </div>
    </div>
  )
}
