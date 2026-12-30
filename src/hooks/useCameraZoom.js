import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildRearLensMap,
  getLensBaseZoom,
  getLensDisplayTag,
} from '../utils/permissions.js'

/**
 * 相机混合缩放 + 多焦段自动切换物理镜头 Hook
 * - 硬件光学/传感器变焦优先，无缝衔接数字裁剪缩放
 * - 当设备枚举出后置超广角（0.5x）/ 主摄（1x）/ 长焦（3x）物理镜头时，
 *   按倍率自动防抖切换对应镜头，并按各镜头原生基准倍率折算 digitalZoom（长焦端享光学画质）
 * - 支持双指捏合（Pinch-to-Zoom）与 iPhone 同款滑动刻度盘联动
 */

const AUTO_LENS_SWITCH_DEBOUNCE_MS = 260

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

export function useCameraZoom({
  stream,
  containerRef,
  disabled = false,
  isFrontCamera = false,
  cameras = [],
  activeDeviceId = '',
  isSwitchingCamera = false,
  onRequestLensSwitch,
}) {
  const [hwRange, setHwRange] = useState(null)
  const [zoom, setZoomState] = useState(1)
  const [isPinching, setIsPinching] = useState(false)
  const [isDialDragging, setIsDialDragging] = useState(false)

  const zoomRef = useRef(1)
  const pinchStartDistRef = useRef(null)
  const pinchStartZoomRef = useRef(1)
  const applyingRef = useRef(false)
  const pendingHwZoomRef = useRef(null)
  const lastAppliedHwZoomRef = useRef(1)
  const lensSwitchTimerRef = useRef(null)
  const wasInteractingRef = useRef(false)
  const onRequestLensSwitchRef = useRef(onRequestLensSwitch)

  zoomRef.current = zoom
  onRequestLensSwitchRef.current = onRequestLensSwitch

  const rearLensMap = useMemo(
    () => buildRearLensMap(cameras, activeDeviceId),
    [cameras, activeDeviceId],
  )

  const activeCamera = useMemo(
    () => cameras.find((c) => c.deviceId === activeDeviceId) || null,
    [cameras, activeDeviceId],
  )

  const isFrontActive = Boolean(isFrontCamera || activeCamera?.isFront)
  const activeBaseZoom = useMemo(
    () => (isFrontActive ? 1 : getLensBaseZoom(activeDeviceId, rearLensMap)),
    [isFrontActive, activeDeviceId, rearLensMap],
  )
  const activeLensLabel = useMemo(
    () =>
      isFrontActive
        ? '前置'
        : getLensDisplayTag(activeDeviceId, rearLensMap, cameras),
    [isFrontActive, activeDeviceId, rearLensMap, cameras],
  )

  // 检测当前视频轨是否支持原生硬件 zoom（自动切镜头时保留当前 zoom 不重置）
  useEffect(() => {
    lastAppliedHwZoomRef.current = 1
    const track = stream?.getVideoTracks?.()?.[0]
    if (!track || typeof track.getCapabilities !== 'function') {
      setHwRange(null)
      return
    }

    try {
      const caps = track.getCapabilities()
      const settings =
        typeof track.getSettings === 'function' ? track.getSettings() || {} : {}
      if (typeof settings.zoom === 'number' && Number.isFinite(settings.zoom)) {
        lastAppliedHwZoomRef.current = settings.zoom
      }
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
      } else {
        setHwRange(null)
      }
    } catch {
      setHwRange(null)
    }
  }, [stream])

  const hasUltraWideOption =
    (!isFrontActive && Boolean(rearLensMap.ultraWide)) ||
    Boolean(hwRange && hwRange.min <= 0.6)

  const minZoom = hasUltraWideOption ? 0.5 : 1
  const maxZoom = hwRange ? Math.max(5, Math.min(10, hwRange.max)) : 5

  // 按目标倍率选择最合适的物理后置镜头
  // 若当前摄像头本身是融合多摄（或原生硬件变焦已覆盖目标焦段，如 0.5x~5x），优先走系统零黑屏原生光学变焦，不再硬切流
  const resolveTargetLens = useCallback(
    (targetZoom) => {
      if (isFrontActive || !rearLensMap.main) return null
      const isFusedVirtualCamera =
        activeCamera?.lensRole === 'virtualMulti' ||
        Boolean(hwRange && activeBaseZoom === 1 && hwRange.min <= 0.6 && hwRange.max >= 3)

      if (isFusedVirtualCamera) {
        return null
      }

      if (targetZoom < 0.9) {
        if (hwRange && activeBaseZoom === 1 && hwRange.min <= 0.6) {
          return null
        }
        if (rearLensMap.ultraWide) {
          return rearLensMap.ultraWide
        }
      }
      if (targetZoom >= 2.8 && rearLensMap.telephoto) {
        return rearLensMap.telephoto
      }
      return rearLensMap.main
    },
    [isFrontActive, rearLensMap, activeCamera, hwRange, activeBaseZoom],
  )

  const clearLensSwitchTimer = useCallback(() => {
    if (lensSwitchTimerRef.current) {
      window.clearTimeout(lensSwitchTimerRef.current)
      lensSwitchTimerRef.current = null
    }
  }, [])

  const scheduleAutoLensSwitch = useCallback(
    (targetZoom, { immediate = false } = {}) => {
      clearLensSwitchTimer()
      if (isFrontActive || isSwitchingCamera || !onRequestLensSwitchRef.current) {
        return
      }

      const targetLens = resolveTargetLens(targetZoom)
      if (!targetLens || targetLens.deviceId === activeDeviceId) {
        return
      }

      if (immediate) {
        onRequestLensSwitchRef.current(targetLens.deviceId, targetLens)
        return
      }

      lensSwitchTimerRef.current = window.setTimeout(() => {
        lensSwitchTimerRef.current = null
        const latestTarget = resolveTargetLens(zoomRef.current)
        if (latestTarget && latestTarget.deviceId !== activeDeviceId) {
          onRequestLensSwitchRef.current?.(latestTarget.deviceId, latestTarget)
        }
      }, AUTO_LENS_SWITCH_DEBOUNCE_MS)
    },
    [
      clearLensSwitchTimer,
      isFrontActive,
      isSwitchingCamera,
      resolveTargetLens,
      activeDeviceId,
    ],
  )

  // 仅当用户真正结束刻度盘拖动或结束双指捏合时，若跨焦段则防抖切换到目标物理镜头（进页时不自动触发）
  useEffect(() => {
    const isInteracting = isDialDragging || isPinching
    if (isInteracting) {
      wasInteractingRef.current = true
      clearLensSwitchTimer()
      return
    }
    if (wasInteractingRef.current) {
      wasInteractingRef.current = false
      scheduleAutoLensSwitch(zoomRef.current, { immediate: false })
    }
  }, [isDialDragging, isPinching, scheduleAutoLensSwitch, clearLensSwitchTimer])

  useEffect(() => {
    return () => {
      clearLensSwitchTimer()
    }
  }, [clearLensSwitchTimer])

  // 计算当前物理镜头下的硬件倍率与数字裁剪倍率，避免双重缩放或缩小黑边
  const { hardwareZoom, digitalZoom } = useMemo(() => {
    // 情况 1：单虚拟融合镜头且硬件本身支持广角（如 hwRange.min <= 0.6），直接将 zoom 交给硬件
    if (hwRange && activeBaseZoom === 1 && hwRange.min < 1) {
      const clampedHw = clamp(zoom, hwRange.min, hwRange.max)
      const remainingDigital = zoom > hwRange.max ? zoom / hwRange.max : 1
      return {
        hardwareZoom: clampedHw,
        digitalZoom: Math.max(1, remainingDigital),
      }
    }

    // 情况 2：独立物理镜头（超广角 0.5x / 主摄 1x / 长焦 3x），按相对基准倍率折算
    const relativeZoom = Math.max(1, zoom / activeBaseZoom)
    if (!hwRange) {
      return {
        hardwareZoom: null,
        digitalZoom: relativeZoom,
      }
    }

    const clampedHw = clamp(relativeZoom, hwRange.min, hwRange.max)
    const remainingDigital = relativeZoom > hwRange.max ? relativeZoom / hwRange.max : 1
    return {
      hardwareZoom: clampedHw,
      digitalZoom: Math.max(1, remainingDigital),
    }
  }, [hwRange, zoom, activeBaseZoom])

  // 串行节流下发硬件 zoom 约束，防止快速滑动时队列堆积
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
        lastAppliedHwZoomRef.current = targetHwZoom
      } catch {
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

  // 仅当目标硬件倍率与当前镜头实际倍率有变化时才下发约束，杜绝开机瞬间无意义的 zoom=1 下发导致 vivo/安卓黑屏
  useEffect(() => {
    if (
      hardwareZoom != null &&
      Math.abs(hardwareZoom - lastAppliedHwZoomRef.current) >= 0.05
    ) {
      applyHardwareZoom(hardwareZoom)
    }
  }, [hardwareZoom, applyHardwareZoom])

  // 滑动/捏合连续更新倍率（过程中不打断预览，松手后自动切换镜头）
  const setZoomSmooth = useCallback(
    (nextZoom) => {
      const clamped = roundZoom(clamp(nextZoom, minZoom, maxZoom))
      setZoomState(clamped)
    },
    [minZoom, maxZoom],
  )

  // 单击快捷倍率圆钮：立刻更新倍率并立即触发对应物理镜头切换
  const selectPresetZoom = useCallback(
    (presetZoom) => {
      const clamped = roundZoom(clamp(presetZoom, minZoom, maxZoom))
      setZoomState(clamped)
      scheduleAutoLensSwitch(clamped, { immediate: true })
    },
    [minZoom, maxZoom, scheduleAutoLensSwitch],
  )

  // 手动点击顶部“切换镜头”按钮时调用，将倍率对齐到新镜头的自然起点
  const syncZoomToLens = useCallback(
    (nextCamera) => {
      clearLensSwitchTimer()
      if (!nextCamera || nextCamera.isFront) {
        setZoomState(1)
        return
      }
      if (nextCamera.lensRole === 'ultraWide') {
        setZoomState(0.5)
      } else if (nextCamera.lensRole === 'telephoto') {
        setZoomState(3)
      } else {
        setZoomState(1)
      }
    },
    [clearLensSwitchTimer],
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

  // 常用人像焦段预设（检测到超广角时自动加入 0.5×）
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
    isDialDragging,
    activeLensLabel,
    hasAutoMultiLens: Boolean(
      !isFrontActive && (rearLensMap.ultraWide || rearLensMap.telephoto),
    ),
    setIsDialDragging,
    setZoomSmooth,
    selectPresetZoom,
    syncZoomToLens,
  }
}
