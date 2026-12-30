import { useCallback, useEffect, useState } from 'react'

/**
 * 后置摄像头硬件 LED 补光灯（Torch）控制 Hook（v2.0.0）
 * - 安卓 / 鸿蒙支持 `capabilities.torch` 时，支持一键开关背面 LED 常亮补光
 * - iOS Safari 等暂未向网页开放背面闪光灯的浏览器自动隐藏按钮，绝不报错
 * - 切换摄像头、切至前置或切出浏览器时自动安全关闭补光灯
 */

export function useCameraTorch({ stream, isFrontCamera = false, isPageHidden = false }) {
  const [supportsTorch, setSupportsTorch] = useState(false)
  const [torchOn, setTorchOn] = useState(false)

  useEffect(() => {
    setTorchOn(false)
    if (isFrontCamera) {
      setSupportsTorch(false)
      return
    }

    const track = stream?.getVideoTracks?.()?.[0]
    if (!track || typeof track.getCapabilities !== 'function') {
      setSupportsTorch(false)
      return
    }

    try {
      const caps = track.getCapabilities() || {}
      setSupportsTorch(Boolean(caps.torch))
    } catch {
      setSupportsTorch(false)
    }

    return () => {
      if (track && track.readyState === 'live' && typeof track.applyConstraints === 'function') {
        track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {})
      }
    }
  }, [stream, isFrontCamera])

  // 切后台时自动熄灭补光灯省电
  useEffect(() => {
    if (!isPageHidden || !torchOn) return
    const track = stream?.getVideoTracks?.()?.[0]
    setTorchOn(false)
    if (track && track.readyState === 'live' && typeof track.applyConstraints === 'function') {
      track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {})
    }
  }, [isPageHidden, torchOn, stream])

  const toggleTorch = useCallback(async () => {
    if (!supportsTorch || isFrontCamera) return false
    const track = stream?.getVideoTracks?.()?.[0]
    if (!track || track.readyState !== 'live' || typeof track.applyConstraints !== 'function') {
      return false
    }

    const next = !torchOn
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] })
      setTorchOn(next)
      return next
    } catch {
      setSupportsTorch(false)
      setTorchOn(false)
      return false
    }
  }, [supportsTorch, isFrontCamera, stream, torchOn])

  return {
    supportsTorch,
    torchOn,
    toggleTorch,
  }
}
