import { useEffect, useState } from 'react'
import LaunchScreen from './components/LaunchScreen.jsx'
import CameraViewfinder from './components/CameraViewfinder.jsx'
import PortraitLockOverlay from './components/PortraitLockOverlay.jsx'
import InAppBrowserGuard from './components/InAppBrowserGuard.jsx'
import {
  listAvailableCameras,
  requestStage1Permissions,
  switchCameraByDeviceId,
} from './utils/permissions.js'

export default function App() {
  const [stream, setStream] = useState(null)
  const [gyroPermission, setGyroPermission] = useState('unknown')
  const [cameras, setCameras] = useState([])
  const [activeDeviceId, setActiveDeviceId] = useState('')
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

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
      setCameras(result.cameras || [])
      setActiveDeviceId(result.activeDeviceId || '')
      setStream(result.stream)
    } catch (err) {
      setErrorMessage(err?.message || '启动失败，请重试。')
    } finally {
      setIsStarting(false)
    }
  }

  const handleSwitchCamera = async () => {
    if (isSwitchingCamera || cameras.length < 2) return null

    const currentIdx = cameras.findIndex((c) => c.deviceId === activeDeviceId)
    const nextCamera = cameras[(currentIdx + 1) % cameras.length]
    if (!nextCamera) return null

    setIsSwitchingCamera(true)
    try {
      const nextStream = await switchCameraByDeviceId(stream, nextCamera.deviceId)
      const latestCameras = await listAvailableCameras()
      if (latestCameras.length > 0) {
        setCameras(latestCameras)
      }
      setActiveDeviceId(nextCamera.deviceId)
      setStream(nextStream)
      return nextCamera
    } finally {
      setIsSwitchingCamera(false)
    }
  }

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
          cameras={cameras}
          activeDeviceId={activeDeviceId}
          isSwitchingCamera={isSwitchingCamera}
          onSwitchCamera={handleSwitchCamera}
        />
      )}
      <PortraitLockOverlay />
      <InAppBrowserGuard />
    </>
  )
}
