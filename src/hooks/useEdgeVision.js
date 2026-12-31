import { useCallback, useEffect, useRef, useState } from 'react'
import { computeCroppedSourceRect } from '../utils/aspectRatio.js'
import {
  analyzeCanvasLightingAndSharpness,
  computeEdgeScoreCalibration,
  extractPoseMetrics,
  formatEdgeTelemetryForGLM,
  selectEdgeWarning,
} from '../utils/edgeVisionAnalyzer.js'

/**
 * 端侧零延迟视觉预检 Hook（像素光影分析 + 自托管 MediaPipe 33 点人体骨骼懒加载）
 * - 0ms 立即生效像素级光影/逆光/过曝/清晰度预检
 * - 后台异步懒加载同源 /mediapipe/wasm 与 /mediapipe/pose_landmarker_lite.task（走 Cloudflare 强缓存，免 Google CDN）
 * - 450ms 降频推理（~2.2 FPS）防手机发热，打开弹窗/倒计时时自动暂停
 * - 2 帧防抖过滤避免端侧预警闪烁
 */

const EDGE_VISION_STORAGE_KEY = 'ai_photo_coach_edge_vision_enabled_v1'
const INFERENCE_INTERVAL_MS = 450
const CANVAS_MAX_SIDE = 240

let sharedPosePromise = null

export function loadEdgeVisionEnabled() {
  try {
    const saved = window.localStorage.getItem(EDGE_VISION_STORAGE_KEY)
    if (saved === 'false') return false
    if (saved === 'true') return true
  } catch {
    // ignore
  }
  return true
}

export function saveEdgeVisionEnabled(enabled) {
  const next = Boolean(enabled)
  try {
    window.localStorage.setItem(EDGE_VISION_STORAGE_KEY, String(next))
  } catch {
    // ignore
  }
  return next
}

async function getOrCreatePoseLandmarker() {
  if (sharedPosePromise) return sharedPosePromise

  sharedPosePromise = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(
      '@mediapipe/tasks-vision'
    )
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')

    try {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/mediapipe/pose_landmarker_lite.task',
          delegate: 'GPU',
        },
        runningMode: 'IMAGE',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })
    } catch {
      // 部分移动端 WebGL 驱动不兼容 GPU delegate，自动降级为 CPU WASM 推理
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/mediapipe/pose_landmarker_lite.task',
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })
    }
  })().catch((err) => {
    sharedPosePromise = null
    throw err
  })

  return sharedPosePromise
}

export function useEdgeVision({
  enabled,
  paused,
  isFrontCamera = false,
  sceneMode = 'daily',
  videoRef,
  digitalZoomRef,
  aspectModeRef,
  softwareBrightnessRef,
}) {
  // poseEngineStatus: 'idle' | 'loading' | 'ready' | 'fallback'
  const [poseEngineStatus, setPoseEngineStatus] = useState('idle')
  const [edgeWarning, setEdgeWarning] = useState(null)

  const landmarkerRef = useRef(null)
  const canvasRef = useRef(null)
  const latestMetricsRef = useRef({ lighting: null, pose: null, updatedAt: 0 })
  const pendingWarningCodeRef = useRef(null)
  const pendingWarningStreakRef = useRef(0)
  const busyRef = useRef(false)

  // 后台异步懒加载自托管 MediaPipe Pose 模型（不阻塞相机首帧打开）
  useEffect(() => {
    if (!enabled) {
      setEdgeWarning(null)
      return
    }

    let cancelled = false
    if (landmarkerRef.current) {
      setPoseEngineStatus('ready')
      return
    }

    setPoseEngineStatus('loading')
    getOrCreatePoseLandmarker()
      .then((instance) => {
        if (cancelled) return
        landmarkerRef.current = instance
        setPoseEngineStatus('ready')
      })
      .catch(() => {
        if (cancelled) return
        // 模型加载失败时优雅降级：继续保留纯本地像素光影预检
        setPoseEngineStatus('fallback')
      })

    return () => {
      cancelled = true
    }
  }, [enabled])

  // 450ms 降频端侧分析循环（防手机发热，同时保持流畅的端侧预警与端云数据新鲜度）
  useEffect(() => {
    if (!enabled || paused) {
      if (!enabled) setEdgeWarning(null)
      return
    }

    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas')
    }

    const tick = () => {
      if (busyRef.current) return
      const video = videoRef?.current
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        return
      }

      busyRef.current = true
      try {
        const { sx, sy, sw, sh } = computeCroppedSourceRect(
          video.videoWidth,
          video.videoHeight,
          digitalZoomRef?.current ?? 1,
          aspectModeRef?.current ?? 'full',
        )

        const scale = Math.min(1, CANVAS_MAX_SIDE / Math.max(sw, sh))
        const targetW = Math.max(48, Math.round(sw * scale))
        const targetH = Math.max(48, Math.round(sh * scale))

        const canvas = canvasRef.current
        if (canvas.width !== targetW) canvas.width = targetW
        if (canvas.height !== targetH) canvas.height = targetH

        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return

        const brightness = softwareBrightnessRef?.current ?? 1
        if ('filter' in ctx) {
          ctx.filter = brightness !== 1 ? `brightness(${brightness})` : 'none'
        }
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH)
        if ('filter' in ctx) {
          ctx.filter = 'none'
        }

        // 1. 若 MediaPipe 人体骨骼模型已就绪，先定位 33 个人体关键点
        let poseMetrics = null
        if (landmarkerRef.current) {
          try {
            const poseResult = landmarkerRef.current.detect(canvas)
            const firstPose = poseResult?.landmarks?.[0] || null
            poseMetrics = extractPoseMetrics(firstPose)
          } catch {
            poseMetrics = null
          }
        }

        // 2. 基于实测面部区域（或默认主体区）做毫秒级光影、逆光与清晰度分析
        const lightingMetrics = analyzeCanvasLightingAndSharpness(
          ctx,
          targetW,
          targetH,
          poseMetrics?.faceRegion || null,
        )

        latestMetricsRef.current = {
          lighting: lightingMetrics,
          pose: poseMetrics,
          updatedAt: Date.now(),
        }

        // 3. 2 帧稳定性防抖后再展示端侧即时预警，避免画面晃动时文案闪跳
        const candidate = selectEdgeWarning({
          lighting: lightingMetrics,
          pose: poseMetrics,
          isFrontCamera,
          sceneMode,
        })
        const nextCode = candidate?.code || null

        if (nextCode === pendingWarningCodeRef.current) {
          pendingWarningStreakRef.current += 1
        } else {
          pendingWarningCodeRef.current = nextCode
          pendingWarningStreakRef.current = 1
        }

        if (pendingWarningStreakRef.current >= 2) {
          setEdgeWarning((prev) => {
            if ((prev?.code || null) === nextCode) return prev
            return candidate
          })
        }
      } finally {
        busyRef.current = false
      }
    }

    const timerId = window.setInterval(tick, INFERENCE_INTERVAL_MS)
    return () => {
      window.clearInterval(timerId)
    }
  }, [
    enabled,
    paused,
    isFrontCamera,
    sceneMode,
    videoRef,
    digitalZoomRef,
    aspectModeRef,
    softwareBrightnessRef,
  ])

  /**
   * 供 GLM 诊断调用：将最新端侧光影 + 人体关键点 + 陀螺仪 + 拍摄场景拼成结构化端云协同描述
   */
  const buildTelemetryForGLM = useCallback(
    ({
      tiltInfo,
      rollDeg,
      zoom,
      aspectMode,
      poseTemplate = null,
      sceneMode: activeScene = 'daily',
      isFront = false,
    }) => {
      const snap = latestMetricsRef.current
      const isFresh = Date.now() - snap.updatedAt < 4000
      return formatEdgeTelemetryForGLM({
        tiltInfo,
        rollDeg,
        zoom,
        aspectMode,
        lighting: isFresh ? snap.lighting : null,
        pose: isFresh ? snap.pose : null,
        poseTemplate,
        sceneMode: activeScene,
        isFrontCamera: isFront,
      })
    },
    [],
  )

  const getEdgeCalibration = useCallback(
    ({ rollDeg, sceneMode: activeScene = 'daily', isFront = false }) => {
      const snap = latestMetricsRef.current
      const isFresh = Date.now() - snap.updatedAt < 4000
      if (!isFresh) return null
      return computeEdgeScoreCalibration({
        lighting: snap.lighting,
        pose: snap.pose,
        rollDeg,
        isFrontCamera: isFront,
        sceneMode: activeScene,
      })
    },
    [],
  )

  return {
    poseEngineStatus,
    edgeWarning,
    buildTelemetryForGLM,
    getEdgeCalibration,
  }
}
