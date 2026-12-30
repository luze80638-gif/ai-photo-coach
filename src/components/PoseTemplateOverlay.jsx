import { useEffect, useMemo, useState } from 'react'
import { computeViewportAspectFrame } from '../utils/aspectRatio.js'

/**
 * 高质感人像 Pose 摆姿引导叠层（v1.9.1）
 * - 内置 6 款精绘轻颜风单线白描透明底 PNG（public/poses/*.png）
 * - 用户从手机照片提取的自定义姿势（支持「纯白线稿」与「半透明原图叠影」双模式）
 * - 统一支持左右镜像翻转、透明度（15%–95%）与缩放（0.75×–1.30×），严格裁切在当前画幅框内，绝不拍进成片
 */

function readViewportSize() {
  if (typeof window === 'undefined') return { w: 390, h: 844 }
  return { w: window.innerWidth, h: window.innerHeight }
}

export default function PoseTemplateOverlay({
  template,
  mirrored = false,
  opacity = 0.85,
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
  const isGhost = Boolean(template.isCustom && displayMode === 'ghost')
  const imgSrc = template.isCustom
    ? isGhost
      ? template.ghostDataUrl
      : template.lineartDataUrl
    : template.imageUrl

  if (!imgSrc) return null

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
        draggable={false}
        className="h-[94%] w-[96%] max-w-[480px] object-contain transition-transform duration-150"
        style={{
          transform: transformValue,
          opacity: effectiveOpacity,
          filter: isGhost
            ? 'none'
            : 'drop-shadow(0 0 5px rgba(255, 255, 255, 0.42)) drop-shadow(0 1px 4px rgba(0, 0, 0, 0.8))',
        }}
      />
    </div>
  )
}
