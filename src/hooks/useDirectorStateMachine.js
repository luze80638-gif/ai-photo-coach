import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 四态防抖状态机 + 陀螺仪端侧俯拍预警 Hook（Stage 3）
 * 状态流转：
 * MOVING（移动构图中） -> 静止持续 1.0s -> STABILIZING 完成触发 -> ANALYZING（观察中）
 * -> 语音播报及结束后 3.5s -> COOLDOWN（冷却期） -> 回到稳定监测
 */

export const DIRECTOR_STATES = {
  MOVING: 'MOVING',
  STABILIZING: 'STABILIZING',
  ANALYZING: 'ANALYZING',
  COOLDOWN: 'COOLDOWN',
}

const STABILIZE_DURATION_MS = 1000
const COOLDOWN_AFTER_SPEECH_MS = 3500

// 移动判定阈值：倾斜角单次变化 > 1.8° 或 线加速度 > 0.85 m/s² 或 旋转角速度 > 14°/s
const ANGLE_DELTA_THRESHOLD = 1.8
const LINEAR_ACCEL_THRESHOLD = 0.85
const GRAVITY_ACCEL_DELTA_THRESHOLD = 1.25
const ROTATION_RATE_THRESHOLD = 14

function shortestAngleDiff(a, b) {
  let diff = Math.abs(a - b) % 360
  if (diff > 180) diff = 360 - diff
  return diff
}

function buildTiltDescription(beta) {
  if (beta == null || !Number.isFinite(beta)) {
    return '手机竖屏手持取景（未读取到倾角）'
  }
  const rounded = Math.round(beta)
  if (beta >= 15 && beta <= 72) {
    return `手机竖屏握持，前后倾角 beta=${rounded}°，明显向下俯拍（机位偏高）`
  }
  if (beta > 98 && beta <= 140) {
    return `手机竖屏握持，前后倾角 beta=${rounded}°，低机位轻微仰拍`
  }
  return `手机竖屏握持，前后倾角 beta=${rounded}°，接近水平平拍`
}

export function useDirectorStateMachine({
  enabled,
  paused,
  autoEnabled,
  lastResultStatus,
  onAutoTrigger,
}) {
  const [machineState, setMachineState] = useState(DIRECTOR_STATES.MOVING)
  const [pitchBeta, setPitchBeta] = useState(null)
  const [rollAngle, setRollAngle] = useState(null)
  const [hasSensorData, setHasSensorData] = useState(false)
  const [stabilizeProgress, setStabilizeProgress] = useState(0)

  const stateRef = useRef(DIRECTOR_STATES.MOVING)
  const pausedRef = useRef(paused)
  const autoEnabledRef = useRef(autoEnabled)
  const lastResultStatusRef = useRef(lastResultStatus)
  const onAutoTriggerRef = useRef(onAutoTrigger)

  const lastOrientationRef = useRef(null)
  const lastGravityAccelRef = useRef(null)
  const smoothedRollRef = useRef(null)
  const lastRollEmitRef = useRef(0)
  const stillSinceRef = useRef(null)
  const awaitingMovementRef = useRef(false)
  const cooldownTimerRef = useRef(null)
  const isSpeakingRef = useRef(false)
  const betaRef = useRef(null)

  pausedRef.current = paused
  autoEnabledRef.current = autoEnabled
  lastResultStatusRef.current = lastResultStatus
  onAutoTriggerRef.current = onAutoTrigger

  const setStateSynced = useCallback((nextState) => {
    stateRef.current = nextState
    setMachineState(nextState)
  }, [])

  const clearCooldownTimer = useCallback(() => {
    if (cooldownTimerRef.current) {
      window.clearTimeout(cooldownTimerRef.current)
      cooldownTimerRef.current = null
    }
  }, [])

  const markDeviceMoved = useCallback(() => {
    stillSinceRef.current = null
    awaitingMovementRef.current = false
    setStabilizeProgress(0)

    if (
      stateRef.current === DIRECTOR_STATES.STABILIZING ||
      stateRef.current === DIRECTOR_STATES.MOVING
    ) {
      if (stateRef.current !== DIRECTOR_STATES.MOVING) {
        setStateSynced(DIRECTOR_STATES.MOVING)
      }
    }
  }, [setStateSynced])

  // 外部（自动或手动）开始 AI 分析时调用
  const enterAnalyzing = useCallback(() => {
    clearCooldownTimer()
    isSpeakingRef.current = false
    stillSinceRef.current = null
    setStabilizeProgress(0)
    setStateSynced(DIRECTOR_STATES.ANALYZING)
  }, [clearCooldownTimer, setStateSynced])

  // 进入语音播报冷却期
  const enterCooldownSpeaking = useCallback(() => {
    clearCooldownTimer()
    isSpeakingRef.current = true
    stillSinceRef.current = null
    setStabilizeProgress(0)
    setStateSynced(DIRECTOR_STATES.COOLDOWN)
  }, [clearCooldownTimer, setStateSynced])

  // 语音播报结束（或静音跳过播报）后，维持 3.5s 冷却期
  const finishSpeechAndStartCooldown = useCallback(
    (resultStatus) => {
      clearCooldownTimer()
      isSpeakingRef.current = false
      setStateSynced(DIRECTOR_STATES.COOLDOWN)

      cooldownTimerRef.current = window.setTimeout(() => {
        cooldownTimerRef.current = null
        if (stateRef.current !== DIRECTOR_STATES.COOLDOWN) return

        // 如果上一轮已经构图达标（ready_to_shoot），等待用户移动手机后再重新自动触发，避免原地重复播报
        awaitingMovementRef.current = resultStatus === 'ready_to_shoot'
        stillSinceRef.current = awaitingMovementRef.current ? null : Date.now()
        setStabilizeProgress(0)
        setStateSynced(
          awaitingMovementRef.current
            ? DIRECTOR_STATES.MOVING
            : DIRECTOR_STATES.STABILIZING,
        )
      }, COOLDOWN_AFTER_SPEECH_MS)
    },
    [clearCooldownTimer, setStateSynced],
  )

  // 分析出错时短暂冷却后恢复
  const recoverFromError = useCallback(() => {
    clearCooldownTimer()
    isSpeakingRef.current = false
    setStateSynced(DIRECTOR_STATES.COOLDOWN)

    cooldownTimerRef.current = window.setTimeout(() => {
      cooldownTimerRef.current = null
      if (stateRef.current !== DIRECTOR_STATES.COOLDOWN) return
      awaitingMovementRef.current = true
      stillSinceRef.current = null
      setStabilizeProgress(0)
      setStateSynced(DIRECTOR_STATES.MOVING)
    }, 2500)
  }, [clearCooldownTimer, setStateSynced])

  // 监听陀螺仪与加速度计
  useEffect(() => {
    if (!enabled) return

    const handleOrientation = (event) => {
      const { alpha, beta, gamma } = event
      if (beta == null && gamma == null && alpha == null) return

      setHasSensorData(true)

      if (typeof beta === 'number' && Number.isFinite(beta)) {
        betaRef.current = beta
        setPitchBeta(beta)
      }

      const prev = lastOrientationRef.current
      const curr = {
        alpha: typeof alpha === 'number' ? alpha : 0,
        beta: typeof beta === 'number' ? beta : 0,
        gamma: typeof gamma === 'number' ? gamma : 0,
      }
      lastOrientationRef.current = curr

      if (!prev) return

      const dBeta = Math.abs(curr.beta - prev.beta)
      const dGamma = Math.abs(curr.gamma - prev.gamma)
      const dAlpha = shortestAngleDiff(curr.alpha, prev.alpha)

      if (
        dBeta > ANGLE_DELTA_THRESHOLD ||
        dGamma > ANGLE_DELTA_THRESHOLD ||
        dAlpha > ANGLE_DELTA_THRESHOLD * 1.4
      ) {
        markDeviceMoved()
      }
    }

    const handleMotion = (event) => {
      // 1. 基于重力加速度分量计算无万向节死锁的竖屏水平仪横滚角（统一兼容 iOS 与安卓重力轴方向）
      const accG = event.accelerationIncludingGravity
      if (accG && accG.x != null && accG.y != null) {
        const planeMag = Math.hypot(accG.x, accG.y)
        const nowTs = Date.now()

        if (planeMag < 2.2) {
          // 手机平放或垂直对地/对天时隐藏竖屏水平仪
          if (smoothedRollRef.current !== null && nowTs - lastRollEmitRef.current > 80) {
            smoothedRollRef.current = null
            lastRollEmitRef.current = nowTs
            setRollAngle(null)
          }
        } else {
          const gSign = accG.y >= 0 ? 1 : -1
          const nx = accG.x * gSign
          const ny = accG.y * gSign
          const rawRoll = (Math.atan2(nx, ny) * 180) / Math.PI
          const prevRoll = smoothedRollRef.current
          const nextRoll =
            prevRoll == null ? rawRoll : prevRoll * 0.7 + rawRoll * 0.3
          smoothedRollRef.current = nextRoll

          if (nowTs - lastRollEmitRef.current >= 33) {
            lastRollEmitRef.current = nowTs
            setRollAngle(Math.round(nextRoll * 10) / 10)
          }
        }
      }

      const acc = event.acceleration
      const hasLinearAcc =
        acc && (acc.x != null || acc.y != null || acc.z != null)

      if (hasLinearAcc) {
        setHasSensorData(true)
        const magnitude = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0)
        if (magnitude > LINEAR_ACCEL_THRESHOLD) {
          markDeviceMoved()
          return
        }
      } else {
        // 兼容部分安卓/鸿蒙机型 acceleration 为 null，改用含重力加速度差分判断抖动
        if (accG && (accG.x != null || accG.y != null || accG.z != null)) {
          setHasSensorData(true)
          const currG = { x: accG.x || 0, y: accG.y || 0, z: accG.z || 0 }
          const prevG = lastGravityAccelRef.current
          lastGravityAccelRef.current = currG
          if (prevG) {
            const deltaG = Math.hypot(
              currG.x - prevG.x,
              currG.y - prevG.y,
              currG.z - prevG.z,
            )
            if (deltaG > GRAVITY_ACCEL_DELTA_THRESHOLD) {
              markDeviceMoved()
              return
            }
          }
        }
      }

      const rot = event.rotationRate
      if (rot && (rot.alpha != null || rot.beta != null || rot.gamma != null)) {
        setHasSensorData(true)
        const rotSpeed = Math.max(
          Math.abs(rot.alpha || 0),
          Math.abs(rot.beta || 0),
          Math.abs(rot.gamma || 0),
        )
        if (rotSpeed > ROTATION_RATE_THRESHOLD) {
          markDeviceMoved()
        }
      }
    }

    window.addEventListener('deviceorientation', handleOrientation, true)
    window.addEventListener('devicemotion', handleMotion, true)

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true)
      window.removeEventListener('devicemotion', handleMotion, true)
    }
  }, [enabled, markDeviceMoved])

  // 高频轮询稳定计时（100ms 步进），满足 1.0 秒静止自动触发分析
  useEffect(() => {
    if (!enabled) return

    const tick = window.setInterval(() => {
      if (pausedRef.current || !autoEnabledRef.current) {
        stillSinceRef.current = null
        setStabilizeProgress(0)
        return
      }

      if (
        stateRef.current === DIRECTOR_STATES.ANALYZING ||
        stateRef.current === DIRECTOR_STATES.COOLDOWN
      ) {
        return
      }

      // 若上次已达标且用户未移动手机，则保持等待，不重复请求
      if (awaitingMovementRef.current) {
        return
      }

      const now = Date.now()
      if (!stillSinceRef.current) {
        stillSinceRef.current = now
        if (stateRef.current !== DIRECTOR_STATES.STABILIZING) {
          setStateSynced(DIRECTOR_STATES.STABILIZING)
        }
        setStabilizeProgress(0)
        return
      }

      const elapsed = now - stillSinceRef.current
      const progress = Math.min(1, elapsed / STABILIZE_DURATION_MS)
      setStabilizeProgress(progress)

      if (stateRef.current !== DIRECTOR_STATES.STABILIZING) {
        setStateSynced(DIRECTOR_STATES.STABILIZING)
      }

      if (elapsed >= STABILIZE_DURATION_MS) {
        stillSinceRef.current = null
        setStabilizeProgress(1)
        onAutoTriggerRef.current?.()
      }
    }, 100)

    return () => {
      window.clearInterval(tick)
    }
  }, [enabled, setStateSynced])

  useEffect(() => {
    return () => {
      clearCooldownTimer()
    }
  }, [clearCooldownTimer])

  // 端侧俯拍快速预警：竖屏握持且明显向下俯拍（15° <= beta <= 72°）
  const isDownwardTiltWarning =
    pitchBeta !== null && pitchBeta >= 15 && pitchBeta <= 72

  const getTiltInfo = useCallback(() => buildTiltDescription(betaRef.current), [])

  return {
    machineState,
    pitchBeta,
    rollAngle,
    hasSensorData,
    stabilizeProgress,
    isDownwardTiltWarning,
    getTiltInfo,
    enterAnalyzing,
    enterCooldownSpeaking,
    finishSpeechAndStartCooldown,
    recoverFromError,
  }
}
