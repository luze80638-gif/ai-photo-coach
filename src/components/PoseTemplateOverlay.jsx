import { useEffect, useMemo, useState } from 'react'
import { computeViewportAspectFrame } from '../utils/aspectRatio.js'

/**
 * 半透明人像 Pose 摆姿线框叠层
 * - 严格收拢在当前画幅框（全屏 / 3:4 / 1:1）内部，不侵入暗边遮罩
 * - 支持一键左右镜像翻转，适配左右不同方向光线与背景
 * - 仅用于取景引导，绝不拍进最终成片
 */

function readViewportSize() {
  if (typeof window === 'undefined') return { w: 390, h: 844 }
  return { w: window.innerWidth, h: window.innerHeight }
}

export default function PoseTemplateOverlay({
  template,
  mirrored = false,
  aspectMode = 'full',
}) {
  const [viewport, setViewport] = useState(() => readViewportSize())

  useEffect(() => {
    const update = () => setViewport(readViewportSize())
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  const frame = useMemo(
    () => computeViewportAspectFrame(viewport.w, viewport.h, aspectMode),
    [viewport.w, viewport.h, aspectMode],
  )

  if (!template) return null

  const frameStyle = frame.isCropped
    ? {
        left: `${frame.x}px`,
        top: `${frame.y}px`,
        width: `${frame.width}px`,
        height: `${frame.height}px`,
      }
    : { inset: 0 }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[11] flex items-center justify-center overflow-hidden transition-all duration-200"
      style={frameStyle}
    >
      <svg
        viewBox="0 0 300 400"
        preserveAspectRatio="xMidYMid meet"
        className="h-[88%] w-[92%] max-w-[440px] transition-transform duration-200"
        style={{
          transform: mirrored ? 'scaleX(-1)' : undefined,
          filter: 'drop-shadow(0 1px 4px rgba(0, 0, 0, 0.72))',
        }}
      >
        <g
          fill="none"
          stroke="rgba(255, 255, 255, 0.62)"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="7 5"
        >
          {template.paths.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>
      </svg>
    </div>
  )
}
