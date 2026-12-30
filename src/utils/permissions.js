import { unlockAudioAndSpeech } from './speech.js'

/**
 * 跨端硬件权限与多镜头调度工具（iOS Safari / Android Chrome / 华为鸿蒙浏览器）
 * 严格遵循 iOS Safari 规范：必须在用户点击事件同步阶段触发权限与音频解锁。
 */

function isIOSDevice() {
  if (typeof navigator === 'undefined') return false
  return (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function isDomesticOemBrowser() {
  if (typeof navigator === 'undefined') return false
  return /VivoBrowser|HeyTapBrowser|OPPO|MiuiBrowser|UCBrowser|Quark|baiduboxapp/i.test(
    navigator.userAgent || '',
  )
}

function stopStreamTracks(stream) {
  if (!stream) return false
  const tracks = stream.getTracks?.() || []
  const hadLive = tracks.some((t) => t.readyState === 'live')
  tracks.forEach((track) => track.stop())
  return hadLive
}

function waitMs(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

/**
 * 安卓/鸿蒙尝试锁死竖屏；跳过部分国产自带浏览器（如 vivo 浏览器）的抢全屏调用，避免与相机渲染层冲突导致黑屏
 */
function tryLockPortraitSafely() {
  try {
    if (typeof document !== 'undefined' && !isIOSDevice() && !isDomesticOemBrowser()) {
      const rootEl = document.documentElement
      const requestFs =
        rootEl.requestFullscreen ||
        rootEl.webkitRequestFullscreen
      if (typeof requestFs === 'function' && !document.fullscreenElement) {
        Promise.resolve(requestFs.call(rootEl))
          .then(() => {
            window.screen?.orientation?.lock?.('portrait')?.catch?.(() => {})
          })
          .catch(() => {
            window.screen?.orientation?.lock?.('portrait')?.catch?.(() => {})
          })
        return
      }
    }

    if (
      typeof window !== 'undefined' &&
      window.screen?.orientation &&
      typeof window.screen.orientation.lock === 'function'
    ) {
      window.screen.orientation.lock('portrait').catch(() => {})
    }
  } catch {
    // 非阻塞：不支持全屏或方向锁定的浏览器自动降级
  }
}

/**
 * 申请陀螺仪 / 运动传感器权限（iOS 13+ Safari 需显式 requestPermission；安卓/鸿蒙默认直接可用）
 * @returns {Promise<'granted' | 'denied' | 'unsupported'>}
 */
async function requestGyroscopePermission() {
  if (typeof window === 'undefined') {
    return 'unsupported'
  }

  const hasOrientationPermission =
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof DeviceOrientationEvent.requestPermission === 'function'

  const hasMotionPermission =
    typeof DeviceMotionEvent !== 'undefined' &&
    typeof DeviceMotionEvent.requestPermission === 'function'

  if (!hasOrientationPermission && !hasMotionPermission) {
    return 'DeviceOrientationEvent' in window ? 'granted' : 'unsupported'
  }

  try {
    const requests = []
    if (hasOrientationPermission) {
      requests.push(DeviceOrientationEvent.requestPermission())
    }
    if (hasMotionPermission) {
      requests.push(DeviceMotionEvent.requestPermission())
    }

    const results = await Promise.all(requests)
    return results.every((res) => res === 'granted') ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}

function mapCameraError(err) {
  if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
    return new Error('摄像头权限被拒绝，请在浏览器设置中允许访问摄像头后重试。')
  }
  if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
    return new Error('未检测到可用摄像头设备，请检查设备硬件或系统权限。')
  }
  if (err?.name === 'NotReadableError' || err?.name === 'TrackStartError') {
    return new Error('摄像头正被其他应用占用，请关闭其他相机程序后重试。')
  }
  return new Error(err?.message || '无法开启摄像头，请检查权限后重试。')
}

/**
 * 申请后置摄像头视频流（首选 1920x1080 高清流，不支持时自动降级 1280x720 / 默认流）
 * @returns {Promise<MediaStream>}
 */
async function requestRearCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      '当前浏览器环境无法调用摄像头，请确认通过 HTTPS 地址访问并使用系统浏览器打开。',
    )
  }

  const primaryConstraints = {
    video: {
      facingMode: 'environment',
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: false,
  }

  try {
    return await navigator.mediaDevices.getUserMedia(primaryConstraints)
  } catch (err) {
    if (err?.name === 'OverconstrainedError') {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
      } catch {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false,
          })
        } catch {
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        }
      }
    }
    throw mapCameraError(err)
  }
}

function classifyCameraLabel(rawLabel, index) {
  const label = (rawLabel || '').trim()
  const lower = label.toLowerCase()
  const isFront = /front|user|前置|facing front|selfie/.test(lower)
  const isBack = /back|rear|environment|后置|facing back/.test(lower)
  const isVirtualMulti = /triple|dual[\s-]?wide|dual\s*camera/.test(lower)
  const isUltraWide = !isVirtualMulti && /ultra[\s-]?wide|0\.5x?|超广角/.test(lower)
  const isTele = !isVirtualMulti && /tele|长焦|periscope|潜望/.test(lower)
  const isMacro = /macro|微距/.test(lower)

  let lensRole = 'unknown'
  let shortName = `镜头 ${index + 1}`

  if (isFront) {
    lensRole = 'front'
    shortName = '前置'
  } else if (isBack || isUltraWide || isTele || isVirtualMulti) {
    if (isUltraWide) {
      lensRole = 'ultraWide'
      shortName = '后置超广角'
    } else if (isTele) {
      lensRole = 'telephoto'
      shortName = '后置长焦'
    } else if (isMacro) {
      lensRole = 'macro'
      shortName = '后置微距'
    } else if (isVirtualMulti) {
      lensRole = 'virtualMulti'
      shortName = '后置主摄'
    } else {
      lensRole = 'main'
      shortName = `后置 ${index + 1}`
    }
  }

  return {
    isFront,
    isBack: isBack || isUltraWide || isTele || isVirtualMulti,
    lensRole,
    shortName,
    rawLabel: label || `Camera ${index + 1}`,
  }
}

/**
 * 枚举可用视频输入设备（优先排列后置镜头，并标注超广角/主摄/长焦角色）
 */
export async function listAvailableCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return []

  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId)

    const enriched = videoInputs.map((d, idx) => ({
      deviceId: d.deviceId,
      ...classifyCameraLabel(d.label, idx),
    }))

    // 若明确识别出后置多摄，优先保留后置镜头，否则保留全部供切换
    const rearOnly = enriched.filter((d) => d.isBack && !d.isFront)
    const list = rearOnly.length >= 2 ? rearOnly : enriched

    return list.map((item, idx) => ({
      ...item,
      shortName:
        item.shortName.startsWith('后置 ') || item.shortName.startsWith('镜头 ')
          ? `${item.isBack ? '后置' : '镜头'} ${idx + 1}`
          : item.shortName,
    }))
  } catch {
    return []
  }
}

/**
 * 从摄像头列表构建后置物理焦段映射表（ultraWide: 0.5x / main: 1x / telephoto: 3x）
 */
export function buildRearLensMap(cameras = [], activeDeviceId = '') {
  const rearList = cameras.filter((c) => c.isBack && !c.isFront)
  if (!rearList.length) {
    return { ultraWide: null, main: null, telephoto: null }
  }

  const ultraWide = rearList.find((c) => c.lensRole === 'ultraWide') || null
  const telephoto = rearList.find((c) => c.lensRole === 'telephoto') || null

  // 主摄优先选择明确的 main / virtualMulti，其次选当前激活的后置非广角/非长焦镜头
  const main =
    rearList.find((c) => c.lensRole === 'main') ||
    rearList.find((c) => c.lensRole === 'virtualMulti') ||
    rearList.find(
      (c) =>
        c.deviceId === activeDeviceId &&
        c.lensRole !== 'ultraWide' &&
        c.lensRole !== 'telephoto' &&
        c.lensRole !== 'macro',
    ) ||
    rearList.find(
      (c) =>
        c.lensRole !== 'ultraWide' &&
        c.lensRole !== 'telephoto' &&
        c.lensRole !== 'macro',
    ) ||
    rearList[0]

  return {
    ultraWide: ultraWide && ultraWide.deviceId !== main?.deviceId ? ultraWide : null,
    main,
    telephoto: telephoto && telephoto.deviceId !== main?.deviceId ? telephoto : null,
  }
}

/**
 * 获取当前激活镜头的原生光学基准倍率（用于精确折算 digitalZoom）
 */
export function getLensBaseZoom(activeDeviceId, rearLensMap) {
  if (!activeDeviceId || !rearLensMap) return 1
  if (rearLensMap.ultraWide?.deviceId === activeDeviceId) return 0.5
  if (rearLensMap.telephoto?.deviceId === activeDeviceId) return 3
  return 1
}

/**
 * 获取当前激活镜头的简短显示名称
 */
export function getLensDisplayTag(activeDeviceId, rearLensMap, cameras = []) {
  const active = cameras.find((c) => c.deviceId === activeDeviceId)
  if (active?.isFront) return '前置'
  if (rearLensMap?.ultraWide?.deviceId === activeDeviceId) return '超广角'
  if (rearLensMap?.telephoto?.deviceId === activeDeviceId) return '长焦'
  if (active?.lensRole === 'macro') return '微距'
  return '主摄'
}

/**
 * 切换到指定摄像头（先释放旧轨，避免安卓/鸿蒙部分机型报摄像头占用错误）
 */
export async function switchCameraByDeviceId(currentStream, deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前环境不支持切换摄像头')
  }

  if (stopStreamTracks(currentStream)) {
    // 给安卓 Camera2 HAL 40ms 释放硬件会话，降低切镜头黑屏或占用报错概率
    await waitMs(40)
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: { exact: deviceId },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    })
  } catch (err) {
    if (err?.name === 'OverconstrainedError') {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
      } catch {
        return await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId } },
          audio: false,
        })
      }
    }
    throw mapCameraError(err)
  }
}

/**
 * 切换到前置或后置摄像头（先释放旧轨，确保安卓/华为鸿蒙切换前后置不报设备占用错误）
 * @param {MediaStream | null} currentStream
 * @param {'environment' | 'user'} targetFacing
 */
export async function requestCameraByFacing(currentStream, targetFacing = 'environment') {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('当前环境不支持切换前后置摄像头')
  }

  if (stopStreamTracks(currentStream)) {
    await waitMs(40)
  }

  const facing = targetFacing === 'user' ? 'user' : 'environment'
  let nextStream = null

  try {
    nextStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: facing,
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    })
  } catch (err) {
    if (err?.name === 'OverconstrainedError') {
      try {
        nextStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: facing,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
      } catch {
        nextStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing },
          audio: false,
        })
      }
    } else {
      throw mapCameraError(err)
    }
  }

  const cameras = await listAvailableCameras()
  const activeDeviceId =
    nextStream.getVideoTracks?.()?.[0]?.getSettings?.()?.deviceId || ''

  return {
    stream: nextStream,
    cameras,
    activeDeviceId,
    facingMode: facing,
  }
}

/**
 * 从后台切回前台或视频轨被系统终止后，重新拉起摄像头流
 * 优先按当前前后置方向与原镜头 deviceId 重连，若设备 ID 失效则自动回退同方向默认镜头
 */
export async function reacquireCameraStream(
  currentStream,
  preferredDeviceId = '',
  preferredFacing = 'environment',
) {
  if (currentStream) {
    currentStream.getTracks().forEach((track) => track.stop())
  }

  if (preferredFacing === 'user') {
    return requestCameraByFacing(null, 'user')
  }

  let nextStream = null
  if (preferredDeviceId) {
    try {
      nextStream = await switchCameraByDeviceId(null, preferredDeviceId)
    } catch {
      nextStream = null
    }
  }

  if (!nextStream) {
    nextStream = await requestRearCamera()
  }

  const cameras = await listAvailableCameras()
  const activeDeviceId =
    nextStream.getVideoTracks?.()?.[0]?.getSettings?.()?.deviceId ||
    preferredDeviceId ||
    cameras[0]?.deviceId ||
    ''

  return {
    stream: nextStream,
    cameras,
    activeDeviceId,
    facingMode: 'environment',
  }
}

/**
 * 最高兼容性降级拉流（专治 vivo / 部分国产安卓浏览器对 1080p 流无画面黑屏）
 * 去除所有分辨率约束，先等待硬件彻底释放后以最简参数重新打开摄像头
 */
export async function requestCompatibleCamera(
  currentStream,
  targetFacing = 'environment',
) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('当前环境不支持调用摄像头')
  }

  if (stopStreamTracks(currentStream)) {
    await waitMs(120)
  }

  const facing = targetFacing === 'user' ? 'user' : 'environment'
  let nextStream = null
  try {
    nextStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing },
      audio: false,
    })
  } catch {
    nextStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    })
  }

  const cameras = await listAvailableCameras()
  const activeDeviceId =
    nextStream.getVideoTracks?.()?.[0]?.getSettings?.()?.deviceId || ''

  return {
    stream: nextStream,
    cameras,
    activeDeviceId,
    facingMode: facing,
  }
}

/**
 * 在用户点击启动按钮时一次性请求并解锁：陀螺仪、语音/音频引擎与后置摄像头，拿流后再安全锁竖屏
 */
export async function requestStage1Permissions() {
  // 1. 必须在用户点击手势的同步阶段立即触发 iOS 陀螺仪权限与语音/音频解锁
  unlockAudioAndSpeech()
  const gyroPromise = requestGyroscopePermission()

  const gyroPermission = await gyroPromise

  // 2. 先申请后置摄像头权限（避免部分 vivo/国产浏览器在权限弹窗前抢全屏导致视频层黑屏）
  const stream = await requestRearCamera()
  tryLockPortraitSafely()

  const cameras = await listAvailableCameras()
  const activeDeviceId =
    stream.getVideoTracks?.()?.[0]?.getSettings?.()?.deviceId ||
    cameras[0]?.deviceId ||
    ''

  return {
    stream,
    gyroPermission,
    cameras,
    activeDeviceId,
  }
}
