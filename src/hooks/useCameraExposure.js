import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * 相机混合曝光补偿 Hook（硬件 exposureCompensation 优先 + 软件亮度无缝兜底）
 * - 支持硬件曝光补偿的安卓/鸿蒙设备：实时下发 exposureCompensation 约束
 * - 不支持硬件接口的设备（如 iPhone Safari）：无缝切换为软件预览 + 拍照/对比图/抽帧同步亮度补偿
 * - 切换镜头时自动归零
 */

const MIN_BIAS = -2.0
const MAX_BIAS = 2.0

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val))
}

function roundBias(val) {
  return Math.round(val * 10) / 10
}

export function useCameraExposure({ stream }) {
  const [hwRange, setHwRange] = useState(null)
  const [exposureBias, setExposureBiasState] = useState(0)

  const applyingRef = useRef(false)
  const pendingHwValRef = useRef(null)
  const hasUserAdjustedRef = useRef(false)

  // 镜头打开或切换时探测硬件 exposureCompensation 能力并归零曝光（不主动向新流下发 0 EV 约束，避免 vivo 等安卓底层卡死黑屏）
  useEffect(() => {
    hasUserAdjustedRef.current = false
    setExposureBiasState(0)

    const track = stream?.getVideoTracks?.()?.[0]
    if (!track || typeof track.getCapabilities !== 'function') {
      setHwRange(null)
      return
    }

    try {
      const caps = track.getCapabilities()
      const exp = caps?.exposureCompensation
      if (
        exp &&
        typeof exp.min === 'number' &&
        typeof exp.max === 'number' &&
        exp.max > exp.min
      ) {
        setHwRange({
          min: exp.min,
          max: exp.max,
          step: typeof exp.step === 'number' && exp.step > 0 ? exp.step : 0.1,
        })
      } else {
        setHwRange(null)
      }
    } catch {
      setHwRange(null)
    }
  }, [stream])

  // 将统一 [-2.0, +2.0] EV 映射为硬件值或软件亮度倍数
  const { hardwareValue, softwareBrightness } = useMemo(() => {
    if (!hwRange) {
      const brightness =
        exposureBias === 0 ? 1 : Number(Math.pow(1.22, exposureBias).toFixed(3))
      return { hardwareValue: null, softwareBrightness: brightness }
    }

    const ratio = (exposureBias - MIN_BIAS) / (MAX_BIAS - MIN_BIAS)
    const rawHw = hwRange.min + ratio * (hwRange.max - hwRange.min)
    const stepped =
      Math.round((rawHw - hwRange.min) / hwRange.step) * hwRange.step + hwRange.min
    const clampedHw = clamp(Number(stepped.toFixed(3)), hwRange.min, hwRange.max)

    return { hardwareValue: clampedHw, softwareBrightness: 1 }
  }, [hwRange, exposureBias])

  const applyHardwareExposure = useCallback(
    async (targetVal) => {
      const track = stream?.getVideoTracks?.()?.[0]
      if (!track || targetVal == null) return

      if (applyingRef.current) {
        pendingHwValRef.current = targetVal
        return
      }

      applyingRef.current = true
      try {
        await track.applyConstraints({
          advanced: [{ exposureCompensation: targetVal }],
        })
      } catch {
        // 部分设备拒绝动态修改 exposureCompensation，自动降级为软件亮度补偿
        setHwRange(null)
      } finally {
        applyingRef.current = false
        if (pendingHwValRef.current != null) {
          const next = pendingHwValRef.current
          pendingHwValRef.current = null
          if (Math.abs(next - targetVal) >= 0.02) {
            applyHardwareExposure(next)
          }
        }
      }
    },
    [stream],
  )

  useEffect(() => {
    if (hasUserAdjustedRef.current && hardwareValue != null) {
      applyHardwareExposure(hardwareValue)
    }
  }, [hardwareValue, applyHardwareExposure])

  const setExposureBias = useCallback((nextBias) => {
    hasUserAdjustedRef.current = true
    setExposureBiasState(roundBias(clamp(nextBias, MIN_BIAS, MAX_BIAS)))
  }, [])

  const resetExposure = useCallback(() => {
    setExposureBiasState(0)
  }, [])

  return {
    exposureBias,
    minBias: MIN_BIAS,
    maxBias: MAX_BIAS,
    softwareBrightness,
    isHardwareExposure: Boolean(hwRange),
    setExposureBias,
    resetExposure,
  }
}
