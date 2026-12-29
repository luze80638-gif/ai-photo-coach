/**
 * 画幅比例切换（全屏 / 3:4 / 1:1）与倒计时快门（关 / 3s / 5s）配置及裁切计算
 */

const ASPECT_STORAGE_KEY = 'ai_photo_coach_aspect_mode_v1'
const TIMER_STORAGE_KEY = 'ai_photo_coach_timer_sec_v1'

export const ASPECT_MODES = [
  { id: 'full', label: '全屏', ratio: null },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '1:1', label: '1:1', ratio: 1 },
]

export const TIMER_MODES = [
  { value: 0, label: '定时 关', shortLabel: '关' },
  { value: 3, label: '3s', shortLabel: '3s' },
  { value: 5, label: '5s', shortLabel: '5s' },
]

export function loadAspectMode() {
  try {
    const saved = window.localStorage.getItem(ASPECT_STORAGE_KEY)
    if (ASPECT_MODES.some((m) => m.id === saved)) {
      return saved
    }
  } catch {
    // 忽略无痕模式限制
  }
  return 'full'
}

export function saveAspectMode(mode) {
  const valid = ASPECT_MODES.some((m) => m.id === mode) ? mode : 'full'
  try {
    window.localStorage.setItem(ASPECT_STORAGE_KEY, valid)
  } catch {
    // ignore
  }
  return valid
}

export function loadTimerSeconds() {
  try {
    const raw = Number(window.localStorage.getItem(TIMER_STORAGE_KEY))
    if (TIMER_MODES.some((m) => m.value === raw)) {
      return raw
    }
  } catch {
    // ignore
  }
  return 0
}

export function saveTimerSeconds(sec) {
  const num = Number(sec)
  const valid = TIMER_MODES.some((m) => m.value === num) ? num : 0
  try {
    window.localStorage.setItem(TIMER_STORAGE_KEY, String(valid))
  } catch {
    // ignore
  }
  return valid
}

export function getAspectRatioNumber(aspectMode) {
  const found = ASPECT_MODES.find((m) => m.id === aspectMode)
  return found ? found.ratio : null
}

/**
 * 计算目标画幅在当前屏幕视口内居中的精确像素矩形（用于取景器暗边遮罩与构图线贴合）
 */
export function computeViewportAspectFrame(viewportW, viewportH, aspectMode) {
  const ratio = getAspectRatioNumber(aspectMode)
  if (!ratio || !viewportW || !viewportH) {
    return {
      x: 0,
      y: 0,
      width: viewportW || 0,
      height: viewportH || 0,
      isCropped: false,
    }
  }

  const viewportRatio = viewportW / viewportH
  let width = viewportW
  let height = viewportH

  if (viewportRatio > ratio) {
    // 视口偏宽（如电脑屏）：按高度撑满，左右居中加暗边
    height = viewportH
    width = Math.round(viewportH * ratio)
  } else {
    // 视口偏瘦长（如手机竖屏）：按宽度撑满，上下居中加暗边
    width = viewportW
    height = Math.round(viewportW / ratio)
  }

  const x = Math.round((viewportW - width) / 2)
  const y = Math.round((viewportH - height) / 2)

  return {
    x,
    y,
    width,
    height,
    isCropped: x > 1 || y > 1,
  }
}

/**
 * 计算同时应用数字变焦（digitalZoom）与目标画幅（aspectMode）后的视频源居中裁切区域
 */
export function computeCroppedSourceRect(
  videoWidth,
  videoHeight,
  digitalZoom = 1,
  aspectMode = 'full',
) {
  const safeZoom = Math.max(1, Number(digitalZoom) || 1)
  const zw = videoWidth / safeZoom
  const zh = videoHeight / safeZoom
  const zx = (videoWidth - zw) / 2
  const zy = (videoHeight - zh) / 2

  const targetRatio = getAspectRatioNumber(aspectMode)
  if (!targetRatio) {
    return { sx: zx, sy: zy, sw: zw, sh: zh }
  }

  const currentRatio = zw / zh
  let sw = zw
  let sh = zh

  if (currentRatio > targetRatio) {
    // 视频源偏宽，裁左右
    sw = zh * targetRatio
  } else {
    // 视频源偏高，裁上下
    sh = zw / targetRatio
  }

  const sx = zx + (zw - sw) / 2
  const sy = zy + (zh - sh) / 2

  return { sx, sy, sw, sh }
}
