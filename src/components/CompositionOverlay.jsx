import { useEffect, useRef } from 'react'

/**
 * 构图参考线 + 脚底安全线 + 中央动态水平仪叠层
 * 构图模式：
 * - thirds：九宫格三分线 + 脚底安全线
 * - golden：黄金比例分割线（38.2% / 61.8%）+ 趣味点 + 脚底安全线
 * - foot_only：仅脚底安全线
 * - off：关闭全部辅助线
 */

const GRID_STORAGE_KEY = 'ai_photo_coach_grid_mode_v1'
const LEVEL_STORAGE_KEY = 'ai_photo_coach_level_enabled_v1'
const LEVEL_SNAP_THRESHOLD_DEG = 1.5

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

export default function CompositionOverlay({
  gridMode = 'thirds',
  levelEnabled = true,
  rollAngle = null,
  pitchBeta = null,
  lastFrameKB = null,
}) {
  const wasLevelRef = useRef(false)

  const showLevel =
    levelEnabled &&
    rollAngle !== null &&
    Number.isFinite(rollAngle) &&
    Math.abs(rollAngle) <= 35

  const isLevel = showLevel && Math.abs(rollAngle) <= LEVEL_SNAP_THRESHOLD_DEG

  // 刚进入水平状态时触发一次轻触感反馈（支持震动的安卓/鸿蒙设备）
  useEffect(() => {
    if (isLevel && !wasLevelRef.current) {
      try {
        navigator.vibrate?.(4)
      } catch {
        // 非阻塞
      }
    }
    wasLevelRef.current = isLevel
  }, [isLevel])

  const displayAngle = isLevel ? 0 : rollAngle || 0
  const showFootLine = gridMode !== 'off'

  return (
    <>
      {/* 1. 全屏构图网格层（九宫格 / 黄金比例） */}
      {(gridMode === 'thirds' || gridMode === 'golden') && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none fixed inset-0 z-10 h-full w-full"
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
              {/* 黄金分割 4 个视觉趣味交点 */}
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

      {/* 2. 中央动态水平仪（端平误差 <= 1.5° 时自动变翠绿色） */}
      {showLevel && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        >
          <div className="relative flex h-6 w-36 items-center justify-center">
            {/* 左右固定基准短线 */}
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

            {/* 中央动态旋转水平线 */}
            <span
              className={`h-[1.8px] rounded-full transition-colors duration-150 will-change-transform ${
                isLevel
                  ? 'w-24 bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                  : 'w-20 bg-white/85 shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
              }`}
              style={{
                transform: `rotate(${displayAngle}deg)`,
              }}
            />
          </div>

          {/* 倾斜时显示微弱倾角数字，端平时自动隐藏保持简洁 */}
          {!isLevel && (
            <span className="mt-0.5 rounded-full bg-black/40 px-1.5 py-[1px] text-[10px] font-medium tabular-nums text-white/80 backdrop-blur-sm">
              {Math.round(Math.abs(rollAngle))}°
            </span>
          )}
        </div>
      )}

      {/* 3. 屏幕底部 12% 处的半透明白色水平虚线（脚底安全线） */}
      {showFootLine && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 z-10"
          style={{ bottom: '12%' }}
        >
          <div className="mb-1 flex items-center justify-between px-3">
            <span className="text-[10px] tracking-wider text-white/50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
              {pitchBeta != null ? `倾角 ${Math.round(pitchBeta)}°` : ''}
              {pitchBeta != null && lastFrameKB ? ' · ' : ''}
              {lastFrameKB ? `${lastFrameKB}KB` : ''}
            </span>
            <span className="text-[10px] tracking-wider text-white/60 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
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
    </>
  )
}
