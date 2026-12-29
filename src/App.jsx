import { useCallback, useEffect, useRef, useState } from 'react'
import LaunchScreen from './components/LaunchScreen.jsx'
import CameraViewfinder from './components/CameraViewfinder.jsx'
import PortraitLockOverlay from './components/PortraitLockOverlay.jsx'
import InAppBrowserGuard from './components/InAppBrowserGuard.jsx'
import {
  listAvailableCameras,
  reacquireCameraStream,
  requestCameraByFacing,
  requestStage1Permissions,
  switchCameraByDeviceId,
} from './utils/permissions.js'

export default function App() {
  const [stream, setStream] = useState(null)
  const [gyroPermission, setGyroPermission] = useState('unknown')
  const [facingMode, setFacingMode] = useState('environment')
  const [cameras, setCameras] = useState([])
  const [activeDeviceId, setActiveDeviceId] = useState('')
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const streamRef = useRef(null)
  const activeDeviceIdRef = useRef('')
  const facingModeRef = useRef('environment')
  const switchingRef = useRef(false)

  streamRef.current = stream
  activeDeviceIdRef.current = activeDeviceId
  facingModeRef.current = facingMode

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
      const result = await requestStage1Permissions()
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
        const nextStream = await switchCameraByDeviceId(streamRef.current, targetDeviceId)
        const latestCameras = await listAvailableCameras()
        const finalCameras = latestCameras.length > 0 ? latestCameras : cameras
        if (latestCameras.length > 0) {
          setCameras(latestCameras)
        }
        const matched = finalCameras.find((c) => c.deviceId === targetDeviceId) || null
        setFacingMode(matched?.isFront ? 'user' : 'environment')
        setActiveDeviceId(targetDeviceId)
        setStream(nextStream)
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
      const result = await requestCameraByFacing(streamRef.current, nextFacing)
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

  return (
    <>
      {!stream ? (
        <LaunchScreen
          isStarting={isStarting}
          errorMessage={errorMessage}
          onStart={handleStart}
        />
      ) : (
        <CameraViewfinder
          stream={stream}
          gyroPermission={gyroPermission}
          facingMode={facingMode}
          cameras={cameras}
          activeDeviceId={activeDeviceId}
          isSwitchingCamera={isSwitchingCamera}
          onSwitchCamera={handleSwitchCamera}
          onSwitchToDeviceId={handleSwitchToDeviceId}
          onToggleFrontBackCamera={handleToggleFrontBackCamera}
          onResumeCamera={handleResumeCamera}
        />
      )}
      <PortraitLockOverlay />
      <InAppBrowserGuard />
    </>
  )
}
