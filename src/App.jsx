import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import LaunchScreen from './components/LaunchScreen.jsx'
import PortraitLockOverlay from './components/PortraitLockOverlay.jsx'
import InAppBrowserGuard from './components/InAppBrowserGuard.jsx'

const loadCameraViewfinder = () => import('./components/CameraViewfinder.jsx')
const CameraViewfinder = lazy(loadCameraViewfinder)
import {
  listAvailableCameras,
  reacquireCameraStream,
  requestCameraByFacing,
  requestCompatibleCamera,
  requestStage1Permissions,
  switchCameraByDeviceId,
} from './utils/permissions.js'
import {
  loadCameraQuality,
  saveCameraQuality,
} from './constants/cameraPreferences.js'

export default function App() {
  const [stream, setStream] = useState(null)
  const [gyroPermission, setGyroPermission] = useState('unknown')
  const [facingMode, setFacingMode] = useState('environment')
  const [qualityMode, setQualityMode] = useState(() => loadCameraQuality())
  const [cameras, setCameras] = useState([])
  const [activeDeviceId, setActiveDeviceId] = useState('')
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const streamRef = useRef(null)
  const activeDeviceIdRef = useRef('')
  const facingModeRef = useRef('environment')
  const qualityModeRef = useRef(qualityMode)
  const switchingRef = useRef(false)

  streamRef.current = stream
  activeDeviceIdRef.current = activeDeviceId
  facingModeRef.current = facingMode
  qualityModeRef.current = qualityMode

  // 首屏启动页渲染完成后，利用空闲时间静默预加载取景器代码块，兼顾秒开启动页与零等待进入拍摄
  useEffect(() => {
    let idleId = null
    let timerId = null
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(() => {
        loadCameraViewfinder().catch(() => {})
      }, { timeout: 1500 })
    } else {
      timerId = setTimeout(() => {
        loadCameraViewfinder().catch(() => {})
      }, 500)
    }
    return () => {
      if (idleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId)
      }
      if (timerId !== null) clearTimeout(timerId)
    }
  }, [])

  useEffect(() => {
    if (!stream) return

    return () => {
      stream.getTracks().forEach((track) => track.stop())
    }
  }, [stream])

  const handleStart = async () => {
    if (isStarting) return
    setIsStarting(true)
    setErrorMessage('')

    try {
      const result = await requestStage1Permissions(qualityModeRef.current)
      setGyroPermission(result.gyroPermission)
      setFacingMode('environment')
      setCameras(result.cameras || [])
      setActiveDeviceId(result.activeDeviceId || '')
      setStream(result.stream)
    } catch (err) {
      setErrorMessage(err?.message || '启动失败，请重试。')
    } finally {
      setIsStarting(false)
    }
  }

  const handleSwitchToDeviceId = useCallback(
    async (targetDeviceId) => {
      if (!targetDeviceId || switchingRef.current || targetDeviceId === activeDeviceId) {
        return null
      }

      switchingRef.current = true
      setIsSwitchingCamera(true)

      try {
        const nextStream = await switchCameraByDeviceId(
          streamRef.current,
          targetDeviceId,
          qualityModeRef.current,
        )
        const matched = cameras.find((c) => c.deviceId === targetDeviceId) || null
        // 拿到新流后立刻挂载给 <video> 开始首帧解码，不再因等待 enumerateDevices 拉长切换耗时
        setFacingMode(matched?.isFront ? 'user' : 'environment')
        setActiveDeviceId(targetDeviceId)
        setStream(nextStream)

        listAvailableCameras()
          .then((latestCameras) => {
            if (latestCameras.length > 0) {
              setCameras(latestCameras)
            }
          })
          .catch(() => {})

        return matched
      } finally {
        switchingRef.current = false
        setIsSwitchingCamera(false)
      }
    },
    [activeDeviceId, cameras],
  )

  const handleSwitchCamera = useCallback(async () => {
    if (switchingRef.current || cameras.length < 2) return null

    const currentIdx = cameras.findIndex((c) => c.deviceId === activeDeviceId)
    const nextCamera = cameras[(currentIdx + 1) % cameras.length]
    if (!nextCamera) return null

    return handleSwitchToDeviceId(nextCamera.deviceId)
  }, [cameras, activeDeviceId, handleSwitchToDeviceId])

  const handleToggleFrontBackCamera = useCallback(async () => {
    if (switchingRef.current) return null
    const nextFacing = facingModeRef.current === 'user' ? 'environment' : 'user'

    switchingRef.current = true
    setIsSwitchingCamera(true)
    try {
      const result = await requestCameraByFacing(
        streamRef.current,
        nextFacing,
        qualityModeRef.current,
      )
      if (result.cameras.length > 0) {
        setCameras(result.cameras)
      }
      setFacingMode(result.facingMode)
      setActiveDeviceId(result.activeDeviceId)
      setStream(result.stream)
      return result.facingMode
    } finally {
      switchingRef.current = false
      setIsSwitchingCamera(false)
    }
  }, [])

  const handleResumeCamera = useCallback(async () => {
    if (switchingRef.current) return false
    switchingRef.current = true
    setIsSwitchingCamera(true)

    try {
      const result = await reacquireCameraStream(
        streamRef.current,
        activeDeviceIdRef.current,
        facingModeRef.current,
        qualityModeRef.current,
      )
      if (result.cameras.length > 0) {
        setCameras(result.cameras)
      }
      setFacingMode(result.facingMode || facingModeRef.current)
      setActiveDeviceId(result.activeDeviceId)
      setStream(result.stream)
      return true
    } finally {
      switchingRef.current = false
      setIsSwitchingCamera(false)
    }
  }, [])

  const handleFallbackCompatibleCamera = useCallback(async () => {
    if (switchingRef.current) return false
    switchingRef.current = true
    setIsSwitchingCamera(true)

    try {
      const result = await requestCompatibleCamera(
        streamRef.current,
        facingModeRef.current,
      )
      if (result.cameras.length > 0) {
        setCameras(result.cameras)
      }
      setFacingMode(result.facingMode || facingModeRef.current)
      setActiveDeviceId(result.activeDeviceId)
      setStream(result.stream)
      return true
    } finally {
      switchingRef.current = false
      setIsSwitchingCamera(false)
    }
  }, [])

  const handleChangeQualityMode = useCallback(async (nextQuality) => {
    const saved = saveCameraQuality(nextQuality)
    const changed = saved !== qualityModeRef.current
    qualityModeRef.current = saved
    setQualityMode(saved)

    if (!changed || !streamRef.current || switchingRef.current) {
      return saved
    }

    switchingRef.current = true
    setIsSwitchingCamera(true)
    try {
      const result = await reacquireCameraStream(
        streamRef.current,
        activeDeviceIdRef.current,
        facingModeRef.current,
        saved,
      )
      if (result.cameras.length > 0) {
        setCameras(result.cameras)
      }
      setFacingMode(result.facingMode || facingModeRef.current)
      setActiveDeviceId(result.activeDeviceId)
      setStream(result.stream)
      return saved
    } catch {
      return saved
    } finally {
      switchingRef.current = false
      setIsSwitchingCamera(false)
    }
  }, [])

  return (
    <>
      {!stream ? (
        <LaunchScreen
          isStarting={isStarting}
          errorMessage={errorMessage}
          onStart={handleStart}
        />
      ) : (
        <Suspense fallback={<div className="fixed inset-0 bg-[#050507]" />}>
          <CameraViewfinder
            stream={stream}
            gyroPermission={gyroPermission}
            facingMode={facingMode}
            qualityMode={qualityMode}
            cameras={cameras}
            activeDeviceId={activeDeviceId}
            isSwitchingCamera={isSwitchingCamera}
            onSwitchCamera={handleSwitchCamera}
            onSwitchToDeviceId={handleSwitchToDeviceId}
            onToggleFrontBackCamera={handleToggleFrontBackCamera}
            onResumeCamera={handleResumeCamera}
            onFallbackCamera={handleFallbackCompatibleCamera}
            onChangeQualityMode={handleChangeQualityMode}
          />
        </Suspense>
      )}
      <PortraitLockOverlay />
      <InAppBrowserGuard />
    </>
  )
}
