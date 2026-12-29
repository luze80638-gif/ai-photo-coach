import { useEffect, useMemo, useRef, useState } from 'react'
import { computeViewportAspectFrame } from '../utils/aspectRatio.js'

/**
 * 画幅遮罩（全屏 / 3:4 / 1:1）+ 构图参考线 + 脚底安全线 + 中央 60/120fps 动态水平仪叠层
 * - 切换 3:4 或 1:1 时，九宫格/黄金比例与底部 12% 脚底安全线自动收拢贴合当前画幅框内部
 * - 水平仪通过独立 requestAnimationFrame + 直接 DOM transform 更新，零 React 重渲染与原生级丝滑手感
 */

const GRID_STORAGE_KEY = 'ai_photo_coach_grid_mode_v1'
const LEVEL_STORAGE_KEY = 'ai_photo_coach_level_enabled_v1'
const LEVEL_ENTER_DEG = 1.4
const LEVEL_EXIT_DEG = 1.9

export const GRID_MODES = [
  { id: 'thirds', label: '九宫格' },
  { id: 'golden', label: '黄金比例' },
  { id: 'foot_only', label: '仅脚底线' },
  { id: 'off', label: '关闭' },
]

export function loadGridMode() {
  try {
    const saved = window.localStorage.getItem(GRID_STORAGE_KEY)
    if (GRID_MODES.some((m) => m.id === saved)) {
      return saved
    }
  } catch {
    // 忽略无痕模式存储限制
  }
  return 'thirds'
}

export function saveGridMode(mode) {
  const valid = GRID_MODES.some((m) => m.id === mode) ? mode : 'thirds'
  try {
    window.localStorage.setItem(GRID_STORAGE_KEY, valid)
  } catch {
    // 忽略无痕模式存储限制
  }
  return valid
}

export function loadLevelEnabled() {
  try {
    const saved = window.localStorage.getItem(LEVEL_STORAGE_KEY)
    if (saved === 'false') return false
    if (saved === 'true') return true
  } catch {
    // ignore
  }
  return true
}

export function saveLevelEnabled(enabled) {
  const next = Boolean(enabled)
  try {
    window.localStorage.setItem(LEVEL_STORAGE_KEY, String(next))
  } catch {
    // ignore
  }
  return next
}

function readViewportSize() {
  if (typeof window === 'undefined') return { w: 390, h: 844 }
  return { w: window.innerWidth, h: window.innerHeight }
}

export default function CompositionOverlay({
  gridMode = 'thirds',
  aspectMode = 'full',
  levelEnabled = true,
  rollAngleRef = null,
  pitchBeta = null,
  lastFrameKB = null,
  edgeStatusLabel = '',
}) {
  const [viewport, setViewport] = useState(() => readViewportSize())
  const [isVisible, setIsVisible] = useState(false)
  const [isLevel, setIsLevel] = useState(false)

  const barRef = useRef(null)
  const degRef = useRef(null)
  const visibleRef = useRef(false)
  const levelRef = useRef(false)
  const displayRollRef = useRef(null)
  const lastDegTextRef = useRef('')

  useEffect(() => {
    const updateSize = () => setViewport(readViewportSize())
    window.addEventListener('resize', updateSize)
    window.addEventListener('orientationchange', updateSize)
    return () => {
      window.removeEventListener('resize', updateSize)
      window.removeEventListener('orientationchange', updateSize)
    }
  }, [])

  const frame = useMemo(
    () => computeViewportAspectFrame(viewport.w, viewport.h, aspectMode),
    [viewport.w, viewport.h, aspectMode],
  )

  // 独立 rAF 动画循环：按设备真实刷新率（60Hz / 120Hz）直接驱动 GPU transform，彻底消除顿挫
  useEffect(() => {
    if (!levelEnabled) {
      visibleRef.current = false
      levelRef.current = false
      displayRollRef.current = null
      setIsVisible(false)
      setIsLevel(false)
      return
    }

    let rafId = 0
    let lastTime = performance.now()

    const step = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now

      const target = rollAngleRef?.current
      const valid =
        typeof target === 'number' &&
        Number.isFinite(target) &&
        Math.abs(target) <= 35

      if (!valid) {
        displayRollRef.current = null
        if (visibleRef.current) {
          visibleRef.current = false
          setIsVisible(false)
        }
        if (levelRef.current) {
          levelRef.current = false
          setIsLevel(false)
        }
        rafId = window.requestAnimationFrame(step)
        return
      }

      if (!visibleRef.current) {
        visibleRef.current = true
        setIsVisible(true)
      }

      if (displayRollRef.current === null) {
        displayRollRef.current = target
      } else {
        const alpha = 1 - Math.exp(-dt * 18)
        displayRollRef.current += (target - displayRollRef.current) * alpha
      }

      const smoothed = displayRollRef.current
      const absDeg = Math.abs(smoothed)

      const nextLevel = levelRef.current
        ? absDeg <= LEVEL_EXIT_DEG
        : absDeg <= LEVEL_ENTER_DEG

      if (nextLevel !== levelRef.current) {
        levelRef.current = nextLevel
        setIsLevel(nextLevel)
        if (nextLevel) {
          try {
            navigator.vibrate?.(4)
          } catch {
            // 非阻塞
          }
        }
      }

      const visualAngle = nextLevel ? 0 : smoothed
      if (barRef.current) {
        barRef.current.style.transform = `rotate3d(0, 0, 1, ${visualAngle.toFixed(2)}deg)`
      }

      if (degRef.current && !nextLevel) {
        const text = `${Math.round(absDeg)}°`
        if (text !== lastDegTextRef.current) {
          lastDegTextRef.current = text
          degRef.current.textContent = text
        }
      }

      rafId = window.requestAnimationFrame(step)
    }

    rafId = window.requestAnimationFrame(step)

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [levelEnabled, rollAngleRef])

  const showFootLine = gridMode !== 'off'

  const frameBoxStyle = frame.isCropped
    ? {
        left: `${frame.x}px`,
        top: `${frame.y}px`,
        width: `${frame.width}px`,
        height: `${frame.height}px`,
      }
    : {
        inset: 0,
      }

  const bottomMaskHeight = Math.max(0, viewport.h - (frame.y + frame.height))
  const rightMaskWidth = Math.max(0, viewport.w - (frame.x + frame.width))

  return (
    <>
      {/* 0. 画幅暗边遮罩（仅 3:4 / 1:1 裁切画幅时显示） */}
      {frame.isCropped && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[8]">
          {frame.y > 0 && (
            <div
              className="absolute inset-x-0 top-0 bg-black/68 transition-all duration-200"
              style={{ height: `${frame.y}px` }}
            />
          )}
          {bottomMaskHeight > 0 && (
            <div
              className="absolute inset-x-0 bottom-0 bg-black/68 transition-all duration-200"
              style={{ height: `${bottomMaskHeight}px` }}
            />
          )}
          {frame.x > 0 && (
            <div
              className="absolute left-0 bg-black/68 transition-all duration-200"
              style={{
                top: `${frame.y}px`,
                width: `${frame.x}px`,
                height: `${frame.height}px`,
              }}
            />
          )}
          {rightMaskWidth > 0 && (
            <div
              className="absolute right-0 bg-black/68 transition-all duration-200"
              style={{
                top: `${frame.y}px`,
                width: `${rightMaskWidth}px`,
                height: `${frame.height}px`,
              }}
            />
          )}
          {/* 画幅边界细框 */}
          <div
            className="absolute border border-white/25 transition-all duration-200"
            style={frameBoxStyle}
          />
        </div>
      )}

      {/* 1. 构图网格层 + 脚底安全线（严格贴合当前画幅框内部） */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-10 overflow-hidden transition-all duration-200"
        style={frameBoxStyle}
      >
        {(gridMode === 'thirds' || gridMode === 'golden') && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            {gridMode === 'thirds' && (
              <g
                stroke="rgba(255, 255, 255, 0.28)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              >
                <line x1="33.333" y1="0" x2="33.333" y2="100" />
                <line x1="66.667" y1="0" x2="66.667" y2="100" />
                <line x1="0" y1="33.333" x2="100" y2="33.333" />
                <line x1="0" y1="66.667" x2="100" y2="66.667" />
              </g>
            )}

            {gridMode === 'golden' && (
              <>
                <g
                  stroke="rgba(255, 255, 255, 0.28)"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                >
                  <line x1="38.2" y1="0" x2="38.2" y2="100" />
                  <line x1="61.8" y1="0" x2="61.8" y2="100" />
                  <line x1="0" y1="38.2" x2="100" y2="38.2" />
                  <line x1="0" y1="61.8" x2="100" y2="61.8" />
                </g>
                <g fill="rgba(252, 211, 77, 0.65)">
                  <circle cx="38.2" cy="38.2" r="0.65" />
                  <circle cx="61.8" cy="38.2" r="0.65" />
                  <circle cx="38.2" cy="61.8" r="0.65" />
                  <circle cx="61.8" cy="61.8" r="0.65" />
                </g>
              </>
            )}
          </svg>
        )}

        {/* 画幅底部 12% 处的半透明白色水平虚线（脚底安全线） */}
        {showFootLine && (
          <div className="absolute inset-x-0" style={{ bottom: '12%' }}>
            <div className="mb-1 flex items-center justify-between px-3">
              <span className="text-[10px] tracking-wider text-white/55 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                {[
                  pitchBeta != null ? `倾角 ${Math.round(pitchBeta)}°` : '',
                  edgeStatusLabel,
                  lastFrameKB ? `${lastFrameKB}KB` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <span className="text-[10px] tracking-wider text-white/65 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                脚底安全线
              </span>
            </div>
            <svg className="block h-[2px] w-full" preserveAspectRatio="none">
              <line
                x1="0"
                y1="1"
                x2="100%"
                y2="1"
                stroke="rgba(255, 255, 255, 0.65)"
                strokeWidth="1.5"
                strokeDasharray="10 8"
              />
            </svg>
          </div>
        )}
      </div>

      {/* 2. 中央动态水平仪（60/120fps rAF 驱动，端平时自动变翠绿色） */}
      {levelEnabled && isVisible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        >
          <div className="relative flex h-6 w-36 items-center justify-center">
            <span
              className={`absolute left-0 h-[1.5px] w-4 rounded-full transition-colors duration-150 ${
                isLevel
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                  : 'bg-white/55'
              }`}
            />
            <span
              className={`absolute right-0 h-[1.5px] w-4 rounded-full transition-colors duration-150 ${
                isLevel
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                  : 'bg-white/55'
              }`}
            />

            <span
              ref={barRef}
              className={`h-[1.8px] rounded-full transition-[width,background-color] duration-150 will-change-transform ${
                isLevel
                  ? 'w-24 bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                  : 'w-20 bg-white/85 shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
              }`}
            />
          </div>

          <span
            ref={degRef}
            className={`mt-0.5 rounded-full bg-black/40 px-1.5 py-[1px] text-[10px] font-medium tabular-nums text-white/80 backdrop-blur-sm transition-opacity duration-150 ${
              isLevel ? 'opacity-0' : 'opacity-100'
            }`}
          />
        </div>
      )}
    </>
  )
}
