import { useEffect, useMemo, useState } from 'react'
import { computeViewportAspectFrame } from '../utils/aspectRatio.js'

/**
 * 高质感人像 Pose 摆姿引导叠层（v1.9.0）
 * - 支持两类模板：
 *   1. 内置 6 款精绘柔光剪影（1.5px 连续纯白柔光外轮廓 + 6% 极淡磨砂填充 + 轻柔细节线 + 眼线/脚底微标）
 *   2. 用户从手机照片提取的自定义姿势（支持「纯白线稿」与「半透明原图叠影」双模式）
 * - 统一支持左右镜像翻转、透明度（15%–95%）与缩放（0.75×–1.30×），严格裁切在当前画幅框内，绝不拍进成片
 */

function readViewportSize() {
  if (typeof window === 'undefined') return { w: 390, h: 844 }
  return { w: window.innerWidth, h: window.innerHeight }
}

export default function PoseTemplateOverlay({
  template,
  mirrored = false,
  opacity = 0.8,
  scale = 1,
  displayMode = 'lineart',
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

  const transformValue = `${mirrored ? 'scaleX(-1) ' : ''}scale(${scale})`

  // 自定义照片导入姿势（支持纯白 AI 抠图线稿 / 半透明原图叠影）
  if (template.isCustom) {
    const isGhost = displayMode === 'ghost'
    const imgSrc = isGhost ? template.ghostDataUrl : template.lineartDataUrl
    const effectiveOpacity = isGhost
      ? Math.min(0.68, opacity * 0.58)
      : opacity

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-[11] flex items-center justify-center overflow-hidden transition-all duration-200"
        style={frameStyle}
      >
        <img
          src={imgSrc}
          alt=""
          className="h-[92%] w-[94%] max-w-[460px] object-contain transition-transform duration-150"
          style={{
            transform: transformValue,
            opacity: effectiveOpacity,
            filter: isGhost
              ? 'none'
              : 'drop-shadow(0 0 5px rgba(255, 255, 255, 0.42)) drop-shadow(0 1px 4px rgba(0, 0, 0, 0.72))',
          }}
        />
      </div>
    )
  }

  // 内置精绘柔光人体剪影模板
  const silhouettes = template.silhouettePaths || []
  const details = template.detailPaths || []
  const anchors = template.anchors || []

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[11] flex items-center justify-center overflow-hidden transition-all duration-200"
      style={frameStyle}
    >
      <svg
        viewBox="0 0 300 400"
        preserveAspectRatio="xMidYMid meet"
        className="h-[90%] w-[94%] max-w-[450px] transition-transform duration-150"
        style={{
          transform: transformValue,
          opacity,
          filter:
            'drop-shadow(0 0 6px rgba(255, 255, 255, 0.34)) drop-shadow(0 1px 4px rgba(0, 0, 0, 0.72))',
        }}
      >
        {/* 1. 柔光连续外轮廓 + 6% 极淡半透明磨砂剪影填充 */}
        <g
          fill="rgba(255, 255, 255, 0.065)"
          stroke="rgba(255, 255, 255, 0.9)"
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {silhouettes.map((d, idx) => (
            <path key={`s-${idx}`} d={d} />
          ))}
        </g>

        {/* 2. 轻柔内部细节层次线（锁骨/叠手/腰线/椅面） */}
        {details.length > 0 && (
          <g
            fill="none"
            stroke="rgba(255, 255, 255, 0.46)"
            strokeWidth="1.05"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {details.map((d, idx) => (
              <path key={`d-${idx}`} d={d} />
            ))}
          </g>
        )}

        {/* 3. 极简构图锚点微标（眼部水平刻度 / 脚底 12% 落点锚线） */}
        {anchors.length > 0 && (
          <g
            fill="none"
            stroke="rgba(253, 224, 71, 0.68)"
            strokeWidth="0.95"
            strokeLinecap="round"
          >
            {anchors.map((a, idx) => (
              <g key={`a-${idx}`}>
                <line
                  x1={a.x1}
                  y1={a.y}
                  x2={a.x2}
                  y2={a.y}
                  strokeDasharray="3 4"
                />
                <circle
                  cx={a.x1}
                  cy={a.y}
                  r="1.7"
                  fill="rgba(253, 224, 71, 0.8)"
                  stroke="none"
                />
                <circle
                  cx={a.x2}
                  cy={a.y}
                  r="1.7"
                  fill="rgba(253, 224, 71, 0.8)"
                  stroke="none"
                />
              </g>
            ))}
          </g>
        )}
      </svg>
    </div>
  )
}
