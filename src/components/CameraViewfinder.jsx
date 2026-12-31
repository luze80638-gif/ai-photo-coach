import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DIRECTOR_STATES,
  useDirectorStateMachine,
} from '../hooks/useDirectorStateMachine.js'
import { useCameraZoom } from '../hooks/useCameraZoom.js'
import { useCameraFocus } from '../hooks/useCameraFocus.js'
import { useCameraExposure } from '../hooks/useCameraExposure.js'
import { useCameraTorch } from '../hooks/useCameraTorch.js'
import {
  CAMERA_QUALITY_MODES,
  FRONT_FLASH_MODES,
  loadFrontFlashMode,
  loadShutterSoundEnabled,
  loadWatermarkEnabled,
  saveFrontFlashMode,
  saveShutterSoundEnabled,
  saveWatermarkEnabled,
} from '../constants/cameraPreferences.js'
import {
  SCENE_MODES,
  getSceneModeById,
  loadSceneMode,
  saveSceneMode,
} from '../constants/sceneModes.js'
import {
  loadEdgeVisionEnabled,
  saveEdgeVisionEnabled,
  useEdgeVision,
} from '../hooks/useEdgeVision.js'
import { captureCompressedFrame } from '../utils/frameCapture.js'
import { captureHighResPhoto } from '../utils/photoCapture.js'
import {
  analyzePortraitFrame,
  hasUsableApiAuth,
  loadApiConfig,
  saveApiConfig,
} from '../utils/glmClient.js'
import {
  playCountdownBeep,
  playShutterSound,
  speakDirectorScript,
  stopDirectorSpeech,
} from '../utils/speech.js'
import {
  ASPECT_MODES,
  TIMER_MODES,
  loadAspectMode,
  loadTimerSeconds,
  saveAspectMode,
  saveTimerSeconds,
} from '../utils/aspectRatio.js'
import {
  captureSnapshotDataUrl,
  generateComparisonCollage,
} from '../utils/comparisonCollage.js'
import ArTargetBox from './ArTargetBox.jsx'
import ComparisonModal from './ComparisonModal.jsx'
import FilterPickerBar from './FilterPickerBar.jsx'
import FilterStudioSheet from './FilterStudioSheet.jsx'
import PoseTemplateOverlay from './PoseTemplateOverlay.jsx'
import PosePickerBar from './PosePickerBar.jsx'
import {
  BUILTIN_FILTERS,
  buildCssFilterString,
  isFilterActive,
  loadActiveFilterId,
  loadCustomFilters,
  loadFilterIntensity,
  saveActiveFilterId,
  saveCustomFilters,
  saveFilterIntensity,
} from '../constants/filters.js'
import {
  findPoseById,
  loadCustomPoses,
  loadPoseDisplayMode,
  loadPoseMirrored,
  loadPoseOpacity,
  loadPoseScale,
  loadPoseTemplateId,
  saveCustomPoses,
  savePoseDisplayMode,
  savePoseMirrored,
  savePoseOpacity,
  savePoseScale,
  savePoseTemplateId,
} from '../constants/poseTemplates.js'
import { extractPoseFromPhotoFile } from '../utils/poseExtractor.js'
import CompositionOverlay, {
  GRID_MODES,
  loadGridMode,
  loadLevelEnabled,
  saveGridMode,
  saveLevelEnabled,
} from './CompositionOverlay.jsx'
import ZoomControl from './ZoomControl.jsx'
import SettingsModal, {
  CAPTION_MODES,
  loadCaptionMode,
  saveCaptionMode,
} from './SettingsModal.jsx'

function formatTimestampPart() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${datePart}-${timePart}`
}

function triggerDownload(url, filename, shouldRevoke = false) {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  if (shouldRevoke) {
    // 延后释放 Object URL，确保 iOS Safari 有足够时间完成下载接管
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 15000)
  }
}

const MAX_CAPTURED_PHOTOS = 8

export default function CameraViewfinder({
  stream,
  gyroPermission,
  facingMode = 'environment',
  qualityMode = 'hd',
  cameras = [],
  activeDeviceId = '',
  isSwitchingCamera = false,
  onSwitchCamera,
  onSwitchToDeviceId,
  onToggleFrontBackCamera,
  onResumeCamera,
  onFallbackCamera,
  onChangeQualityMode,
}) {
  const viewfinderRef = useRef(null)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const flashTimerRef = useRef(null)
  const toastTimerRef = useRef(null)
  const freezeTimerRef = useRef(null)
  const freezeFadeTimerRef = useRef(null)
  const blackScreenTimerRef = useRef(null)
  const longPressTimerRef = useRef(null)
  const longPressOriginRef = useRef({ x: 0, y: 0 })
  const longPressTriggeredRef = useRef(false)
  const autoFallbackTriedRef = useRef(false)
  const onFallbackCameraRef = useRef(onFallbackCamera)
  const countdownIntervalRef = useRef(null)
  const analyzingLockRef = useRef(false)
  const capturingPhotoRef = useRef(false)
  const resumingCameraRef = useRef(false)
  const trackEndedRef = useRef(false)
  const resumeCheckTimerRef = useRef(null)
  const beforeShotRef = useRef(null)
  const recentHistoryRef = useRef([])
  const isFrontCameraRef = useRef(false)
  const qualityModeRef = useRef(qualityMode)
  const watermarkEnabledRef = useRef(false)
  const shutterSoundEnabledRef = useRef(true)
  const frontFlashModeRef = useRef('off')
  const captureTriggerRef = useRef(null)
  const zoomRef = useRef(1)
  const digitalZoomRef = useRef(1)
  const aspectModeRef = useRef('full')
  const softwareBrightnessRef = useRef(1)
  const activeFilterRef = useRef(BUILTIN_FILTERS[0])
  const filterIntensityRef = useRef(1)
  const capturedPhotosRef = useRef([])
  const exposureDragRef = useRef({ active: false, pointerId: null, startY: 0, startBias: 0 })
  const ttsFallbackNotifiedRef = useRef(false)
  const lastPinchEndRef = useRef(0)
  const wasPinchingRef = useRef(false)

  const [isVideoReady, setIsVideoReady] = useState(false)
  const [isFlashing, setIsFlashing] = useState(false)
  const [isFrontScreenFlashing, setIsFrontScreenFlashing] = useState(false)
  const [isDraggingExposure, setIsDraggingExposure] = useState(false)
  const [watermarkEnabled, setWatermarkEnabled] = useState(() =>
    loadWatermarkEnabled(),
  )
  const [shutterSoundEnabled, setShutterSoundEnabled] = useState(() =>
    loadShutterSoundEnabled(),
  )
  const [frontFlashMode, setFrontFlashMode] = useState(() => loadFrontFlashMode())
  const [needsManualResume, setNeedsManualResume] = useState(false)
  const [blackScreenHint, setBlackScreenHint] = useState(false)
  const [isPageHidden, setIsPageHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  )
  const [toastMessage, setToastMessage] = useState('')
  const [freezeFrameUrl, setFreezeFrameUrl] = useState(null)
  const [isFreezeFading, setIsFreezeFading] = useState(false)

  // Stage 2：大模型配置、语音播报、字幕偏好、构图/水平仪/画幅/定时偏好
  const [apiConfig, setApiConfig] = useState(() => loadApiConfig())
  const [captionMode, setCaptionMode] = useState(() => loadCaptionMode())
  const [gridMode, setGridMode] = useState(() => loadGridMode())
  const [levelEnabled, setLevelEnabled] = useState(() => loadLevelEnabled())
  const [edgeVisionEnabled, setEdgeVisionEnabled] = useState(() =>
    loadEdgeVisionEnabled(),
  )
  const [aspectMode, setAspectMode] = useState(() => loadAspectMode())
  const [timerSeconds, setTimerSeconds] = useState(() => loadTimerSeconds())
  const [countdownLeft, setCountdownLeft] = useState(null)
  const [activePoseId, setActivePoseId] = useState(() => loadPoseTemplateId())
  const [customPoses, setCustomPoses] = useState(() => loadCustomPoses())
  const [poseMirrored, setPoseMirrored] = useState(() => loadPoseMirrored())
  const [poseOpacity, setPoseOpacity] = useState(() => loadPoseOpacity())
  const [poseScale, setPoseScale] = useState(() => loadPoseScale())
  const [poseDisplayMode, setPoseDisplayMode] = useState(() => loadPoseDisplayMode())
  const [isExtractingPose, setIsExtractingPose] = useState(false)
  const [isPosePickerOpen, setIsPosePickerOpen] = useState(false)
  const [isToolDrawerOpen, setIsToolDrawerOpen] = useState(false)
  const [sceneMode, setSceneMode] = useState(() => loadSceneMode())

  // v1.8.0：实时人像滤镜 + 自定义调色工坊 + 拍后无损底片相册
  const [customFilters, setCustomFilters] = useState(() => loadCustomFilters())
  const [activeFilterId, setActiveFilterId] = useState(() => loadActiveFilterId())
  const [filterIntensity, setFilterIntensity] = useState(() => loadFilterIntensity())
  const [isFilterPickerOpen, setIsFilterPickerOpen] = useState(false)
  const [isFilterStudioOpen, setIsFilterStudioOpen] = useState(false)
  const [editingCustomFilter, setEditingCustomFilter] = useState(null)
  const [studioDraftFilter, setStudioDraftFilter] = useState(null)
  const [capturedPhotos, setCapturedPhotos] = useState([])
  const [ttsFallbackActive, setTtsFallbackActive] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [autoMode, setAutoMode] = useState(true)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [analysisResult, setAnalysisResult] = useState(null)
  const [analysisError, setAnalysisError] = useState(null)
  const [lastFrameKB, setLastFrameKB] = useState(null)

  // Stage 3：拍前/拍后对比记录
  const [beforeShot, setBeforeShot] = useState(null)
  const [comparisonRecords, setComparisonRecords] = useState([])
  const [isComparisonOpen, setIsComparisonOpen] = useState(false)

  const isFrontCamera = facingMode === 'user'

  const allFilters = useMemo(
    () => [...BUILTIN_FILTERS, ...customFilters],
    [customFilters],
  )
  const activeFilter = useMemo(
    () => allFilters.find((f) => f.id === activeFilterId) || BUILTIN_FILTERS[0],
    [allFilters, activeFilterId],
  )
  const effectiveFilter = studioDraftFilter || activeFilter
  const effectiveFilterIntensity = studioDraftFilter ? 1 : filterIntensity

  beforeShotRef.current = beforeShot
  aspectModeRef.current = aspectMode
  isFrontCameraRef.current = isFrontCamera
  qualityModeRef.current = qualityMode
  watermarkEnabledRef.current = watermarkEnabled
  shutterSoundEnabledRef.current = shutterSoundEnabled
  frontFlashModeRef.current = frontFlashMode
  activeFilterRef.current = effectiveFilter
  filterIntensityRef.current = effectiveFilterIntensity
  capturedPhotosRef.current = capturedPhotos
  onFallbackCameraRef.current = onFallbackCamera

  const showToast = useCallback((message) => {
    setToastMessage(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage('')
    }, 2000)
  }, [])

  const clearFreezeOverlayImmediate = useCallback(() => {
    if (freezeTimerRef.current) {
      window.clearTimeout(freezeTimerRef.current)
      freezeTimerRef.current = null
    }
    if (freezeFadeTimerRef.current) {
      window.clearTimeout(freezeFadeTimerRef.current)
      freezeFadeTimerRef.current = null
    }
    setIsFreezeFading(false)
    setFreezeFrameUrl(null)
  }, [])

  const dismissFreezeOverlay = useCallback(() => {
    if (freezeTimerRef.current) {
      window.clearTimeout(freezeTimerRef.current)
      freezeTimerRef.current = null
    }
    if (freezeFadeTimerRef.current) {
      window.clearTimeout(freezeFadeTimerRef.current)
      freezeFadeTimerRef.current = null
    }
    setIsFreezeFading(true)
    freezeFadeTimerRef.current = window.setTimeout(() => {
      freezeFadeTimerRef.current = null
      setFreezeFrameUrl(null)
      setIsFreezeFading(false)
    }, 220)
  }, [])

  const captureFreezeOverlay = useCallback(() => {
    const video = videoRef.current
    const snap = captureSnapshotDataUrl(video, {
      maxHeight: 720,
      quality: 0.72,
      digitalZoom: digitalZoomRef.current,
      mirrorHorizontal: isFrontCameraRef.current,
      filterDef: activeFilterRef.current,
      filterIntensity: filterIntensityRef.current,
    })
    if (!snap) return Promise.resolve()

    if (freezeFadeTimerRef.current) {
      window.clearTimeout(freezeFadeTimerRef.current)
      freezeFadeTimerRef.current = null
    }
    if (freezeTimerRef.current) {
      window.clearTimeout(freezeTimerRef.current)
    }

    setIsFreezeFading(false)
    setFreezeFrameUrl(snap)
    // 安全兜底延长至 3.5 秒，避免多摄切流耗时稍长时提前撤遮罩露出黑屏
    freezeTimerRef.current = window.setTimeout(() => {
      freezeTimerRef.current = null
      dismissFreezeOverlay()
    }, 3500)

    // 先等两帧确保定格遮罩已经画到屏幕上，再去停止旧镜头轨道
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resolve)
      })
    })
  }, [dismissFreezeOverlay])

  const handleAutoLensSwitch = useCallback(
    async (targetDeviceId, targetLens) => {
      if (!onSwitchToDeviceId) return
      await captureFreezeOverlay()
      try {
        const switched = await onSwitchToDeviceId(targetDeviceId)
        if (switched || targetLens) {
          const label =
            targetLens?.lensRole === 'ultraWide'
              ? '超广角镜头'
              : targetLens?.lensRole === 'telephoto'
                ? '长焦镜头'
                : '后置主摄'
          showToast(`已自动切换：${label}`)
        }
      } catch {
        clearFreezeOverlayImmediate()
      }
    },
    [
      onSwitchToDeviceId,
      captureFreezeOverlay,
      clearFreezeOverlayImmediate,
      showToast,
    ],
  )

  // 相机混合缩放 + iPhone 刻度盘 + 多焦段自动切物理镜头
  const {
    zoom,
    digitalZoom,
    minZoom,
    maxZoom,
    presets: zoomPresets,
    isPinching,
    isDialDragging,
    activeLensLabel,
    setIsDialDragging,
    setZoomSmooth,
    selectPresetZoom,
    syncZoomToLens,
  } = useCameraZoom({
    stream,
    containerRef: viewfinderRef,
    disabled: isSettingsOpen || isComparisonOpen || isFilterStudioOpen,
    isFrontCamera,
    cameras,
    activeDeviceId,
    isSwitchingCamera,
    onRequestLensSwitch: handleAutoLensSwitch,
  })

  // 相机混合曝光补偿（硬件 exposureCompensation 优先 + 软件亮度同步兜底）
  const {
    exposureBias,
    minBias,
    maxBias,
    softwareBrightness,
    setExposureBias,
    resetExposure,
  } = useCameraExposure({ stream })

  zoomRef.current = zoom
  digitalZoomRef.current = digitalZoom
  softwareBrightnessRef.current = softwareBrightness

  // 后置摄像头硬件 LED 补光灯（安卓/鸿蒙支持时显示）
  const { supportsTorch, torchOn, toggleTorch } = useCameraTorch({
    stream,
    isFrontCamera,
    isPageHidden,
  })

  // 记录双指捏合刚结束的时间，防止抬手瞬间误触发点击对焦
  useEffect(() => {
    if (wasPinchingRef.current && !isPinching) {
      lastPinchEndRef.current = Date.now()
    }
    wasPinchingRef.current = isPinching
  }, [isPinching])

  // 相机持续自动对焦（AF-C）+ 点击取景器区域定点对焦 + 长按 0.55s AE/AF 锁定
  const {
    focusIndicator,
    aeAfLocked,
    triggerTapFocus,
    triggerLongPressLock,
    unlockAeAf,
    keepFocusIndicatorAlive,
    scheduleFocusIndicatorHide,
  } = useCameraFocus({
    stream,
    containerRef: viewfinderRef,
    videoRef,
    digitalZoom,
    onUnsupportedTapFocus: () => {
      showToast('当前浏览器仅支持系统自动对焦')
    },
  })

  const activePoseTemplate = useMemo(
    () => findPoseById(activePoseId, customPoses),
    [activePoseId, customPoses],
  )

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }, [])

  const handleVideoPointerDown = (e) => {
    if (
      !e.isPrimary ||
      isPosePickerOpen ||
      isFilterPickerOpen ||
      isSettingsOpen ||
      isComparisonOpen ||
      isFilterStudioOpen ||
      isPinching ||
      isDraggingExposure
    ) {
      return
    }
    clearLongPressTimer()
    longPressTriggeredRef.current = false
    longPressOriginRef.current = { x: e.clientX, y: e.clientY }
    const cx = e.clientX
    const cy = e.clientY
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null
      if (wasPinchingRef.current) return
      longPressTriggeredRef.current = true
      triggerLongPressLock(cx, cy)
      showToast('AE/AF 已锁定 · 轻点画面解锁')
    }, 550)
  }

  const handleVideoPointerMove = (e) => {
    if (!longPressTimerRef.current) return
    const dx = e.clientX - longPressOriginRef.current.x
    const dy = e.clientY - longPressOriginRef.current.y
    if (Math.hypot(dx, dy) > 12) {
      clearLongPressTimer()
    }
  }

  const handleViewfinderTap = (e) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false
      return
    }
    if (isToolDrawerOpen) {
      setIsToolDrawerOpen(false)
      return
    }
    if (isPosePickerOpen) {
      setIsPosePickerOpen(false)
      return
    }
    if (isFilterPickerOpen) {
      setIsFilterPickerOpen(false)
      return
    }
    if (
      isSettingsOpen ||
      isComparisonOpen ||
      isFilterStudioOpen ||
      isPinching ||
      isDraggingExposure
    ) {
      return
    }
    if (Date.now() - lastPinchEndRef.current < 350) return
    if (e.target !== videoRef.current) return
    if (aeAfLocked) {
      unlockAeAf()
      showToast('已解除 AE/AF 锁定')
      return
    }
    triggerTapFocus(e.clientX, e.clientY)
  }

  const handleExposurePointerDown = (e) => {
    e.stopPropagation()
    keepFocusIndicatorAlive()
    exposureDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startBias: exposureBias,
    }
    setIsDraggingExposure(true)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignore
    }
  }

  const handleExposurePointerMove = (e) => {
    const st = exposureDragRef.current
    if (!st.active || st.pointerId !== e.pointerId) return
    e.stopPropagation()
    const dy = st.startY - e.clientY
    const nextBias = st.startBias + dy / 46
    setExposureBias(nextBias)
  }

  const handleExposurePointerUp = (e) => {
    const st = exposureDragRef.current
    if (!st.active || st.pointerId !== e.pointerId) return
    e.stopPropagation()
    exposureDragRef.current.active = false
    exposureDragRef.current.pointerId = null
    setIsDraggingExposure(false)
    scheduleFocusIndicatorHide(1500)
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // ignore
    }
  }

  // 摄像头流挂载：确保首帧真实解码渲染后再柔和淡出过渡遮罩 + 2.5 秒黑屏看门狗（专治 vivo 等国产安卓黑屏）
  useEffect(() => {
    const video = videoRef.current
    if (!video || !stream) return

    let disposed = false
    let revealed = false
    let vfcId = null
    let raf1 = null
    let raf2 = null
    let retryPlayTimer = null

    // 显式设置 iOS Safari 与国产安卓（vivo/X5/夸克）内联播放属性，避免劫持或黑屏
    video.playsInline = true
    video.muted = true
    video.setAttribute('playsinline', 'true')
    video.setAttribute('webkit-playsinline', 'true')
    video.setAttribute('x5-playsinline', 'true')
    video.setAttribute('x5-video-player-type', 'h5')
    video.setAttribute('x5-video-player-fullscreen', 'false')
    video.setAttribute('x-webkit-airplay', 'deny')
    video.srcObject = stream

    const videoTrack = stream.getVideoTracks?.()?.[0]
    trackEndedRef.current = !videoTrack || videoTrack.readyState !== 'live'
    setNeedsManualResume(false)
    setBlackScreenHint(false)

    const handleTrackEnded = () => {
      trackEndedRef.current = true
    }
    videoTrack?.addEventListener?.('ended', handleTrackEnded)

    const markRealFramePainted = () => {
      if (disposed || revealed) return
      if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return
      revealed = true
      if (blackScreenTimerRef.current) {
        window.clearTimeout(blackScreenTimerRef.current)
        blackScreenTimerRef.current = null
      }
      setIsVideoReady(true)
      setNeedsManualResume(false)
      setBlackScreenHint(false)
      dismissFreezeOverlay()
    }

    const scheduleRevealAfterPaint = () => {
      if (disposed || revealed) return
      if (typeof video.requestVideoFrameCallback === 'function') {
        if (vfcId == null) {
          vfcId = video.requestVideoFrameCallback(() => {
            vfcId = null
            if (!disposed) {
              markRealFramePainted()
            }
          })
        }
        return
      }
      if (video.videoWidth > 0 && video.readyState >= 2) {
        raf1 = window.requestAnimationFrame(() => {
          raf2 = window.requestAnimationFrame(() => {
            markRealFramePainted()
          })
        })
      }
    }

    const handleStreamEvent = () => {
      if (disposed) return
      video.play().catch(() => {})
      if (video.videoWidth > 0 && video.readyState >= 2) {
        scheduleRevealAfterPaint()
      }
    }

    video.addEventListener('loadeddata', handleStreamEvent)
    video.addEventListener('canplay', handleStreamEvent)
    video.addEventListener('playing', handleStreamEvent)
    video.play().catch(() => {})

    if (video.readyState >= 2 && video.videoWidth > 0) {
      scheduleRevealAfterPaint()
    } else if (typeof video.requestVideoFrameCallback === 'function') {
      scheduleRevealAfterPaint()
    }

    // 2.5 秒首帧黑屏看门狗：若 vivo / 部分安卓机型开流后一直无有效画面，自动降级兼容模式或弹出诊断恢复卡片
    if (blackScreenTimerRef.current) {
      window.clearTimeout(blackScreenTimerRef.current)
    }
    blackScreenTimerRef.current = window.setTimeout(() => {
      blackScreenTimerRef.current = null
      if (disposed || revealed || document.hidden) return

      video.play().catch(() => {})
      retryPlayTimer = window.setTimeout(() => {
        retryPlayTimer = null
        if (disposed || revealed || document.hidden) return
        if (video.videoWidth > 0 && video.readyState >= 2 && !video.paused) {
          markRealFramePainted()
          return
        }

        if (!autoFallbackTriedRef.current && onFallbackCameraRef.current) {
          autoFallbackTriedRef.current = true
          showToast('检测到画面无信号，正在切换兼容模式...')
          onFallbackCameraRef.current().catch(() => {
            clearFreezeOverlayImmediate()
            setBlackScreenHint(true)
          })
        } else {
          clearFreezeOverlayImmediate()
          setBlackScreenHint(true)
        }
      }, 450)
    }, 2500)

    return () => {
      disposed = true
      if (blackScreenTimerRef.current) {
        window.clearTimeout(blackScreenTimerRef.current)
        blackScreenTimerRef.current = null
      }
      if (retryPlayTimer) window.clearTimeout(retryPlayTimer)
      if (raf1) window.cancelAnimationFrame(raf1)
      if (raf2) window.cancelAnimationFrame(raf2)
      if (
        vfcId != null &&
        typeof video.cancelVideoFrameCallback === 'function'
      ) {
        try {
          video.cancelVideoFrameCallback(vfcId)
        } catch {
          // ignore
        }
      }
      videoTrack?.removeEventListener?.('ended', handleTrackEnded)
      video.removeEventListener('loadeddata', handleStreamEvent)
      video.removeEventListener('canplay', handleStreamEvent)
      video.removeEventListener('playing', handleStreamEvent)
    }
  }, [stream, dismissFreezeOverlay, clearFreezeOverlayImmediate, showToast])

  // Stage 3：进入拍摄后自动锁定第一帧“调整前”初始画面（等待 650ms 让相机自动曝光稳定）
  useEffect(() => {
    if (!isVideoReady || beforeShotRef.current) return

    const timerId = window.setTimeout(() => {
      if (beforeShotRef.current) return
      const video = videoRef.current
      const snapshot = captureSnapshotDataUrl(video, {
        maxHeight: 1280,
        quality: 0.9,
        digitalZoom: digitalZoomRef.current,
        aspectMode: aspectModeRef.current,
        softwareBrightness: softwareBrightnessRef.current,
        mirrorHorizontal: isFrontCameraRef.current,
      })
      if (snapshot) {
        setBeforeShot({
          imageUrl: snapshot,
          score: null,
          capturedAt: Date.now(),
        })
      }
    }, 650)

    return () => window.clearTimeout(timerId)
  }, [isVideoReady])

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current)
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      if (freezeTimerRef.current) window.clearTimeout(freezeTimerRef.current)
      if (freezeFadeTimerRef.current) window.clearTimeout(freezeFadeTimerRef.current)
      if (blackScreenTimerRef.current) window.clearTimeout(blackScreenTimerRef.current)
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current)
      if (resumeCheckTimerRef.current) {
        window.clearTimeout(resumeCheckTimerRef.current)
      }
      if (countdownIntervalRef.current) {
        window.clearInterval(countdownIntervalRef.current)
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
      capturedPhotosRef.current.forEach((p) => {
        if (p.isObjectUrl && p.rawUrl) {
          URL.revokeObjectURL(p.rawUrl)
        }
      })
      stopDirectorSpeech()
    }
  }, [])

  // 使用 ref 打破 Hook 与诊断函数的相互依赖
  const runDiagnosisRef = useRef(null)

  const hasApiAuth = hasUsableApiAuth(apiConfig)

  const attemptCameraResume = useCallback(async () => {
    if (!onResumeCamera || resumingCameraRef.current) return
    resumingCameraRef.current = true
    try {
      await onResumeCamera()
      trackEndedRef.current = false
      setNeedsManualResume(false)
    } catch {
      // 极少数 iOS 锁屏后需用户主动点击一次手势才能重新打开相机
      setNeedsManualResume(true)
    } finally {
      resumingCameraRef.current = false
    }
  }, [onResumeCamera])

  // 监听离开浏览器 / 切后台 / 锁屏：离开瞬间掐断语音与倒计时，切回前台自动恢复黑屏摄像头流
  useEffect(() => {
    const handleEnterBackground = () => {
      setIsPageHidden(true)
      stopDirectorSpeech()
      setIsSpeaking(false)
      if (resumeCheckTimerRef.current) {
        window.clearTimeout(resumeCheckTimerRef.current)
        resumeCheckTimerRef.current = null
      }
      if (countdownIntervalRef.current) {
        window.clearInterval(countdownIntervalRef.current)
        countdownIntervalRef.current = null
      }
      setCountdownLeft(null)
    }

    const handleReturnForeground = () => {
      if (document.hidden || document.visibilityState !== 'visible') return
      setIsPageHidden(false)

      const video = videoRef.current
      if (video) {
        video.play().catch(() => {})
      }

      // 延迟 180ms 检查系统是否已终止或静音旧摄像头流，若断流则自动重新拉起
      if (resumeCheckTimerRef.current) {
        window.clearTimeout(resumeCheckTimerRef.current)
      }
      resumeCheckTimerRef.current = window.setTimeout(async () => {
        resumeCheckTimerRef.current = null
        if (document.hidden) return

        const liveVideo = videoRef.current
        const currentTrack = stream?.getVideoTracks?.()?.[0]
        const trackUnhealthy =
          trackEndedRef.current ||
          !currentTrack ||
          currentTrack.readyState !== 'live' ||
          currentTrack.muted

        if (trackUnhealthy) {
          await attemptCameraResume()
          return
        }

        if (liveVideo && (liveVideo.paused || liveVideo.readyState < 2)) {
          try {
            await liveVideo.play()
          } catch {
            await attemptCameraResume()
          }
        }
      }, 180)
    }

    const handleVisibilityChange = () => {
      if (document.hidden || document.visibilityState !== 'visible') {
        handleEnterBackground()
      } else {
        handleReturnForeground()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handleEnterBackground)
    window.addEventListener('pageshow', handleReturnForeground)
    window.addEventListener('focus', handleReturnForeground)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handleEnterBackground)
      window.removeEventListener('pageshow', handleReturnForeground)
      window.removeEventListener('focus', handleReturnForeground)
    }
  }, [stream, attemptCameraResume])

  // Stage 2 升级：端侧零延迟视觉预检（像素光影 + 自托管 MediaPipe 33 点人体关键点 + 场景联动）
  const {
    poseEngineStatus,
    edgeWarning,
    buildTelemetryForGLM,
    getEdgeCalibration,
  } = useEdgeVision({
    enabled: isVideoReady && edgeVisionEnabled,
    paused:
      isPageHidden ||
      isSettingsOpen ||
      isComparisonOpen ||
      isFilterStudioOpen ||
      countdownLeft !== null ||
      isSwitchingCamera,
    isFrontCamera,
    sceneMode,
    videoRef,
    digitalZoomRef,
    aspectModeRef,
    softwareBrightnessRef,
  })

  const {
    machineState,
    pitchBeta,
    rollAngleRef,
    stabilizeProgress,
    isDownwardTiltWarning,
    getTiltInfo,
    enterAnalyzing,
    enterCooldownSpeaking,
    finishSpeechAndStartCooldown,
    recoverFromError,
  } = useDirectorStateMachine({
    enabled: isVideoReady,
    paused:
      isPageHidden ||
      isSettingsOpen ||
      isComparisonOpen ||
      isFilterStudioOpen ||
      countdownLeft !== null ||
      !hasApiAuth,
    autoEnabled: autoMode,
    lastResultStatus: analysisResult?.status || null,
    onAutoTrigger: () => {
      runDiagnosisRef.current?.({ isManual: false })
    },
  })

  const runDiagnosis = useCallback(
    async ({ isManual = false } = {}) => {
      if (analyzingLockRef.current) return

      if (!hasApiAuth) {
        if (isManual) {
          setAnalysisError({
            message: '请先填写智谱免费 API Key',
            missingKey: true,
          })
          setIsSettingsOpen(true)
        }
        return
      }

      const video = videoRef.current
      if (!video || !isVideoReady) {
        if (isManual) showToast('相机画面准备中，请稍候')
        return
      }

      analyzingLockRef.current = true
      setIsAnalyzing(true)
      setAnalysisError(null)
      stopDirectorSpeech()
      setIsSpeaking(false)
      enterAnalyzing()

      // 若进入页尚未拿到基准帧，顺手在首次分析时补录“调整前”初始画面
      if (!beforeShotRef.current) {
        const snapshot = captureSnapshotDataUrl(video, {
          maxHeight: 1280,
          quality: 0.9,
          digitalZoom: digitalZoomRef.current,
          aspectMode: aspectModeRef.current,
          softwareBrightness: softwareBrightnessRef.current,
          mirrorHorizontal: isFrontCameraRef.current,
        })
        if (snapshot) {
          setBeforeShot({
            imageUrl: snapshot,
            score: null,
            capturedAt: Date.now(),
          })
        }
      }

      try {
        // 1. 离屏 Canvas 压缩抽帧（长边 640px, JPEG 0.65，同步变焦、画幅、亮度与自拍镜像）
        const frame = captureCompressedFrame(video, {
          maxSide: 640,
          quality: 0.65,
          digitalZoom: digitalZoomRef.current,
          aspectMode: aspectModeRef.current,
          softwareBrightness: softwareBrightnessRef.current,
          mirrorHorizontal: isFrontCameraRef.current,
        })
        setLastFrameKB(frame.sizeKB)

        // 2. 调用智谱免费 GLM 视觉模型（端云协同 + 场景模式 + 严格评分校准 + 多轮连贯记忆）
        const tiltInfo = getTiltInfo()
        const edgeTelemetry = buildTelemetryForGLM({
          tiltInfo,
          rollDeg: rollAngleRef.current,
          zoom,
          aspectMode: aspectModeRef.current,
          poseTemplate: activePoseTemplate,
          sceneMode,
          isFront: isFrontCameraRef.current,
        })
        const edgeCalibration = getEdgeCalibration({
          rollDeg: rollAngleRef.current,
          sceneMode,
          isFront: isFrontCameraRef.current,
        })

        const result = await analyzePortraitFrame({
          imageDataUrl: frame.dataUrl,
          apiConfig,
          tiltInfo,
          edgeTelemetry,
          edgeCalibration,
          recentHistory: recentHistoryRef.current,
        })

        setAnalysisResult(result)
        recentHistoryRef.current = [
          ...recentHistoryRef.current.slice(-1),
          {
            score: result.score,
            hud_text: result.hud_text,
            voice_script: result.voice_script,
          },
        ]

        // 将首次分析得分绑定为“调整前”初始评分
        setBeforeShot((prev) => {
          if (!prev || prev.score != null) return prev
          return { ...prev, score: result.score }
        })

        // 3. 中文语音导演播报（仅在前台可见时发声；离开浏览器/锁屏期间绝不后台播报）
        const isForeground =
          typeof document === 'undefined' ||
          (!document.hidden && document.visibilityState === 'visible')

        if (voiceEnabled && result.voice_script && isForeground) {
          enterCooldownSpeaking()
          speakDirectorScript(result.voice_script, {
            enabled: true,
            isReady: result.status === 'ready_to_shoot',
            onStart: () => {
              setIsSpeaking(true)
              setTtsFallbackActive(false)
            },
            onFallbackCue: () => {
              setTtsFallbackActive(true)
              if (!ttsFallbackNotifiedRef.current) {
                ttsFallbackNotifiedRef.current = true
                showToast('系统缺少中文语音包，已改用提示音提示')
              }
            },
            onEnd: () => {
              setIsSpeaking(false)
              finishSpeechAndStartCooldown(result.status)
            },
          })
        } else {
          finishSpeechAndStartCooldown(result.status)
        }
      } catch (err) {
        setAnalysisError({
          message: err?.message || 'AI 诊断失败，请重试',
          missingKey: err?.code === 'MISSING_API_KEY',
        })
        recoverFromError()
      } finally {
        analyzingLockRef.current = false
        setIsAnalyzing(false)
      }
    },
    [
      apiConfig,
      hasApiAuth,
      isVideoReady,
      voiceEnabled,
      showToast,
      enterAnalyzing,
      getTiltInfo,
      edgeVisionEnabled,
      activePoseTemplate,
      sceneMode,
      buildTelemetryForGLM,
      getEdgeCalibration,
      rollAngleRef,
      zoom,
      enterCooldownSpeaking,
      finishSpeechAndStartCooldown,
      recoverFromError,
    ],
  )

  runDiagnosisRef.current = runDiagnosis

  const handleToggleVoice = () => {
    setVoiceEnabled((prev) => {
      const next = !prev
      if (!next) {
        stopDirectorSpeech()
        setIsSpeaking(false)
        showToast('语音导演已静音')
      } else {
        showToast('语音导演已开启')
      }
      return next
    })
  }

  const handleSelectSceneMode = (nextSceneId) => {
    const saved = saveSceneMode(nextSceneId)
    setSceneMode(saved)
    recentHistoryRef.current = []
    const cfg = getSceneModeById(saved)
    showToast(`场景：${cfg.label} · ${cfg.desc}`)
  }

  const handleToggleAutoMode = () => {
    setAutoMode((prev) => {
      const next = !prev
      showToast(next ? '已开启静止 1 秒自动诊断' : '已切换为仅手动诊断')
      return next
    })
  }

  const handleCycleGridMode = () => {
    const idx = GRID_MODES.findIndex((m) => m.id === gridMode)
    const next = GRID_MODES[(idx + 1) % GRID_MODES.length]
    const saved = saveGridMode(next.id)
    setGridMode(saved)
    showToast(`构图线：${next.label}`)
  }

  const handleToggleLevel = () => {
    setLevelEnabled((prev) => {
      const next = saveLevelEnabled(!prev)
      showToast(next ? '水平仪已开启' : '水平仪已关闭')
      return next
    })
  }

  const handleCycleAspectMode = () => {
    const idx = ASPECT_MODES.findIndex((m) => m.id === aspectMode)
    const next = ASPECT_MODES[(idx + 1) % ASPECT_MODES.length]
    const saved = saveAspectMode(next.id)
    setAspectMode(saved)
    showToast(`画幅比例：${next.label}`)
  }

  const handleCycleTimer = () => {
    const idx = TIMER_MODES.findIndex((m) => m.value === timerSeconds)
    const next = TIMER_MODES[(idx + 1) % TIMER_MODES.length]
    const saved = saveTimerSeconds(next.value)
    setTimerSeconds(saved)
    showToast(saved > 0 ? `倒计时快门：${saved} 秒` : '倒计时快门已关闭')
  }

  const handleSelectPose = (poseId) => {
    const saved = savePoseTemplateId(poseId)
    setActivePoseId(saved)
    const tpl = findPoseById(saved, customPoses)
    showToast(tpl ? `摆姿模板：${tpl.name}` : '已关闭摆姿模板')
  }

  const handleImportPosePhoto = async (file) => {
    if (!file || isExtractingPose) return
    setIsExtractingPose(true)
    try {
      const extracted = await extractPoseFromPhotoFile(file)
      const nextIndex = customPoses.length + 1
      const newPose = {
        id: `custom_pose_${Date.now()}`,
        name: `参考姿 ${nextIndex}`,
        tag: extracted.usedAiSegmentation ? 'AI抠图' : '照片线稿',
        tip: '已从参考图提取轮廓，可切换「线稿 / 叠影」或微调透明度与大小',
        directorHint:
          '用户导入的自定义参考姿势构图（请帮助人物对齐参考构图比例、头肩姿态与自然光影）',
        isCustom: true,
        lineartDataUrl: extracted.lineartDataUrl,
        ghostDataUrl: extracted.ghostDataUrl,
        usedAiSegmentation: extracted.usedAiSegmentation,
        createdAt: Date.now(),
      }
      setCustomPoses((prev) => saveCustomPoses([newPose, ...prev]))
      const savedId = savePoseTemplateId(newPose.id)
      setActivePoseId(savedId)
      const mode = savePoseDisplayMode('lineart')
      setPoseDisplayMode(mode)
      showToast(
        extracted.usedAiSegmentation
          ? '已 AI 抠出干净人像轮廓！可切线稿/叠影'
          : '已提取照片线稿，也可切换原图叠影模式',
      )
    } catch (err) {
      showToast(err?.message || '提取照片姿势失败，请换一张图试试')
    } finally {
      setIsExtractingPose(false)
    }
  }

  const handleDeleteCustomPose = (poseId) => {
    setCustomPoses((prev) =>
      saveCustomPoses(prev.filter((p) => p.id !== poseId)),
    )
    if (activePoseId === poseId) {
      const cleared = savePoseTemplateId('')
      setActivePoseId(cleared)
    }
    showToast('已删除自建姿势模板')
  }

  const handleTogglePoseMirror = () => {
    setPoseMirrored((prev) => {
      const next = savePoseMirrored(!prev)
      showToast(next ? '摆姿模板已左右镜像翻转' : '摆姿模板已恢复默认方向')
      return next
    })
  }

  const handleChangePoseOpacity = (nextVal) => {
    setPoseOpacity(savePoseOpacity(nextVal))
  }

  const handleChangePoseScale = (nextVal) => {
    setPoseScale(savePoseScale(nextVal))
  }

  const handleTogglePoseDisplayMode = () => {
    setPoseDisplayMode((prev) => {
      const next = savePoseDisplayMode(prev === 'ghost' ? 'lineart' : 'ghost')
      showToast(next === 'ghost' ? '已切换：半透明原图叠影' : '已切换：纯白 AI 轮廓线稿')
      return next
    })
  }

  const handleSelectFilter = (filterId) => {
    const saved = saveActiveFilterId(filterId)
    setActiveFilterId(saved)
    const found = allFilters.find((f) => f.id === saved)
    showToast(
      found && found.id !== 'original'
        ? `已切换滤镜：${found.name}`
        : '已恢复原图',
    )
  }

  const handleChangeFilterIntensity = (nextVal) => {
    const saved = saveFilterIntensity(nextVal)
    setFilterIntensity(saved)
  }

  const handleOpenNewFilterStudio = () => {
    setIsPosePickerOpen(false)
    setIsFilterPickerOpen(false)
    setEditingCustomFilter(null)
    setIsFilterStudioOpen(true)
  }

  const handleEditCustomFilter = (customFilter) => {
    setIsPosePickerOpen(false)
    setIsFilterPickerOpen(false)
    setEditingCustomFilter(customFilter)
    setIsFilterStudioOpen(true)
  }

  const handleSaveCustomFilter = (savedFilter) => {
    setCustomFilters((prev) => {
      const exists = prev.some((f) => f.id === savedFilter.id)
      const nextList = exists
        ? prev.map((f) => (f.id === savedFilter.id ? savedFilter : f))
        : [...prev, savedFilter]
      return saveCustomFilters(nextList)
    })
    const savedId = saveActiveFilterId(savedFilter.id)
    setActiveFilterId(savedId)
    const fullIntensity = saveFilterIntensity(1)
    setFilterIntensity(fullIntensity)
    showToast(`已保存并应用滤镜：${savedFilter.name}`)
  }

  const handleDeleteCustomFilter = (filterId) => {
    setCustomFilters((prev) =>
      saveCustomFilters(prev.filter((f) => f.id !== filterId)),
    )
    if (activeFilterId === filterId) {
      const fallbackId = saveActiveFilterId('original')
      setActiveFilterId(fallbackId)
    }
    showToast('已删除自定义滤镜')
  }

  const handleDownloadEditedPhoto = (dataUrl, filterName = '原图') => {
    if (!dataUrl) return
    const safeTag = String(filterName)
      .replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, '')
      .slice(0, 12)
    triggerDownload(
      dataUrl,
      `ai-photo-${safeTag || 'edit'}-${formatTimestampPart()}.jpg`,
      false,
    )
    showToast(`已开始下载（${filterName}）`)
  }

  const cancelCountdown = useCallback(() => {
    if (countdownIntervalRef.current) {
      window.clearInterval(countdownIntervalRef.current)
      countdownIntervalRef.current = null
    }
    setCountdownLeft(null)
  }, [])

  const handleToggleFillLight = async () => {
    if (isFrontCamera) {
      const idx = FRONT_FLASH_MODES.findIndex((m) => m.id === frontFlashMode)
      const next = FRONT_FLASH_MODES[(idx + 1) % FRONT_FLASH_MODES.length]
      const saved = saveFrontFlashMode(next.id)
      setFrontFlashMode(saved)
      showToast(`前置屏幕补光：${next.label}`)
      return
    }
    if (!supportsTorch) return
    const isOn = await toggleTorch()
    showToast(isOn ? '后置补光灯已开启' : '后置补光灯已关闭')
  }

  const handleSaveSettings = async (nextConfig) => {
    const saved = saveApiConfig(nextConfig)
    const savedCaptionMode = saveCaptionMode(nextConfig.captionMode)
    const savedGridMode = saveGridMode(nextConfig.gridMode)
    const savedLevel = saveLevelEnabled(nextConfig.levelEnabled)
    const savedEdgeVision = saveEdgeVisionEnabled(nextConfig.edgeVisionEnabled)
    const savedWatermark = saveWatermarkEnabled(nextConfig.watermarkEnabled)
    const savedShutterSound = saveShutterSoundEnabled(nextConfig.shutterSoundEnabled)
    setApiConfig(saved)
    setCaptionMode(savedCaptionMode)
    setGridMode(savedGridMode)
    setLevelEnabled(savedLevel)
    setEdgeVisionEnabled(savedEdgeVision)
    setWatermarkEnabled(savedWatermark)
    setShutterSoundEnabled(savedShutterSound)
    setAnalysisError(null)

    const qualityChanged =
      nextConfig.qualityMode && nextConfig.qualityMode !== qualityMode
    if (qualityChanged && onChangeQualityMode) {
      await captureFreezeOverlay()
      await onChangeQualityMode(nextConfig.qualityMode)
    }

    const qLabel =
      CAMERA_QUALITY_MODES.find((m) => m.id === (nextConfig.qualityMode || qualityMode))
        ?.label || ''
    const wmLabel = savedWatermark ? ' · 水印开' : ''
    showToast(`已保存 · ${qLabel}${wmLabel}`)
  }

  const handleReplayVoice = () => {
    if (!analysisResult?.voice_script) return
    if (!voiceEnabled) {
      showToast('当前处于静音状态')
      return
    }
    enterCooldownSpeaking()
    speakDirectorScript(analysisResult.voice_script, {
      enabled: true,
      isReady: analysisResult.status === 'ready_to_shoot',
      onStart: () => {
        setIsSpeaking(true)
        setTtsFallbackActive(false)
      },
      onFallbackCue: () => {
        setTtsFallbackActive(true)
        showToast('当前浏览器无中文语音包，已播放提示音')
      },
      onEnd: () => {
        setIsSpeaking(false)
        finishSpeechAndStartCooldown(analysisResult.status)
      },
    })
  }

  const handleCameraSwitchClick = async () => {
    if (!onSwitchCamera || isSwitchingCamera) return
    await captureFreezeOverlay()
    try {
      const nextCamera = await onSwitchCamera()
      if (nextCamera) {
        syncZoomToLens(nextCamera)
        showToast(`已切换：${nextCamera.shortName}`)
      }
    } catch (err) {
      clearFreezeOverlayImmediate()
      showToast(err?.message || '切换镜头失败')
    }
  }

  const handleToggleFrontBackClick = async () => {
    if (!onToggleFrontBackCamera || isSwitchingCamera) return
    autoFallbackTriedRef.current = false
    setBlackScreenHint(false)
    await captureFreezeOverlay()
    try {
      const nextFacing = await onToggleFrontBackCamera()
      if (nextFacing) {
        syncZoomToLens(nextFacing === 'user' ? { isFront: true } : null)
        recentHistoryRef.current = []
        showToast(nextFacing === 'user' ? '已切换：前置自拍镜头' : '已切换：后置主摄')
      }
    } catch (err) {
      clearFreezeOverlayImmediate()
      showToast(err?.message || '切换前后置镜头失败')
    }
  }

  const handleResetBaseline = () => {
    const video = videoRef.current
    const snapshot = captureSnapshotDataUrl(video, {
      maxHeight: 1280,
      quality: 0.9,
      digitalZoom: digitalZoomRef.current,
      aspectMode: aspectModeRef.current,
      softwareBrightness: softwareBrightnessRef.current,
      mirrorHorizontal: isFrontCameraRef.current,
    })
    if (snapshot) {
      setBeforeShot({
        imageUrl: snapshot,
        score: null,
        capturedAt: Date.now(),
      })
      recentHistoryRef.current = []
      setIsComparisonOpen(false)
      showToast('已重新锁定「调整前」基准画面')
    } else {
      showToast('相机未就绪，暂时无法重设')
    }
  }

  const handleDownloadCollage = (record) => {
    if (!record?.collageUrl) return
    triggerDownload(
      record.collageUrl,
      `ai-photo-compare-${formatTimestampPart()}.jpg`,
      false,
    )
    showToast('对比图已开始下载')
  }

  const executeCapturePhoto = useCallback(async () => {
    if (capturingPhotoRef.current) return

    const video = videoRef.current
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      showToast('相机画面准备中，请稍候')
      return
    }

    capturingPhotoRef.current = true

    const useFrontScreenFlash =
      isFrontCameraRef.current && frontFlashModeRef.current === 'flash'

    try {
      if (useFrontScreenFlash) {
        // 前置屏幕瞬闪补光：先点亮暖白满屏光等待 260ms 照亮面部并让自动曝光跟上
        setIsFrontScreenFlashing(true)
        await new Promise((resolve) => window.setTimeout(resolve, 260))
      } else {
        // 普通快门闪白即时反馈
        setIsFlashing(true)
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current)
        flashTimerRef.current = window.setTimeout(() => {
          setIsFlashing(false)
        }, 160)
      }

      if (shutterSoundEnabledRef.current) {
        playShutterSound()
      }

      const filename = `jingyu-${formatTimestampPart()}.jpg`
      const usedFilter = activeFilterRef.current
      const usedIntensity = filterIntensityRef.current

      // 先同步截取一份对比图所需的“调整后”快照，避免后续异步硬件拍照时画面晃动
      const afterImageUrl = captureSnapshotDataUrl(video, {
        maxHeight: 1280,
        quality: 0.92,
        digitalZoom: digitalZoomRef.current,
        aspectMode: aspectModeRef.current,
        softwareBrightness: softwareBrightnessRef.current,
        mirrorHorizontal: isFrontCameraRef.current,
        filterDef: usedFilter,
        filterIntensity: usedIntensity,
      })

      // 1. 高清拍照管线（支持 3 档画质 + 滤镜 + 可选镜语底部参数水印 + 无损原始底片）
      const photo = await captureHighResPhoto({
        video,
        stream,
        digitalZoom: digitalZoomRef.current,
        aspectMode: aspectModeRef.current,
        softwareBrightness: softwareBrightnessRef.current,
        mirrorHorizontal: isFrontCameraRef.current,
        filterDef: usedFilter,
        filterIntensity: usedIntensity,
        qualityMode: qualityModeRef.current,
        watermark: {
          enabled: watermarkEnabledRef.current,
          zoom: zoomRef.current,
          filterName: usedFilter?.name || '原图',
        },
      })

      if (photo.blob) {
        const objectUrl = URL.createObjectURL(photo.blob)
        triggerDownload(objectUrl, filename, true)
      } else if (photo.dataUrl) {
        triggerDownload(photo.dataUrl, filename, false)
      }

      // 存入最近 8 张无损原始底片供「拍后换滤镜」随时无损调色
      const rawUrl = photo.rawBlob
        ? URL.createObjectURL(photo.rawBlob)
        : photo.rawDataUrl
      if (rawUrl) {
        const newPhotoRecord = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          rawUrl,
          isObjectUrl: Boolean(photo.rawBlob),
          initialFilterId: usedFilter?.id || 'original',
          initialIntensity: usedIntensity,
          zoom: zoomRef.current,
          createdAt: Date.now(),
        }
        setCapturedPhotos((prev) => {
          const next = [newPhotoRecord, ...prev]
          if (next.length > MAX_CAPTURED_PHOTOS) {
            const evicted = next.slice(MAX_CAPTURED_PHOTOS)
            evicted.forEach((item) => {
              if (item.isObjectUrl && item.rawUrl) {
                URL.revokeObjectURL(item.rawUrl)
              }
            })
            return next.slice(0, MAX_CAPTURED_PHOTOS)
          }
          return next
        })
      }

      const hdTag = photo.sourceType === 'hardware' ? '原生高清' : '高清'
      const dimTag = photo.width && photo.height ? ` ${photo.width}×${photo.height}` : ''

      // 2. Stage 3：同步自动生成“调整前 / AI 指导后”左右拼接对比图
      const baseline = beforeShotRef.current
      if (afterImageUrl) {
        const beforeImageUrl = baseline?.imageUrl || afterImageUrl
        const beforeScore = baseline?.score ?? null
        const afterScore = analysisResult?.score ?? null

        generateComparisonCollage({
          beforeImage: beforeImageUrl,
          beforeScore,
          afterImage: afterImageUrl,
          afterScore,
        })
          .then((collageUrl) => {
            setComparisonRecords((prev) => [
              {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                collageUrl,
                beforeScore,
                afterScore,
                createdAt: Date.now(),
              },
              ...prev,
            ])
            showToast(`${hdTag}${dimTag} 已保存 · 对比图已生成`)
          })
          .catch(() => {
            showToast(`${hdTag}${dimTag} 已保存`)
          })
      } else {
        showToast(`${hdTag}${dimTag} 已保存`)
      }
    } catch (err) {
      showToast(err?.message || '拍照保存失败，请重试')
    } finally {
      if (useFrontScreenFlash) {
        setIsFrontScreenFlashing(false)
      }
      capturingPhotoRef.current = false
    }
  }, [stream, analysisResult, showToast])

  const handleCapturePhoto = () => {
    // 倒计时期间再次点击快门 -> 立即取消倒计时
    if (countdownLeft !== null) {
      cancelCountdown()
      showToast('已取消倒计时')
      return
    }

    if (timerSeconds <= 0) {
      executeCapturePhoto()
      return
    }

    // 启动 3s / 5s 倒计时快门
    let remaining = timerSeconds
    setCountdownLeft(remaining)
    if (voiceEnabled) {
      playCountdownBeep(remaining === 1)
    }

    if (countdownIntervalRef.current) {
      window.clearInterval(countdownIntervalRef.current)
    }

    countdownIntervalRef.current = window.setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        if (countdownIntervalRef.current) {
          window.clearInterval(countdownIntervalRef.current)
          countdownIntervalRef.current = null
        }
        setCountdownLeft(null)
        executeCapturePhoto()
      } else {
        setCountdownLeft(remaining)
        if (voiceEnabled) {
          playCountdownBeep(remaining === 1)
        }
      }
    }, 1000)
  }

  captureTriggerRef.current = handleCapturePhoto

  // 蓝牙自拍杆 / 键盘快门遥控监听（弹窗打开或输入框聚焦时自动屏蔽防误触）
  useEffect(() => {
    const handleRemoteKeyDown = (e) => {
      if (
        !isVideoReady ||
        isSettingsOpen ||
        isComparisonOpen ||
        isFilterStudioOpen
      ) {
        return
      }
      const tag = (e.target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') {
        return
      }
      if (
        e.key === 'Enter' ||
        e.key === ' ' ||
        e.key === 'AudioVolumeUp' ||
        e.key === 'AudioVolumeDown' ||
        e.key === 'Camera'
      ) {
        e.preventDefault()
        captureTriggerRef.current?.()
      }
    }

    window.addEventListener('keydown', handleRemoteKeyDown)
    return () => window.removeEventListener('keydown', handleRemoteKeyDown)
  }, [isVideoReady, isSettingsOpen, isComparisonOpen, isFilterStudioOpen])

  // 四态防抖状态机 + 诊断结果 -> 哈苏极简单色状态文案与双环纯白快门反馈
  const statusInfo = (() => {
    if (isAnalyzing || machineState === DIRECTOR_STATES.ANALYZING) {
      return {
        label: '观察中',
        dotClass: 'bg-white animate-ping',
        shutterRingClass:
          'border-white/90 bg-white/15 animate-pulse shadow-[0_0_24px_rgba(255,255,255,0.45)]',
      }
    }

    const resultRingClass =
      analysisResult?.status === 'ready_to_shoot'
        ? 'border-white bg-white/15 shadow-[0_0_26px_rgba(255,255,255,0.55)]'
        : analysisResult?.status === 'needs_adjustment'
          ? 'border-white/75 bg-white/5 shadow-[0_2px_14px_rgba(0,0,0,0.45)]'
          : 'border-white/90 bg-white/5 shadow-[0_2px_14px_rgba(0,0,0,0.45)]'

    if (isSpeaking) {
      return {
        label: '指挥中',
        dotClass: 'bg-white animate-pulse',
        shutterRingClass: resultRingClass,
      }
    }

    if (machineState === DIRECTOR_STATES.COOLDOWN) {
      return {
        label: '调整中',
        dotClass: 'bg-white/60',
        shutterRingClass: resultRingClass,
      }
    }

    if (!hasApiAuth) {
      return {
        label: '未配 Key',
        dotClass: 'bg-white/45',
        shutterRingClass: resultRingClass,
      }
    }

    if (!autoMode) {
      return {
        label:
          analysisResult?.status === 'ready_to_shoot'
            ? '构图极佳'
            : '手动模式',
        dotClass:
          analysisResult?.status === 'ready_to_shoot'
            ? 'bg-white'
            : 'bg-white/50',
        shutterRingClass: resultRingClass,
      }
    }

    if (machineState === DIRECTOR_STATES.STABILIZING) {
      return {
        label: '稳定中',
        dotClass: 'bg-white/80 animate-pulse',
        shutterRingClass: resultRingClass,
      }
    }

    if (analysisResult?.has_person === false) {
      return {
        label: '暂无人物',
        dotClass: 'bg-white/45',
        shutterRingClass: resultRingClass,
      }
    }

    if (analysisResult?.status === 'ready_to_shoot') {
      return {
        label: '构图极佳',
        dotClass: 'bg-white',
        shutterRingClass: resultRingClass,
      }
    }

    return {
      label: '构图中',
      dotClass: 'bg-white/50',
      shutterRingClass: resultRingClass,
    }
  })()

  const activeSceneConfig = getSceneModeById(sceneMode)
  const displayStatusLabel =
    sceneMode !== 'daily'
      ? `${activeSceneConfig.shortLabel} · ${statusInfo.label}`
      : statusInfo.label

  const scoreBadgeClass =
    analysisResult != null && analysisResult.score >= 80
      ? 'text-white'
      : 'text-white/70'

  const latestThumbUrl =
    capturedPhotos[0]?.rawUrl ||
    comparisonRecords[0]?.collageUrl ||
    beforeShot?.imageUrl ||
    null

  const videoCssFilter = buildCssFilterString(
    effectiveFilter,
    effectiveFilterIntensity,
    softwareBrightness,
  )
  const showLiveFilterOverlays = isFilterActive(
    effectiveFilter,
    effectiveFilterIntensity,
  )

  // 字幕显示策略：默认仅在静音或缺少语音包时显示，也可在设置中自定义为“始终关闭”或“始终显示”
  const shouldShowCaption = Boolean(
    analysisResult?.hud_text &&
      !analysisError &&
      (captionMode === 'always' ||
        (captionMode === 'fallback' && (!voiceEnabled || ttsFallbackActive))),
  )

  return (
    <div
      ref={viewfinderRef}
      className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-black select-none touch-none"
    >
      {/* 底层：全屏实时取景（支持前置镜像、变焦、曝光、滤镜预览、轻点对焦与长按 0.55s AE/AF 锁定） */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        onPointerDown={handleVideoPointerDown}
        onPointerMove={handleVideoPointerMove}
        onPointerUp={clearLongPressTimer}
        onPointerCancel={clearLongPressTimer}
        onClick={handleViewfinderTap}
        className={`h-full w-full origin-center object-cover will-change-transform ${
          isPinching || isDialDragging ? '' : 'transition-transform duration-150'
        }`}
        style={{
          transform: isFrontCamera
            ? `scaleX(-1) scale(${digitalZoom})`
            : digitalZoom > 1
              ? `scale(${digitalZoom})`
              : undefined,
          filter: videoCssFilter === 'none' ? undefined : videoCssFilter,
        }}
      />

      {/* 实时人像滤镜氛围叠色与电影暗角层（与高清成片渲染 100% 同步） */}
      {showLiveFilterOverlays && effectiveFilter.tint && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[4]"
          style={{
            backgroundColor: effectiveFilter.tint.color,
            mixBlendMode: effectiveFilter.tint.blend || 'soft-light',
            opacity: effectiveFilterIntensity,
          }}
        />
      )}
      {showLiveFilterOverlays && effectiveFilter.vignette > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[4]"
          style={{
            background: `radial-gradient(circle at center, rgba(0,0,0,0) 38%, rgba(0,0,0,${(
              effectiveFilter.vignette * effectiveFilterIntensity
            ).toFixed(3)}) 100%)`,
          }}
        />
      )}

      {/* 切换物理镜头时的上一帧柔和过渡遮罩（新镜头首帧真实渲染后再 220ms 淡出，消除黑屏闪烁） */}
      {freezeFrameUrl && (
        <img
          src={freezeFrameUrl}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[5] h-full w-full object-cover blur-[2px] transition-opacity duration-200 ${
            isFreezeFading ? 'opacity-0' : 'opacity-100'
          }`}
        />
      )}

      {/* 前置自拍柔光环形常亮补光框（全端支持，暗光自拍均匀提亮面部） */}
      {isFrontCamera && frontFlashMode === 'ring' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[14] border-[22px] border-[#fff7ed]/92 shadow-[inset_0_0_68px_rgba(255,245,230,0.88)]"
        />
      )}

      {/* 点击对焦动态黄色方形对焦框 + iPhone 同款「小太阳」竖向曝光滑块 */}
      {focusIndicator && (() => {
        const viewportW =
          typeof window !== 'undefined' ? window.innerWidth : 390
        const placeSunLeft = focusIndicator.x > viewportW - 92
        const sunRatio = (exposureBias - minBias) / (maxBias - minBias)
        const sunTopPct = (1 - sunRatio) * 100

        return (
          <div
            key={focusIndicator.id}
            className="animate-focus-reticle pointer-events-none fixed z-[15] flex items-center"
            style={{
              left: `${focusIndicator.x}px`,
              top: `${focusIndicator.y}px`,
            }}
          >
            {/* 光学纯白对焦主框 */}
            <div
              className={`relative h-[72px] w-[72px] rounded-sm border-[1.5px] transition-opacity duration-300 ${
                focusIndicator.locked
                  ? 'border-white shadow-[0_0_12px_rgba(255,255,255,0.45)]'
                  : 'border-white/80'
              }`}
            >
              <span className="absolute left-1/2 top-0 h-2 w-[1.5px] -translate-x-1/2 bg-white" />
              <span className="absolute bottom-0 left-1/2 h-2 w-[1.5px] -translate-x-1/2 bg-white" />
              <span className="absolute left-0 top-1/2 h-[1.5px] w-2 -translate-y-1/2 bg-white" />
              <span className="absolute right-0 top-1/2 h-[1.5px] w-2 -translate-y-1/2 bg-white" />
            </div>

            {/* 侧边极简纯白曝光滑轨（靠近屏幕右边缘时自动翻到左侧） */}
            <div
              onPointerDown={handleExposurePointerDown}
              onPointerMove={handleExposurePointerMove}
              onPointerUp={handleExposurePointerUp}
              onPointerCancel={handleExposurePointerUp}
              onClick={(e) => e.stopPropagation()}
              role="slider"
              aria-label="上下滑动调节曝光亮度"
              aria-valuemin={minBias}
              aria-valuemax={maxBias}
              aria-valuenow={exposureBias}
              className={`pointer-events-auto absolute top-1/2 flex h-28 w-10 -translate-y-1/2 touch-none flex-col items-center justify-center ${
                placeSunLeft ? '-left-11' : '-right-11'
              }`}
            >
              {/* 竖向细滑轨 */}
              <div className="relative h-24 w-[1.5px] rounded-full bg-white/40">
                {/* 小太阳图标滑块 */}
                <div
                  className="absolute left-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white shadow-[0_0_8px_rgba(255,255,255,0.45)] backdrop-blur-sm"
                  style={{ top: `${sunTopPct}%` }}
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <circle cx="12" cy="12" r="4" />
                    <line x1="12" y1="2" x2="12" y2="5" />
                    <line x1="12" y1="19" x2="12" y2="22" />
                    <line x1="4.93" y1="4.93" x2="7.05" y2="7.05" />
                    <line x1="16.95" y1="16.95" x2="19.07" y2="19.07" />
                    <line x1="2" y1="12" x2="5" y2="12" />
                    <line x1="19" y1="12" x2="22" y2="12" />
                    <line x1="4.93" y1="19.07" x2="7.05" y2="16.95" />
                    <line x1="16.95" y1="7.05" x2="19.07" y2="4.93" />
                  </svg>
                </div>
              </div>

              {(isDraggingExposure || Math.abs(exposureBias) >= 0.1) && (
                <span className="mt-1.5 whitespace-nowrap rounded-full bg-black/70 px-1.5 py-[1px] text-[10px] font-medium tabular-nums text-white">
                  {exposureBias >= 0 ? `+${exposureBias.toFixed(1)}` : exposureBias.toFixed(1)}
                </span>
              )}
            </div>
          </div>
        )
      })()}

      {/* 隐藏离屏 Canvas，用于截取高清原图 */}
      <canvas ref={canvasRef} className="hidden" />

      {/* AR 视觉引导层 1：目标对齐虚线框（Stage 3） */}
      <ArTargetBox
        targetBox={analysisResult?.target_box}
        status={analysisResult?.status}
      />

      {/* 顶部哈苏极简 HUD 栏：单行留白 + 按需展开「⋯」工具抽屉，彻底告别两排杂乱药丸 */}
      <header
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center gap-2 px-4"
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}
      >
        {/* 顶栏极简单行：左（状态+评分轻胶囊，点按重播语音） / 右（工具抽屉 ⋯ + 前后置翻转 + 设置） */}
        <div className="flex w-full items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReplayVoice}
            disabled={!analysisResult?.voice_script}
            title={analysisResult?.voice_script ? '点击重播上一句语音指挥' : undefined}
            className="pointer-events-auto relative flex min-w-0 items-center gap-2 overflow-hidden rounded-full border border-white/10 bg-black/40 px-3.5 py-1.5 backdrop-blur-md active:scale-95 disabled:active:scale-100"
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusInfo.dotClass}`} />
            <span className="truncate text-xs font-light tracking-wide text-white/90">
              {displayStatusLabel}
            </span>
            <span className="h-2.5 w-px shrink-0 bg-white/20" />
            <span className={`shrink-0 text-xs font-medium tabular-nums ${scoreBadgeClass}`}>
              {analysisResult != null ? analysisResult.score : '--'}
            </span>
            {autoMode &&
              machineState === DIRECTOR_STATES.STABILIZING &&
              stabilizeProgress > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 h-[1.5px] bg-white transition-[width] duration-100"
                  style={{ width: `${Math.round(stabilizeProgress * 100)}%` }}
                />
              )}
          </button>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsPosePickerOpen(false)
                setIsFilterPickerOpen(false)
                setIsFilterStudioOpen(false)
                setIsToolDrawerOpen((prev) => !prev)
              }}
              aria-label={isToolDrawerOpen ? '收起相机工具' : '展开相机工具'}
              className={`relative flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition active:scale-90 ${
                isToolDrawerOpen
                  ? 'border-white bg-white text-[#050507]'
                  : 'border-white/10 bg-black/40 text-white/90'
              }`}
            >
              <span className="text-sm leading-none tracking-tighter">⋯</span>
            </button>

            <button
              type="button"
              onClick={handleToggleFrontBackClick}
              disabled={isSwitchingCamera}
              aria-label={isFrontCamera ? '切换至后置摄像头' : '切换至前置摄像头'}
              title={isFrontCamera ? '当前前置，点此切后置' : '当前后置，点此切前置自拍'}
              className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition active:scale-90 disabled:opacity-50 ${
                isFrontCamera
                  ? 'border-white/50 bg-white/15 text-white'
                  : 'border-white/10 bg-black/40 text-white/90'
              }`}
            >
              <svg
                className={`h-4 w-4 ${isSwitchingCamera ? 'animate-spin' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17 2l4 4-4 4" />
                <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                <path d="M7 22l-4-4 4-4" />
                <path d="M21 13v1a4 4 0 0 1-4 4H3" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsToolDrawerOpen(false)
                setIsSettingsOpen(true)
              }}
              aria-label="打开相机与模型设置"
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/90 backdrop-blur-md active:scale-90"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              {!hasApiAuth && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-white" />
              )}
            </button>
          </div>
        </div>

        {/* 可折叠极简纯黑白工具抽屉（点右上角 ⋯ 展开，含 5 档拍摄场景 + 常用相机工具） */}
        {isToolDrawerOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto w-full max-w-sm space-y-2.5 rounded-2xl border border-white/12 bg-[#0a0a0d]/85 p-2.5 shadow-2xl backdrop-blur-xl"
          >
            {/* 第一行：5 档拍摄场景模式切换（端云协同联动 AI 导演） */}
            <div className="space-y-1">
              <div className="flex items-center justify-between px-1 text-[10px]">
                <span className="text-white/55">拍摄场景</span>
                <span className="truncate text-white/75">
                  {activeSceneConfig.label} · {activeSceneConfig.desc}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1 text-[11px]">
                {SCENE_MODES.map((s) => {
                  const active = s.id === sceneMode
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectSceneMode(s.id)}
                      className={`rounded-xl py-1.5 transition active:scale-95 ${
                        active
                          ? 'bg-white font-medium text-[#050507]'
                          : 'bg-white/[0.05] font-light text-white/65 hover:text-white'
                      }`}
                    >
                      {s.shortLabel}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="h-px bg-white/10" />

            <div className="grid grid-cols-4 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={handleCycleGridMode}
                className={`rounded-xl py-2 font-light transition active:scale-95 ${
                  gridMode !== 'off'
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {GRID_MODES.find((m) => m.id === gridMode)?.label || '构图线'}
              </button>

              <button
                type="button"
                onClick={handleToggleLevel}
                className={`rounded-xl py-2 font-light transition active:scale-95 ${
                  levelEnabled
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {levelEnabled ? '水平仪' : '水平 关'}
              </button>

              <button
                type="button"
                onClick={handleCycleAspectMode}
                className={`rounded-xl py-2 tabular-nums font-light transition active:scale-95 ${
                  aspectMode !== 'full'
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {ASPECT_MODES.find((m) => m.id === aspectMode)?.label || '全屏'}
              </button>

              <button
                type="button"
                onClick={handleCycleTimer}
                className={`rounded-xl py-2 tabular-nums font-light transition active:scale-95 ${
                  timerSeconds > 0
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {timerSeconds > 0 ? `定时 ${timerSeconds}s` : '定时 关'}
              </button>

              <button
                type="button"
                onClick={handleToggleVoice}
                className={`rounded-xl py-2 font-light transition active:scale-95 ${
                  voiceEnabled
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {voiceEnabled ? '语音 开' : '语音 关'}
              </button>

              <button
                type="button"
                onClick={handleToggleAutoMode}
                className={`rounded-xl py-2 font-light transition active:scale-95 ${
                  autoMode
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {autoMode ? '自动导' : '手动导'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = saveWatermarkEnabled(!watermarkEnabled)
                  setWatermarkEnabled(next)
                  showToast(next ? '已开启镜语底部参数水印' : '已关闭底部参数水印')
                }}
                className={`rounded-xl py-2 font-light transition active:scale-95 ${
                  watermarkEnabled
                    ? 'bg-white/16 font-medium text-white'
                    : 'bg-white/[0.04] text-white/55'
                }`}
              >
                {watermarkEnabled ? '水印 开' : '水印 关'}
              </button>

              {isFrontCamera || supportsTorch ? (
                <button
                  type="button"
                  onClick={handleToggleFillLight}
                  className={`rounded-xl py-2 font-light transition active:scale-95 ${
                    (isFrontCamera && frontFlashMode !== 'off') || (!isFrontCamera && torchOn)
                      ? 'bg-white/16 font-medium text-white'
                      : 'bg-white/[0.04] text-white/55'
                  }`}
                >
                  {isFrontCamera
                    ? FRONT_FLASH_MODES.find((m) => m.id === frontFlashMode)?.label || '补光'
                    : torchOn
                      ? '补光 开'
                      : '补光 关'}
                </button>
              ) : !isFrontCamera && cameras.length >= 2 ? (
                <button
                  type="button"
                  onClick={handleCameraSwitchClick}
                  disabled={isSwitchingCamera}
                  className="rounded-xl bg-white/[0.06] py-2 font-light text-white/80 transition active:scale-95 disabled:opacity-50"
                >
                  切镜头
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsToolDrawerOpen(false)}
                  className="rounded-xl bg-white/[0.04] py-2 font-light text-white/55 active:scale-95"
                >
                  收起
                </button>
              )}
            </div>
          </div>
        )}

        {/* 仅在主动锁定或调过曝光时浮现极简微标（平时零遮挡） */}
        {(aeAfLocked || Math.abs(exposureBias) >= 0.1) && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            {aeAfLocked && (
              <button
                type="button"
                onClick={() => {
                  unlockAeAf()
                  showToast('已解除 AE/AF 锁定')
                }}
                aria-label="解除 AE/AF 对焦曝光锁定"
                className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#050507] shadow active:scale-90"
              >
                AE/AF 锁定
              </button>
            )}
            {Math.abs(exposureBias) >= 0.1 && (
              <button
                type="button"
                onClick={() => {
                  resetExposure()
                  showToast('曝光已重置为 0.0')
                }}
                aria-label="重置曝光补偿"
                className="rounded-full border border-white/25 bg-black/55 px-2.5 py-0.5 text-[10px] font-medium tabular-nums text-white backdrop-blur-md active:scale-90"
              >
                ☀ {exposureBias > 0 ? `+${exposureBias.toFixed(1)}` : exposureBias.toFixed(1)}
              </button>
            )}
          </div>
        )}

        {/* 端侧零延迟预警（克制纯黑白深色玻璃风） */}
        {!isFrontCamera && isDownwardTiltWarning ? (
          <div className="flex max-w-[90vw] items-center gap-1.5 rounded-full border border-white/20 bg-black/70 px-4 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md">
            <span>机位偏高显腿短 · 放低至腰部仰拍</span>
          </div>
        ) : edgeVisionEnabled && edgeWarning?.text ? (
          <div className="flex max-w-[90vw] items-center gap-1.5 rounded-full border border-white/20 bg-black/70 px-4 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md">
            <span>{edgeWarning.text}</span>
          </div>
        ) : null}

        {/* 精简悬浮指令字幕（默认开语音时隐藏） */}
        {shouldShowCaption && (
          <button
            type="button"
            onClick={handleReplayVoice}
            className="pointer-events-auto flex max-w-[88vw] items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3.5 py-1.5 text-center shadow-lg backdrop-blur-md active:scale-95"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
            <span className="truncate text-xs font-light tracking-wide text-white">
              {analysisResult.hud_text}
            </span>
          </button>
        )}

        {/* 异常提示胶囊 */}
        {analysisError && (
          <div className="pointer-events-auto flex max-w-[90vw] items-center gap-2 rounded-full border border-white/20 bg-black/75 px-3.5 py-1.5 text-xs text-zinc-200 backdrop-blur-md">
            <span>{analysisError.message}</span>
            {analysisError.missingKey && (
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#050507]"
              >
                去配置
              </button>
            )}
          </div>
        )}

        {/* 轻反馈 Toast */}
        {toastMessage && (
          <div className="rounded-full border border-white/15 bg-black/60 px-3.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
            {toastMessage}
          </div>
        )}

        {!toastMessage && !analysisError && gyroPermission === 'denied' && (
          <div className="rounded-full border border-amber-300/30 bg-black/50 px-3 py-1 text-[11px] text-amber-200 backdrop-blur-md">
            陀螺仪权限未开启（可正常手动 AI 诊断与拍照）
          </div>
        )}
      </header>

      {/* 画幅遮罩 + 构图参考线 + 中央 60/120fps 动态水平仪 + 底部 12% 脚底安全线 */}
      <CompositionOverlay
        gridMode={gridMode}
        aspectMode={aspectMode}
        levelEnabled={levelEnabled}
        rollAngleRef={rollAngleRef}
        pitchBeta={pitchBeta}
        lastFrameKB={lastFrameKB}
        edgeStatusLabel={
          !edgeVisionEnabled
            ? ''
            : poseEngineStatus === 'ready'
              ? '端侧骨骼'
              : poseEngineStatus === 'loading'
                ? '端侧加载中'
                : '端侧光影'
        }
      />

      {/* 高质感人像 Pose 柔光剪影 / 导入照片姿势叠层（自动贴合当前画幅，不拍入成片） */}
      <PoseTemplateOverlay
        template={activePoseTemplate}
        mirrored={poseMirrored}
        opacity={poseOpacity}
        scale={poseScale}
        displayMode={poseDisplayMode}
        aspectMode={aspectMode}
      />

      {/* 切回前台若系统限制自动重连，或 vivo/国产浏览器首帧黑屏时，提供一键恢复与诊断卡片 */}
      {(needsManualResume || blackScreenHint) && (
        <div className="fixed inset-0 z-[28] flex flex-col items-center justify-center bg-black/80 px-6 text-center backdrop-blur-sm">
          <p className="mb-2 text-sm font-semibold text-white">
            {blackScreenHint
              ? '未能获取到相机预览画面'
              : '相机在切出浏览器后已由系统暂停'}
          </p>
          {blackScreenHint && (
            <p className="mb-4 max-w-xs text-xs leading-relaxed text-zinc-300">
              部分 vivo / 国产自带浏览器可能拦截视频播放或限制高分辨率流。可先点下方按钮重试，或改用系统 Chrome / Edge 打开并确认相机权限已放行。
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={async () => {
                setBlackScreenHint(false)
                autoFallbackTriedRef.current = false
                const video = videoRef.current
                try {
                  if (video && video.srcObject) {
                    await video.play()
                    if (video.videoWidth > 0 && video.readyState >= 2) {
                      setIsVideoReady(true)
                      setNeedsManualResume(false)
                      return
                    }
                  }
                } catch {
                  // fall through to stream reacquire
                }
                if (onFallbackCameraRef.current) {
                  try {
                    await onFallbackCameraRef.current()
                    return
                  } catch {
                    // fall through
                  }
                }
                attemptCameraResume()
              }}
              className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg active:scale-95"
            >
              点击恢复画面
            </button>
            {blackScreenHint && (
              <button
                type="button"
                onClick={handleToggleFrontBackClick}
                className="rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white active:scale-95"
              >
                切换前置 / 后置试试
              </button>
            )}
          </div>
        </div>
      )}

      {/* 倒计时快门居中大号读秒遮罩 */}
      {countdownLeft !== null && (
        <div
          aria-live="assertive"
          className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center"
        >
          <span
            key={countdownLeft}
            className="text-[108px] font-bold leading-none tabular-nums text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.8)]"
          >
            {countdownLeft}
          </span>
          <span className="mt-2 rounded-full bg-black/50 px-3 py-1 text-xs text-white/85 backdrop-blur-sm">
            再次点击快门可取消
          </span>
        </div>
      )}

      {/* 底部交互条：自定义调色工坊 / 摆姿选择条 / 滤镜选择条 / iPhone 变焦刻度盘（互斥不重叠） */}
      {isFilterStudioOpen ? (
        <FilterStudioSheet
          initialBaseFilter={activeFilter}
          editingCustomFilter={editingCustomFilter}
          nextDefaultIndex={customFilters.length + 1}
          onDraftChange={setStudioDraftFilter}
          onSaveFilter={handleSaveCustomFilter}
          onDeleteFilter={handleDeleteCustomFilter}
          onClose={() => {
            setIsFilterStudioOpen(false)
            setEditingCustomFilter(null)
            setStudioDraftFilter(null)
          }}
        />
      ) : isPosePickerOpen ? (
        <PosePickerBar
          activePoseId={activePoseId}
          customPoses={customPoses}
          mirrored={poseMirrored}
          opacity={poseOpacity}
          scale={poseScale}
          displayMode={poseDisplayMode}
          isExtracting={isExtractingPose}
          onSelectPose={handleSelectPose}
          onImportPhotoFile={handleImportPosePhoto}
          onDeleteCustomPose={handleDeleteCustomPose}
          onToggleMirror={handleTogglePoseMirror}
          onChangeOpacity={handleChangePoseOpacity}
          onChangeScale={handleChangePoseScale}
          onToggleDisplayMode={handleTogglePoseDisplayMode}
          onClose={() => setIsPosePickerOpen(false)}
        />
      ) : isFilterPickerOpen ? (
        <FilterPickerBar
          filters={allFilters}
          activeFilterId={activeFilter.id}
          intensity={filterIntensity}
          onSelectFilter={handleSelectFilter}
          onChangeIntensity={handleChangeFilterIntensity}
          onOpenStudio={handleOpenNewFilterStudio}
          onEditCustomFilter={handleEditCustomFilter}
          onClose={() => setIsFilterPickerOpen(false)}
        />
      ) : (
        <ZoomControl
          zoom={zoom}
          minZoom={minZoom}
          maxZoom={maxZoom}
          presets={zoomPresets}
          isPinching={isPinching}
          isSwitchingLens={isSwitchingCamera}
          activeLensLabel={activeLensLabel}
          onSelectPreset={selectPresetZoom}
          onSlideZoom={setZoomSmooth}
          onDragStateChange={setIsDialDragging}
          leftSlot={
            <button
              type="button"
              onClick={() => {
                setIsToolDrawerOpen(false)
                setIsFilterPickerOpen(false)
                setIsFilterStudioOpen(false)
                setIsPosePickerOpen(true)
              }}
              aria-label="打开人像摆姿引导"
              className={`pointer-events-auto relative flex h-8 items-center gap-1 rounded-full px-3 text-xs tracking-wider transition active:scale-90 ${
                activePoseTemplate
                  ? 'border border-white/35 bg-black/50 font-medium text-white backdrop-blur-md'
                  : 'bg-black/35 font-light text-white/75 backdrop-blur-md hover:text-white'
              }`}
            >
              <span>姿势</span>
              {activePoseTemplate && (
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
              )}
            </button>
          }
          rightSlot={
            <button
              type="button"
              onClick={() => {
                setIsToolDrawerOpen(false)
                setIsPosePickerOpen(false)
                setIsFilterStudioOpen(false)
                setIsFilterPickerOpen(true)
              }}
              aria-label="打开人像滤镜与调色"
              className={`pointer-events-auto relative flex h-8 items-center gap-1 rounded-full px-3 text-xs tracking-wider transition active:scale-90 ${
                activeFilter.id !== 'original'
                  ? 'border border-white/35 bg-black/50 font-medium text-white backdrop-blur-md'
                  : 'bg-black/35 font-light text-white/75 backdrop-blur-md hover:text-white'
              }`}
            >
              <span>滤镜</span>
              {activeFilter.id !== 'original' && (
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
              )}
            </button>
          }
        />
      )}

      {/* 底部哈苏极简三栏操控区：左（圆角相册） / 中（纯白双环快门） / 右（极简圆形 AI 触发键） */}
      <div
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 items-center px-7"
        style={{ paddingBottom: 'max(14px, calc(env(safe-area-inset-bottom) + 6px))' }}
      >
        {/* 左下角：极简圆角相册缩略图 */}
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={() => {
              setIsToolDrawerOpen(false)
              setIsComparisonOpen(true)
            }}
            aria-label="查看相册与拍后换滤镜"
            className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-black/45 shadow-lg backdrop-blur-md transition-transform duration-100 active:scale-90"
          >
            {latestThumbUrl ? (
              <img
                src={latestThumbUrl}
                alt="相册缩略图"
                className="h-full w-full object-cover"
              />
            ) : (
              <svg className="h-4 w-4 text-white/75" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <line x1="12" y1="4" x2="12" y2="20" />
              </svg>
            )}

            <span className="absolute inset-x-0 bottom-0 bg-black/70 py-[1px] text-center text-[9px] font-light tracking-wider text-white/90">
              {capturedPhotos.length > 0
                ? `${capturedPhotos.length}`
                : comparisonRecords.length > 0
                  ? `${comparisonRecords.length}`
                  : '相册'}
            </span>
          </button>
        </div>

        {/* 正下方：极简纯白双环快门（倒计时中变为纯白圆角方块一键取消） */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={handleCapturePhoto}
            disabled={!isVideoReady}
            aria-label={countdownLeft !== null ? '取消倒计时拍照' : '拍照并保存'}
            className={`flex h-[68px] w-[68px] items-center justify-center rounded-full border-2 p-[5px] transition-all duration-200 active:scale-90 disabled:opacity-50 ${
              countdownLeft !== null
                ? 'border-white bg-white/15 shadow-[0_0_24px_rgba(255,255,255,0.45)]'
                : statusInfo.shutterRingClass
            }`}
          >
            {countdownLeft !== null ? (
              <span className="block h-5 w-5 rounded-sm bg-white" />
            ) : (
              <span className="block h-full w-full rounded-full bg-white" />
            )}
          </button>
        </div>

        {/* 右下角：极简圆形 AI 手动诊断键 */}
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => {
              setIsToolDrawerOpen(false)
              runDiagnosis({ isManual: true })
            }}
            disabled={!isVideoReady || isAnalyzing}
            aria-label="立即让 AI 导演诊断当前画面"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 text-xs font-medium tracking-wider text-white shadow-lg backdrop-blur-md transition-transform duration-100 active:scale-90 disabled:opacity-55"
          >
            {isAnalyzing ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white" />
            ) : (
              <span>AI</span>
            )}
          </button>
        </div>
      </div>

      {/* 前置自拍拍照瞬间柔光全屏补光层 */}
      {isFrontScreenFlashing && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[38] bg-[#fffaf0]/95"
        />
      )}

      {/* 快门闪白遮罩 */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-30 bg-white transition-opacity duration-150 ${
          isFlashing ? 'opacity-70' : 'opacity-0'
        }`}
      />

      {/* 模型与相机设置弹窗 */}
      {isSettingsOpen && (
        <SettingsModal
          config={apiConfig}
          captionMode={captionMode}
          gridMode={gridMode}
          levelEnabled={levelEnabled}
          edgeVisionEnabled={edgeVisionEnabled}
          qualityMode={qualityMode}
          watermarkEnabled={watermarkEnabled}
          shutterSoundEnabled={shutterSoundEnabled}
          onSave={handleSaveSettings}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}

      {/* 相册 & 拍后换滤镜 / 拍前拍后对比弹窗 */}
      {isComparisonOpen && (
        <ComparisonModal
          records={comparisonRecords}
          capturedPhotos={capturedPhotos}
          filters={allFilters}
          beforeShot={beforeShot}
          defaultWatermarkEnabled={watermarkEnabled}
          onResetBaseline={handleResetBaseline}
          onDownloadCollage={handleDownloadCollage}
          onDownloadEditedPhoto={handleDownloadEditedPhoto}
          onClose={() => setIsComparisonOpen(false)}
        />
      )}
    </div>
  )
}
