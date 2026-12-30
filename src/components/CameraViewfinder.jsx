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
  loadWatermarkEnabled,
  saveFrontFlashMode,
  saveWatermarkEnabled,
} from '../constants/cameraPreferences.js'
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
  const frontFlashModeRef = useRef('off')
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

  // Stage 2 升级：端侧零延迟视觉预检（像素光影 + 自托管 MediaPipe 33 点人体关键点）
  const { poseEngineStatus, edgeWarning, buildTelemetryForGLM } = useEdgeVision({
    enabled: isVideoReady && edgeVisionEnabled,
    paused:
      isPageHidden ||
      isSettingsOpen ||
      isComparisonOpen ||
      isFilterStudioOpen ||
      countdownLeft !== null ||
      isSwitchingCamera,
    isFrontCamera,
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

        // 2. 调用智谱免费 GLM 视觉模型（端云协同 + 环境感知 + 多轮连贯记忆 + 前置自拍适配）
        const tiltInfo = getTiltInfo()
        const edgeTelemetry = buildTelemetryForGLM({
          tiltInfo,
          rollDeg: rollAngleRef.current,
          zoom,
          aspectMode: aspectModeRef.current,
          poseTemplate: activePoseTemplate,
          isFront: isFrontCameraRef.current,
        })

        const result = await analyzePortraitFrame({
          imageDataUrl: frame.dataUrl,
          apiConfig,
          tiltInfo,
          edgeTelemetry,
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
      buildTelemetryForGLM,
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
    setApiConfig(saved)
    setCaptionMode(savedCaptionMode)
    setGridMode(savedGridMode)
    setLevelEnabled(savedLevel)
    setEdgeVisionEnabled(savedEdgeVision)
    setWatermarkEnabled(savedWatermark)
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

  // 四态防抖状态机 + 诊断结果 -> 顶部胶囊文案与双环快门配色
  const statusInfo = (() => {
    if (isAnalyzing || machineState === DIRECTOR_STATES.ANALYZING) {
      return {
        label: 'AI 导演观察中',
        dotClass: 'bg-sky-400 animate-ping',
        shutterRingClass:
          'border-sky-400 bg-sky-400/15 animate-pulse shadow-[0_0_24px_rgba(56,189,248,0.65)]',
      }
    }

    const resultRingClass =
      analysisResult?.status === 'ready_to_shoot'
        ? 'border-emerald-400 bg-emerald-400/15 shadow-[0_0_24px_rgba(52,211,153,0.65)]'
        : analysisResult?.status === 'needs_adjustment'
          ? 'border-amber-400 bg-amber-400/15 shadow-[0_0_20px_rgba(251,191,36,0.5)]'
          : 'border-white/95 bg-white/10 shadow-[0_2px_16px_rgba(0,0,0,0.45)]'

    if (isSpeaking) {
      return {
        label: '语音指挥中',
        dotClass: 'bg-cyan-400 animate-pulse',
        shutterRingClass: resultRingClass,
      }
    }

    if (machineState === DIRECTOR_STATES.COOLDOWN) {
      return {
        label: '调整冷却期',
        dotClass: 'bg-cyan-300/80',
        shutterRingClass: resultRingClass,
      }
    }

    if (!hasApiAuth) {
      return {
        label: '未配置 API Key',
        dotClass: 'bg-amber-400',
        shutterRingClass: resultRingClass,
      }
    }

    if (!autoMode) {
      return {
        label:
          analysisResult?.status === 'ready_to_shoot'
            ? '构图极佳 · 建议抓拍'
            : '手动模式 · 点击诊断',
        dotClass:
          analysisResult?.status === 'ready_to_shoot'
            ? 'bg-emerald-400'
            : 'bg-white/75',
        shutterRingClass: resultRingClass,
      }
    }

    if (machineState === DIRECTOR_STATES.STABILIZING) {
      return {
        label: '画面稳定中...',
        dotClass: 'bg-sky-300 animate-pulse',
        shutterRingClass: resultRingClass,
      }
    }

    if (analysisResult?.status === 'ready_to_shoot') {
      return {
        label: '构图极佳 · 建议抓拍',
        dotClass: 'bg-emerald-400',
        shutterRingClass: resultRingClass,
      }
    }

    return {
      label: '移动构图中',
      dotClass: 'bg-white/70',
      shutterRingClass: resultRingClass,
    }
  })()

  const scoreBadgeClass = (() => {
    if (analysisResult == null) return 'text-white/75'
    if (analysisResult.score >= 80) return 'text-emerald-300'
    if (analysisResult.score >= 60) return 'text-amber-300'
    return 'text-rose-300'
  })()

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
            {/* 黄色对焦主框 */}
            <div
              className={`relative h-[72px] w-[72px] rounded-sm border-[1.8px] transition-opacity duration-300 ${
                focusIndicator.locked
                  ? 'border-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.45)]'
                  : 'border-amber-200/90'
              }`}
            >
              <span className="absolute left-1/2 top-0 h-2 w-[1.5px] -translate-x-1/2 bg-amber-300" />
              <span className="absolute bottom-0 left-1/2 h-2 w-[1.5px] -translate-x-1/2 bg-amber-300" />
              <span className="absolute left-0 top-1/2 h-[1.5px] w-2 -translate-y-1/2 bg-amber-300" />
              <span className="absolute right-0 top-1/2 h-[1.5px] w-2 -translate-y-1/2 bg-amber-300" />
            </div>

            {/* 侧边小太阳曝光滑轨（靠近屏幕右边缘时自动翻到左侧） */}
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
              <div className="relative h-24 w-[2px] rounded-full bg-amber-300/45">
                {/* 小太阳图标滑块 */}
                <div
                  className="absolute left-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.65)] backdrop-blur-sm"
                  style={{ top: `${sunTopPct}%` }}
                >
                  <svg
                    className="h-4 w-4"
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
                <span className="mt-1.5 whitespace-nowrap rounded-full bg-black/65 px-1.5 py-[1px] text-[10px] font-semibold tabular-nums text-amber-200">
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

      {/* 顶部 HUD 栏 + 端侧俯拍预警 + 悬浮指令胶囊 */}
      <header
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center gap-2 px-4"
        style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}
      >
        {/* 顶部三栏：左（语音开关 + 自动/手动） / 中（四态状态胶囊） / 右（审美评分 + 设置） */}
        <div className="flex w-full items-center justify-between gap-2">
          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleVoice}
              aria-label={voiceEnabled ? '关闭语音播报' : '开启语音播报'}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md active:scale-90"
            >
              {voiceEnabled ? (
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              ) : (
                <svg className="h-4 w-4 text-zinc-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleAutoMode}
              aria-label={autoMode ? '切换为手动诊断' : '开启自动防抖诊断'}
              className={`flex h-9 items-center rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md active:scale-90 ${
                autoMode
                  ? 'border-sky-400/40 bg-sky-500/20 text-sky-200'
                  : 'border-white/15 bg-black/45 text-zinc-300'
              }`}
            >
              {autoMode ? '自动' : '手动'}
            </button>

            <button
              type="button"
              onClick={handleCycleGridMode}
              aria-label="切换构图参考线"
              title={`当前构图线：${GRID_MODES.find((m) => m.id === gridMode)?.label || ''}`}
              className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md active:scale-90 ${
                gridMode === 'off'
                  ? 'border-white/15 bg-black/45 text-zinc-400'
                  : 'border-white/25 bg-black/45 text-white'
              }`}
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="9" y1="3" x2="9" y2="21" />
                <line x1="15" y1="3" x2="15" y2="21" />
                <line x1="3" y1="9" x2="21" y2="9" />
                <line x1="3" y1="15" x2="21" y2="15" />
              </svg>
            </button>
          </div>

          {/* 中间：状态指示胶囊（点击可重播上一句 AI 语音；稳定读秒时底部附带细进度条） */}
          <button
            type="button"
            onClick={handleReplayVoice}
            disabled={!analysisResult?.voice_script}
            title={analysisResult?.voice_script ? '点击重播上一句语音指挥' : undefined}
            className="pointer-events-auto relative flex min-w-0 items-center gap-2 overflow-hidden rounded-full border border-white/15 bg-black/45 px-3.5 py-1.5 backdrop-blur-md active:scale-95 disabled:active:scale-100"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${statusInfo.dotClass}`} />
            <span className="truncate text-xs font-medium text-white/95">
              {statusInfo.label}
            </span>
            {autoMode &&
              machineState === DIRECTOR_STATES.STABILIZING &&
              stabilizeProgress > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 h-[2px] bg-sky-400 transition-[width] duration-100"
                  style={{ width: `${Math.round(stabilizeProgress * 100)}%` }}
                />
              )}
          </button>

          {/* 右侧：实时审美评分 + 前后置翻转摄像头 + 后置多镜头切换 + API 设置 */}
          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            <div className="flex h-9 items-center rounded-full border border-white/15 bg-black/45 px-2.5 backdrop-blur-md">
              <span className={`text-xs font-semibold tabular-nums ${scoreBadgeClass}`}>
                {analysisResult != null ? `${analysisResult.score} 分` : '-- 分'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleFrontBackClick}
              disabled={isSwitchingCamera}
              aria-label={isFrontCamera ? '切换至后置摄像头' : '切换至前置摄像头'}
              title={isFrontCamera ? '当前前置，点此切后置' : '当前后置，点此切前置自拍'}
              className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md active:scale-90 disabled:opacity-50 ${
                isFrontCamera
                  ? 'border-sky-400/55 bg-sky-500/25 text-sky-200'
                  : 'border-white/15 bg-black/45 text-white'
              }`}
            >
              <svg
                className={`h-4 w-4 ${isSwitchingCamera ? 'animate-spin' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
                <path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5" />
                <circle cx="12" cy="12" r="3" />
                <path d="m18 22-3-3 3-3" />
                <path d="m6 2 3 3-3 3" />
              </svg>
            </button>

            {!isFrontCamera && cameras.length >= 2 && (
              <button
                type="button"
                onClick={handleCameraSwitchClick}
                disabled={isSwitchingCamera}
                aria-label="切换后置多镜头"
                title={`当前：${cameras.find((c) => c.deviceId === activeDeviceId)?.shortName || '默认镜头'}`}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md active:scale-90 disabled:opacity-50"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="8" />
                  <circle cx="12" cy="12" r="3" />
                  <line x1="12" y1="2" x2="12" y2="4" />
                  <line x1="12" y1="20" x2="12" y2="22" />
                </svg>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="打开模型设置"
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md active:scale-90"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              {!hasApiAuth && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400" />
              )}
            </button>
          </div>
        </div>

        {/* 次级轻工具行（左上角）：水平仪 + 画幅比例 + 倒计时快门，紧凑不挤压主栏 */}
        <div className="flex w-full flex-wrap items-center justify-start gap-1.5">
          <button
            type="button"
            onClick={handleToggleLevel}
            aria-label={levelEnabled ? '关闭水平仪' : '开启水平仪'}
            className={`pointer-events-auto flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md transition active:scale-90 ${
              levelEnabled
                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-black/45 text-zinc-400'
            }`}
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <line x1="2" y1="12" x2="6" y2="12" />
              <line x1="9" y1="12" x2="15" y2="12" />
              <line x1="18" y1="12" x2="22" y2="12" />
            </svg>
            <span>{levelEnabled ? '水平仪' : '水平仪 关'}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleAspectMode}
            aria-label="切换画幅比例"
            className={`pointer-events-auto flex h-7 items-center rounded-full border px-2.5 text-[11px] font-medium tabular-nums backdrop-blur-md transition active:scale-90 ${
              aspectMode !== 'full'
                ? 'border-amber-300/50 bg-amber-400/20 text-amber-200'
                : 'border-white/15 bg-black/45 text-white/85'
            }`}
          >
            <span>{ASPECT_MODES.find((m) => m.id === aspectMode)?.label || '全屏'}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleTimer}
            aria-label="切换倒计时快门"
            className={`pointer-events-auto flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium tabular-nums backdrop-blur-md transition active:scale-90 ${
              timerSeconds > 0
                ? 'border-amber-300/50 bg-amber-400/20 text-amber-200'
                : 'border-white/15 bg-black/45 text-zinc-300'
            }`}
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="13" r="8" />
              <polyline points="12 9 12 13 14.5 14.5" />
              <line x1="9" y1="2" x2="15" y2="2" />
            </svg>
            <span>{timerSeconds > 0 ? `${timerSeconds}s` : '定时'}</span>
          </button>

          {(isFrontCamera || supportsTorch) && (
            <button
              type="button"
              onClick={handleToggleFillLight}
              aria-label={isFrontCamera ? '切换前置屏幕柔光补光' : '开关后置 LED 补光灯'}
              className={`pointer-events-auto flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md transition active:scale-90 ${
                (isFrontCamera && frontFlashMode !== 'off') || (!isFrontCamera && torchOn)
                  ? 'border-amber-300/60 bg-amber-400/25 text-amber-200'
                  : 'border-white/15 bg-black/45 text-zinc-300'
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
              <span>
                {isFrontCamera
                  ? FRONT_FLASH_MODES.find((m) => m.id === frontFlashMode)?.label || '补光'
                  : torchOn
                    ? '补光 开'
                    : '补光'}
              </span>
            </button>
          )}

          {aeAfLocked && (
            <button
              type="button"
              onClick={() => {
                unlockAeAf()
                showToast('已解除 AE/AF 锁定')
              }}
              aria-label="解除 AE/AF 对焦曝光锁定"
              className="pointer-events-auto flex h-7 items-center gap-1 rounded-full border border-amber-300 bg-amber-400/90 px-2.5 text-[11px] font-semibold text-zinc-950 shadow-sm active:scale-90"
            >
              <span>AE/AF 锁定</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setIsFilterPickerOpen(false)
              setIsFilterStudioOpen(false)
              setIsPosePickerOpen((prev) => !prev)
            }}
            aria-label="选择人像 Pose 摆姿线框模板"
            className={`pointer-events-auto flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md transition active:scale-90 ${
              activePoseTemplate || isPosePickerOpen
                ? 'border-amber-300/55 bg-amber-400/20 text-amber-200'
                : 'border-white/15 bg-black/45 text-zinc-300'
            }`}
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="5" r="2.5" />
              <path d="M12 8v5" />
              <path d="M8.5 11l3.5-1.5 3.5 1.5" />
              <path d="M12 13l-2.5 7" />
              <path d="M12 13l3 7" />
            </svg>
            <span>{activePoseTemplate ? activePoseTemplate.name : '姿势'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPosePickerOpen(false)
              setIsFilterStudioOpen(false)
              setIsFilterPickerOpen((prev) => !prev)
            }}
            aria-label="选择人像滤镜或自定义调色"
            className={`pointer-events-auto flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md transition active:scale-90 ${
              activeFilter.id !== 'original' || isFilterPickerOpen || isFilterStudioOpen
                ? 'border-amber-300/55 bg-amber-400/20 text-amber-200'
                : 'border-white/15 bg-black/45 text-zinc-300'
            }`}
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="9.5" cy="9.5" r="5" />
              <circle cx="15" cy="14.5" r="5" />
            </svg>
            <span>
              {activeFilter.id !== 'original' ? activeFilter.name : '滤镜'}
            </span>
          </button>

          {Math.abs(exposureBias) >= 0.1 && (
            <button
              type="button"
              onClick={() => {
                resetExposure()
                showToast('曝光已重置为 0.0')
              }}
              aria-label="重置曝光补偿"
              className="pointer-events-auto flex h-7 items-center gap-1 rounded-full border border-amber-300/55 bg-amber-400/20 px-2.5 text-[11px] font-semibold tabular-nums text-amber-200 backdrop-blur-md active:scale-90"
            >
              <span>☀</span>
              <span>
                {exposureBias > 0 ? `+${exposureBias.toFixed(1)}` : exposureBias.toFixed(1)}
              </span>
            </button>
          )}
        </div>

        {/* 端侧零延迟预警（前置自拍时不提示后置专属的死亡俯拍；优先俯拍，其次端侧切脚/逆光/头顶预警） */}
        {!isFrontCamera && isDownwardTiltWarning ? (
          <div className="flex max-w-[92vw] items-center gap-1.5 rounded-2xl border border-amber-400/50 bg-amber-950/75 px-4 py-2 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md">
            <span>📐 机位太高显腿短，放低至腰部仰拍</span>
          </div>
        ) : edgeVisionEnabled && edgeWarning?.text ? (
          <div className="flex max-w-[92vw] items-center gap-1.5 rounded-2xl border border-amber-400/45 bg-amber-950/70 px-4 py-2 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md">
            <span>{edgeWarning.text}</span>
          </div>
        ) : null}

        {/* 精简悬浮指令字幕（默认开启语音时隐藏，仅在静音/缺少语音包或用户设为始终显示时出现） */}
        {shouldShowCaption && (
          <button
            type="button"
            onClick={handleReplayVoice}
            className="pointer-events-auto flex max-w-[88vw] items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-center shadow-lg backdrop-blur-md active:scale-95"
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                analysisResult.status === 'ready_to_shoot'
                  ? 'bg-emerald-400'
                  : 'bg-amber-400'
              }`}
            />
            <span className="truncate text-xs font-medium tracking-wide text-white">
              {analysisResult.hud_text}
            </span>
          </button>
        )}

        {/* 异常提示胶囊 */}
        {analysisError && (
          <div className="pointer-events-auto flex max-w-[92vw] items-center gap-2 rounded-2xl border border-rose-400/35 bg-rose-950/75 px-3.5 py-2 text-xs text-rose-100 backdrop-blur-md">
            <span>{analysisError.message}</span>
            {analysisError.missingKey && (
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-zinc-950"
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
        />
      )}

      {/* 底部操作区：左（对比相册缩略图） / 中（双环状态快门） / 右（手动 AI 诊断） */}
      <div
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 items-center px-6"
        style={{ paddingBottom: 'max(14px, calc(env(safe-area-inset-bottom) + 6px))' }}
      >
        {/* 左下角：对比相册缩略图按钮 */}
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={() => setIsComparisonOpen(true)}
            aria-label="查看拍前拍后对比相册"
            className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-white/30 bg-black/55 shadow-lg backdrop-blur-md transition-transform duration-100 active:scale-90"
          >
            {latestThumbUrl ? (
              <img
                src={latestThumbUrl}
                alt="对比相册缩略图"
                className="h-full w-full object-cover"
              />
            ) : (
              <svg className="h-5 w-5 text-white/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <line x1="12" y1="4" x2="12" y2="20" />
              </svg>
            )}

            <span className="absolute inset-x-0 bottom-0 bg-black/65 py-[1px] text-center text-[9px] font-medium text-white">
              {capturedPhotos.length > 0
                ? `相册 ${capturedPhotos.length}`
                : comparisonRecords.length > 0
                  ? `对比 ${comparisonRecords.length}`
                  : '相册'}
            </span>
          </button>
        </div>

        {/* 正下方：双环状态快门按钮（倒计时中变为红色方块一键取消） */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={handleCapturePhoto}
            disabled={!isVideoReady}
            aria-label={countdownLeft !== null ? '取消倒计时拍照' : '拍照并保存'}
            className={`flex h-[68px] w-[68px] items-center justify-center rounded-full border-[3.5px] p-[5px] transition-all duration-200 active:scale-90 disabled:opacity-50 ${
              countdownLeft !== null
                ? 'border-rose-400 bg-rose-500/20 shadow-[0_0_24px_rgba(251,113,133,0.6)]'
                : statusInfo.shutterRingClass
            }`}
          >
            {countdownLeft !== null ? (
              <span className="block h-6 w-6 rounded-md bg-rose-400" />
            ) : (
              <span className="block h-full w-full rounded-full bg-white" />
            )}
          </button>
        </div>

        {/* 右下角：手动 AI 诊断按钮（可跳过防抖/冷却等待立即分析） */}
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => runDiagnosis({ isManual: true })}
            disabled={!isVideoReady || isAnalyzing}
            aria-label="跳过等待立即让 AI 导演诊断当前画面"
            className="flex h-12 items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-4 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-transform duration-100 active:scale-90 disabled:opacity-60"
          >
            {isAnalyzing ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-sky-300" />
                <span>观察中</span>
              </>
            ) : (
              <>
                <svg className="h-4 w-4 text-sky-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                </svg>
                <span>AI 诊断</span>
              </>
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
          onResetBaseline={handleResetBaseline}
          onDownloadCollage={handleDownloadCollage}
          onDownloadEditedPhoto={handleDownloadEditedPhoto}
          onClose={() => setIsComparisonOpen(false)}
        />
      )}
    </div>
  )
}
