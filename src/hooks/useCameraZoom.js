import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * 相机混合缩放 Hook（硬件光学/传感器缩放优先 + 数字裁剪缩放兜底）
 * - 自动检测 MediaStreamTrack.getCapabilities().zoom（兼容支持硬件变焦的 iOS/Android 设备）
 * - 不支持硬件 zoom 或超过硬件最大倍率时，自动无缝衔接 digitalZoom（预览 scale + Canvas 中心裁剪同步）
 * - 支持双指捏合（Pinch-to-Zoom）与快捷倍率切换
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val))
}

function roundZoom(val) {
  return Math.round(val * 10) / 10
}

function getTouchDistance(touches) {
  const dx = touches[0].clientX - touches[1].clientX
  const dy = touches[0].clientY - touches[1].clientY
  return Math.hypot(dx, dy)
}

export function useCameraZoom({ stream, containerRef, disabled = false }) {
  const [hwRange, setHwRange] = useState(null)
  const [zoom, setZoomState] = useState(1)
  const [isPinching, setIsPinching] = useState(false)

  const zoomRef = useRef(1)
  const pinchStartDistRef = useRef(null)
  const pinchStartZoomRef = useRef(1)
  const applyingRef = useRef(false)
  const pendingHwZoomRef = useRef(null)

  zoomRef.current = zoom

  // 检测当前视频轨是否支持原生硬件 zoom（切换镜头时自动重置倍率为 1x）
  useEffect(() => {
    setZoomState(1)
    const track = stream?.getVideoTracks?.()?.[0]
    if (!track || typeof track.getCapabilities !== 'function') {
      setHwRange(null)
      return
    }

    try {
      const caps = track.getCapabilities()
      if (
        caps &&
        typeof caps.zoom === 'object' &&
        caps.zoom !== null &&
        typeof caps.zoom.min === 'number' &&
        typeof caps.zoom.max === 'number' &&
        caps.zoom.max > caps.zoom.min
      ) {
        const min = roundZoom(Math.max(0.5, caps.zoom.min))
        const max = roundZoom(caps.zoom.max)
        setHwRange({ min, max })

        // 如果设备支持硬件 zoom，读取当前初始值（通常为 1）
        const settings = track.getSettings?.()
        if (typeof settings?.zoom === 'number' && Number.isFinite(settings.zoom)) {
          const initial = clamp(roundZoom(settings.zoom), min, Math.max(5, max))
          setZoomState(initial)
        }
      } else {
        setHwRange(null)
      }
    } catch {
      setHwRange(null)
    }
  }, [stream])

  const minZoom = hwRange && hwRange.min < 1 ? hwRange.min : 1
  const maxZoom = hwRange ? Math.max(5, Math.min(10, hwRange.max)) : 5

  // 计算拆分后的硬件倍率与数字倍率，避免双重放大
  const { hardwareZoom, digitalZoom } = useMemo(() => {
    if (!hwRange) {
      return { hardwareZoom: null, digitalZoom: Math.max(1, zoom) }
    }
    const clampedHw = clamp(zoom, hwRange.min, hwRange.max)
    const remainingDigital = zoom > hwRange.max ? zoom / hwRange.max : 1
    return {
      hardwareZoom: clampedHw,
      digitalZoom: Math.max(1, remainingDigital),
    }
  }, [hwRange, zoom])

  // 串行节流下发硬件 zoom 约束，防止双指快速缩放时队列堆积
  const applyHardwareZoom = useCallback(
    async (targetHwZoom) => {
      const track = stream?.getVideoTracks?.()?.[0]
      if (!track || targetHwZoom == null) return

      if (applyingRef.current) {
        pendingHwZoomRef.current = targetHwZoom
        return
      }

      applyingRef.current = true
      try {
        await track.applyConstraints({
          advanced: [{ zoom: targetHwZoom }],
        })
      } catch {
        // 部分设备在特定分辨率下拒绝 hardware zoom，降级为纯数字缩放
        setHwRange(null)
      } finally {
        applyingRef.current = false
        if (pendingHwZoomRef.current != null) {
          const next = pendingHwZoomRef.current
          pendingHwZoomRef.current = null
          if (Math.abs(next - targetHwZoom) >= 0.05) {
            applyHardwareZoom(next)
          }
        }
      }
    },
    [stream],
  )

  useEffect(() => {
    if (hardwareZoom != null) {
      applyHardwareZoom(hardwareZoom)
    }
  }, [hardwareZoom, applyHardwareZoom])

  const setZoom = useCallback(
    (nextZoom) => {
      const clamped = roundZoom(clamp(nextZoom, minZoom, maxZoom))
      setZoomState(clamped)
    },
    [minZoom, maxZoom],
  )

  const stepZoom = useCallback(
    (delta) => {
      setZoom(zoomRef.current + delta)
    },
    [setZoom],
  )

  // 绑定非 passive 双指捏合事件，阻止 iOS Safari 接管页面缩放
  useEffect(() => {
    const el = containerRef?.current
    if (!el || disabled) return

    const handleTouchStart = (e) => {
      if (e.touches.length === 2) {
        pinchStartDistRef.current = getTouchDistance(e.touches)
        pinchStartZoomRef.current = zoomRef.current
        setIsPinching(true)
      }
    }

    const handleTouchMove = (e) => {
      if (e.touches.length === 2 && pinchStartDistRef.current) {
        e.preventDefault()
        const currentDist = getTouchDistance(e.touches)
        const ratio = currentDist / pinchStartDistRef.current
        const next = clamp(pinchStartZoomRef.current * ratio, minZoom, maxZoom)
        setZoomState(roundZoom(next))
      }
    }

    const handleTouchEnd = (e) => {
      if (e.touches.length < 2) {
        pinchStartDistRef.current = null
        setIsPinching(false)
      }
    }

    el.addEventListener('touchstart', handleTouchStart, { passive: true })
    el.addEventListener('touchmove', handleTouchMove, { passive: false })
    el.addEventListener('touchend', handleTouchEnd, { passive: true })
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true })

    return () => {
      el.removeEventListener('touchstart', handleTouchStart)
      el.removeEventListener('touchmove', handleTouchMove)
      el.removeEventListener('touchend', handleTouchEnd)
      el.removeEventListener('touchcancel', handleTouchEnd)
    }
  }, [containerRef, disabled, minZoom, maxZoom])

  // 常用人像焦段预设（若镜头支持广角 <=0.6x 则自动加入 0.5x）
  const presets = useMemo(() => {
    const list = []
    if (minZoom <= 0.6) list.push(0.5)
    list.push(1, 2, 3)
    return list.filter((v) => v >= minZoom && v <= maxZoom)
  }, [minZoom, maxZoom])

  return {
    zoom,
    digitalZoom,
    minZoom,
    maxZoom,
    presets,
    isPinching,
    isHardwareZoom: Boolean(hwRange),
    setZoom,
    stepZoom,
  }
}
