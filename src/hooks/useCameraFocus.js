import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 相机自动对焦（AF-C）与点击区域对焦（Tap-to-Focus）Hook
 * - 镜头开启或切换时，自动启用硬件连续自动对焦（focusMode: 'continuous'）与连续测光
 * - 点击取景画面时，精确换算点击坐标（同步扣减 object-cover 裁剪与 digitalZoom 缩放），
 *   下发 pointsOfInterest + single-shot 触发硬件定点对焦，2.5 秒后平滑恢复持续自动对焦
 * - 对 iOS Safari 等暂未向网页开放 focusMode / pointsOfInterest 的浏览器优雅降级，不报错不黑屏
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val))
}

/**
 * 将屏幕点击坐标 (clientX, clientY) 精确映射为视频传感器的归一化坐标 [0, 1]
 */
function mapClientPointToVideoNormalized(
  clientX,
  clientY,
  containerEl,
  videoEl,
  digitalZoom = 1,
) {
  if (!containerEl) return { x: 0.5, y: 0.5 }
  const rect = containerEl.getBoundingClientRect()
  if (!rect.width || !rect.height) return { x: 0.5, y: 0.5 }

  // 1. 视口内归一化坐标
  const vx = (clientX - rect.left) / rect.width
  const vy = (clientY - rect.top) / rect.height

  // 2. 反向抵消中心数字缩放（digitalZoom）
  const safeZoom = Math.max(1, Number(digitalZoom) || 1)
  const ux = 0.5 + (vx - 0.5) / safeZoom
  const uy = 0.5 + (vy - 0.5) / safeZoom

  // 3. 反向抵消 object-cover 裁切偏移
  const videoW = videoEl?.videoWidth || 0
  const videoH = videoEl?.videoHeight || 0

  let normX = ux
  let normY = uy

  if (videoW > 0 && videoH > 0) {
    const videoAspect = videoW / videoH
    const boxAspect = rect.width / rect.height

    if (videoAspect > boxAspect) {
      const visibleFracX = boxAspect / videoAspect
      normX = (1 - visibleFracX) / 2 + ux * visibleFracX
    } else if (boxAspect > videoAspect) {
      const visibleFracY = videoAspect / boxAspect
      normY = (1 - visibleFracY) / 2 + uy * visibleFracY
    }
  }

  return {
    x: Number(clamp(normX, 0.02, 0.98).toFixed(4)),
    y: Number(clamp(normY, 0.02, 0.98).toFixed(4)),
  }
}

export function useCameraFocus({
  stream,
  containerRef,
  videoRef,
  digitalZoom = 1,
  onUnsupportedTapFocus,
}) {
  const [focusCapabilities, setFocusCapabilities] = useState({
    supportsContinuous: false,
    supportsSingleShot: false,
    supportsManualFocus: false,
    supportsPointsOfInterest: false,
    supportsContinuousExposure: false,
    supportsManualExposure: false,
  })
  const [focusIndicator, setFocusIndicator] = useState(null)
  const [aeAfLocked, setAeAfLocked] = useState(false)

  const capsRef = useRef(focusCapabilities)
  const digitalZoomRef = useRef(digitalZoom)
  const aeAfLockedRef = useRef(false)
  const hideTimerRef = useRef(null)
  const resumeContinuousTimerRef = useRef(null)
  const initFocusTimerRef = useRef(null)
  const unsupportedNotifiedRef = useRef(false)

  capsRef.current = focusCapabilities
  digitalZoomRef.current = digitalZoom
  aeAfLockedRef.current = aeAfLocked

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    if (resumeContinuousTimerRef.current) {
      window.clearTimeout(resumeContinuousTimerRef.current)
      resumeContinuousTimerRef.current = null
    }
    if (initFocusTimerRef.current) {
      window.clearTimeout(initFocusTimerRef.current)
      initFocusTimerRef.current = null
    }
  }, [])

  // 镜头打开或切换时：探测对焦能力；仅当底层未默认开启连续对焦时，待首帧稳定 500ms 后再安全下发（防止 vivo 等安卓开流并发改约束导致黑屏）
  useEffect(() => {
    clearTimers()
    setFocusIndicator(null)
    setAeAfLocked(false)

    const track = stream?.getVideoTracks?.()?.[0]
    if (!track || typeof track.getCapabilities !== 'function') {
      setFocusCapabilities({
        supportsContinuous: false,
        supportsSingleShot: false,
        supportsManualFocus: false,
        supportsPointsOfInterest: false,
        supportsContinuousExposure: false,
        supportsManualExposure: false,
      })
      return
    }

    let nextCaps = {
      supportsContinuous: false,
      supportsSingleShot: false,
      supportsManualFocus: false,
      supportsPointsOfInterest: false,
      supportsContinuousExposure: false,
      supportsManualExposure: false,
    }

    try {
      const caps = track.getCapabilities() || {}
      const settings =
        typeof track.getSettings === 'function' ? track.getSettings() || {} : {}
      const focusModes = Array.isArray(caps.focusMode) ? caps.focusMode : []
      const exposureModes = Array.isArray(caps.exposureMode) ? caps.exposureMode : []

      nextCaps = {
        supportsContinuous: focusModes.includes('continuous'),
        supportsSingleShot: focusModes.includes('single-shot'),
        supportsManualFocus: focusModes.includes('manual'),
        supportsPointsOfInterest: 'pointsOfInterest' in caps,
        supportsContinuousExposure: exposureModes.includes('continuous'),
        supportsManualExposure: exposureModes.includes('manual'),
      }
      setFocusCapabilities(nextCaps)

      // 绝大多数安卓机型默认已是 continuous；仅当明确不是 continuous 时再延后下发，避免开流瞬间重置相机 HAL 导致黑屏
      const initAdvanced = {}
      if (
        nextCaps.supportsContinuous &&
        settings.focusMode &&
        settings.focusMode !== 'continuous'
      ) {
        initAdvanced.focusMode = 'continuous'
      }
      if (
        nextCaps.supportsContinuousExposure &&
        settings.exposureMode &&
        settings.exposureMode !== 'continuous'
      ) {
        initAdvanced.exposureMode = 'continuous'
      }
      if (
        Object.keys(initAdvanced).length > 0 &&
        typeof track.applyConstraints === 'function'
      ) {
        initFocusTimerRef.current = window.setTimeout(() => {
          initFocusTimerRef.current = null
          if (track.readyState === 'live') {
            track.applyConstraints({ advanced: [initAdvanced] }).catch(() => {})
          }
        }, 500)
      }
    } catch {
      setFocusCapabilities(nextCaps)
    }

    return () => {
      clearTimers()
    }
  }, [stream, clearTimers])

  // 点击取景器区域触发定点对焦
  const triggerTapFocus = useCallback(
    async (clientX, clientY) => {
      const containerEl = containerRef?.current
      const videoEl = videoRef?.current
      const track = stream?.getVideoTracks?.()?.[0]

      const point = mapClientPointToVideoNormalized(
        clientX,
        clientY,
        containerEl,
        videoEl,
        digitalZoomRef.current,
      )

      const indicatorId = Date.now()
      setAeAfLocked(false)
      setFocusIndicator({
        id: indicatorId,
        x: clientX,
        y: clientY,
        locked: false,
        isAeAfLock: false,
      })

      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
      if (resumeContinuousTimerRef.current) {
        window.clearTimeout(resumeContinuousTimerRef.current)
      }

      const caps = capsRef.current
      let hardwareFocused = false

      if (track && typeof track.applyConstraints === 'function') {
        // 1. 优先尝试带坐标 pointsOfInterest 的硬件定点对焦
        if (caps.supportsPointsOfInterest || caps.supportsSingleShot || caps.supportsContinuous) {
          try {
            const targetConstraint = {
              pointsOfInterest: [{ x: point.x, y: point.y }],
            }
            if (caps.supportsSingleShot) {
              targetConstraint.focusMode = 'single-shot'
            } else if (caps.supportsContinuous) {
              targetConstraint.focusMode = 'continuous'
            }
            await track.applyConstraints({ advanced: [targetConstraint] })
            hardwareFocused = true
          } catch {
            // 2. 部分机型拒绝 pointsOfInterest，降级为触发一次 single-shot 重新对焦
            if (caps.supportsSingleShot || caps.supportsContinuous) {
              try {
                await track.applyConstraints({
                  advanced: [
                    { focusMode: caps.supportsSingleShot ? 'single-shot' : 'continuous' },
                  ],
                })
                hardwareFocused = true
              } catch {
                hardwareFocused = false
              }
            }
          }
        }
      }

      if (!hardwareFocused && !unsupportedNotifiedRef.current) {
        unsupportedNotifiedRef.current = true
        onUnsupportedTapFocus?.()
      }

      // 标记对焦锁定视觉反馈
      window.setTimeout(() => {
        setFocusIndicator((prev) =>
          prev && prev.id === indicatorId ? { ...prev, locked: true } : prev,
        )
      }, 220)

      // 2.0 秒后柔和隐藏黄色对焦框（留出足够时间上下滑动右侧小太阳调曝光）
      hideTimerRef.current = window.setTimeout(() => {
        setFocusIndicator((prev) => (prev && prev.id === indicatorId ? null : prev))
      }, 2000)

      // 若刚切成了 single-shot 定点对焦，2.5 秒后平滑恢复持续自动对焦（AF-C）
      if (hardwareFocused && caps.supportsContinuous && caps.supportsSingleShot && track) {
        resumeContinuousTimerRef.current = window.setTimeout(() => {
          if (aeAfLockedRef.current) return
          const restoreConstraint = { focusMode: 'continuous' }
          if (caps.supportsContinuousExposure) {
            restoreConstraint.exposureMode = 'continuous'
          }
          track.applyConstraints({ advanced: [restoreConstraint] }).catch(() => {})
        }, 2500)
      }
    },
    [stream, containerRef, videoRef, onUnsupportedTapFocus],
  )

  // 长按 0.6s 触发 AE/AF 锁定（锁定当前焦点与曝光，防止逆光或构图微调时亮度与对焦乱跳）
  const triggerLongPressLock = useCallback(
    async (clientX, clientY) => {
      const containerEl = containerRef?.current
      const videoEl = videoRef?.current
      const track = stream?.getVideoTracks?.()?.[0]

      const point = mapClientPointToVideoNormalized(
        clientX,
        clientY,
        containerEl,
        videoEl,
        digitalZoomRef.current,
      )

      clearTimers()
      const indicatorId = Date.now()
      setAeAfLocked(true)
      setFocusIndicator({
        id: indicatorId,
        x: clientX,
        y: clientY,
        locked: true,
        isAeAfLock: true,
      })

      try {
        navigator.vibrate?.(25)
      } catch {
        // ignore
      }

      const caps = capsRef.current
      if (track && typeof track.applyConstraints === 'function') {
        const lockAdvanced = {}
        if (caps.supportsPointsOfInterest) {
          lockAdvanced.pointsOfInterest = [{ x: point.x, y: point.y }]
        }
        if (caps.supportsSingleShot) {
          lockAdvanced.focusMode = 'single-shot'
        } else if (caps.supportsManualFocus) {
          lockAdvanced.focusMode = 'manual'
        }
        if (caps.supportsManualExposure) {
          lockAdvanced.exposureMode = 'manual'
        }
        if (Object.keys(lockAdvanced).length > 0) {
          track.applyConstraints({ advanced: [lockAdvanced] }).catch(() => {
            if (caps.supportsSingleShot) {
              track
                .applyConstraints({ advanced: [{ focusMode: 'single-shot' }] })
                .catch(() => {})
            }
          })
        }
      }

      // 锁定后 2.6 秒隐藏主框，顶部黄色「AE/AF 锁定」徽章保持显示
      hideTimerRef.current = window.setTimeout(() => {
        setFocusIndicator((prev) => (prev && prev.id === indicatorId ? null : prev))
      }, 2600)
    },
    [stream, containerRef, videoRef, clearTimers],
  )

  // 解除 AE/AF 锁定，恢复硬件持续自动对焦（AF-C）与连续测光
  const unlockAeAf = useCallback(() => {
    clearTimers()
    setAeAfLocked(false)
    setFocusIndicator(null)
    const track = stream?.getVideoTracks?.()?.[0]
    const caps = capsRef.current
    if (track && track.readyState === 'live' && typeof track.applyConstraints === 'function') {
      const restore = {}
      if (caps.supportsContinuous) restore.focusMode = 'continuous'
      if (caps.supportsContinuousExposure) restore.exposureMode = 'continuous'
      if (Object.keys(restore).length > 0) {
        track.applyConstraints({ advanced: [restore] }).catch(() => {})
      }
    }
  }, [stream, clearTimers])

  // 拖动小太阳调曝光时暂停隐藏对焦框
  const keepFocusIndicatorAlive = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  // 结束小太阳拖动后重新计时柔和淡出
  const scheduleFocusIndicatorHide = useCallback((delayMs = 1500) => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current)
    }
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null
      setFocusIndicator(null)
    }, delayMs)
  }, [])

  return {
    focusIndicator,
    focusCapabilities,
    aeAfLocked,
    triggerTapFocus,
    triggerLongPressLock,
    unlockAeAf,
    keepFocusIndicatorAlive,
    scheduleFocusIndicatorHide,
  }
}
