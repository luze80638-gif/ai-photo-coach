/**
 * 镜语相机偏好持久化配置（v2.0.0）
 * - 画质 / 分辨率三档：超清原画（4K 优先）/ 标准高清（1080p）/ 流畅省电（720p）
 * - 极简底部参数水印开关（默认关闭）
 * - 前置屏幕柔光补光模式：关 / 拍照瞬闪 / 柔光边框常亮
 */

const QUALITY_STORAGE_KEY = 'jingyu_camera_quality_v1'
const WATERMARK_STORAGE_KEY = 'jingyu_photo_watermark_v1'
const FRONT_FLASH_STORAGE_KEY = 'jingyu_front_flash_mode_v1'
const SHUTTER_SOUND_STORAGE_KEY = 'jingyu_shutter_sound_v1'

export const CAMERA_QUALITY_MODES = [
  {
    id: 'ultra',
    label: '超清原画',
    shortLabel: '4K',
    desc: '优先 4K 与硬件满像素 · 98% 画质',
    idealWidth: 3840,
    idealHeight: 2160,
    jpegQuality: 0.98,
    maxLongSide: 4096,
  },
  {
    id: 'hd',
    label: '标准高清',
    shortLabel: '1080p',
    desc: '1080p 均衡画质与流畅度 · 94% 画质',
    idealWidth: 1920,
    idealHeight: 1080,
    jpegQuality: 0.94,
    maxLongSide: 3000,
  },
  {
    id: 'smooth',
    label: '流畅省电',
    shortLabel: '720p',
    desc: '720p 低温低功耗 · 老机型最稳',
    idealWidth: 1280,
    idealHeight: 720,
    jpegQuality: 0.84,
    maxLongSide: 1920,
  },
]

export const FRONT_FLASH_MODES = [
  { id: 'off', label: '补光 关' },
  { id: 'flash', label: '瞬闪补光' },
  { id: 'ring', label: '柔光常亮' },
]

export function getCameraQualityConfig(qualityId) {
  return (
    CAMERA_QUALITY_MODES.find((m) => m.id === qualityId) ||
    CAMERA_QUALITY_MODES[1]
  )
}

export function loadCameraQuality() {
  try {
    const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY)
    if (CAMERA_QUALITY_MODES.some((m) => m.id === saved)) return saved
  } catch {
    // ignore
  }
  return 'hd'
}

export function saveCameraQuality(id) {
  const valid = CAMERA_QUALITY_MODES.some((m) => m.id === id) ? id : 'hd'
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, valid)
  } catch {
    // ignore
  }
  return valid
}

export function loadWatermarkEnabled() {
  try {
    return window.localStorage.getItem(WATERMARK_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveWatermarkEnabled(enabled) {
  const next = Boolean(enabled)
  try {
    window.localStorage.setItem(WATERMARK_STORAGE_KEY, String(next))
  } catch {
    // ignore
  }
  return next
}

export function loadFrontFlashMode() {
  try {
    const saved = window.localStorage.getItem(FRONT_FLASH_STORAGE_KEY)
    if (FRONT_FLASH_MODES.some((m) => m.id === saved)) return saved
  } catch {
    // ignore
  }
  return 'off'
}

export function saveFrontFlashMode(mode) {
  const valid = FRONT_FLASH_MODES.some((m) => m.id === mode) ? mode : 'off'
  try {
    window.localStorage.setItem(FRONT_FLASH_STORAGE_KEY, valid)
  } catch {
    // ignore
  }
  return valid
}

export function loadShutterSoundEnabled() {
  try {
    const saved = window.localStorage.getItem(SHUTTER_SOUND_STORAGE_KEY)
    if (saved === 'false') return false
    if (saved === 'true') return true
  } catch {
    // ignore
  }
  return true
}

export function saveShutterSoundEnabled(enabled) {
  const next = Boolean(enabled)
  try {
    window.localStorage.setItem(SHUTTER_SOUND_STORAGE_KEY, String(next))
  } catch {
    // ignore
  }
  return next
}
