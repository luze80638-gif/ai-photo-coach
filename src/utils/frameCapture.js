import { computeCroppedSourceRect } from './aspectRatio.js'

/**
 * 离屏 Canvas 无感抽帧与压缩工具（同步数字变焦 + 画幅比例裁切）
 * 按项目书要求：等比缩放至长边 640px，导出 image/jpeg（质量 0.65，约 30KB~50KB）。
 */

let sharedCanvas = null

function getOffscreenCanvas() {
  if (!sharedCanvas) {
    sharedCanvas = document.createElement('canvas')
  }
  return sharedCanvas
}

/**
 * 计算应用数字缩放与目标画幅后的视频中心裁剪区域
 */
export function getZoomedSourceRect(
  videoWidth,
  videoHeight,
  digitalZoom = 1,
  aspectMode = 'full',
) {
  return computeCroppedSourceRect(videoWidth, videoHeight, digitalZoom, aspectMode)
}

/**
 * 从 <video> 截取压缩帧用于视觉大模型上传（自动同步当前变焦、画幅裁切与软件亮度）
 * @param {HTMLVideoElement} video
 * @param {{ maxSide?: number, quality?: number, digitalZoom?: number, aspectMode?: string, softwareBrightness?: number }} [options]
 * @returns {{ dataUrl: string, width: number, height: number, sizeKB: number }}
 */
export function captureCompressedFrame(
  video,
  {
    maxSide = 640,
    quality = 0.65,
    digitalZoom = 1,
    aspectMode = 'full',
    softwareBrightness = 1,
    mirrorHorizontal = false,
  } = {},
) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    throw new Error('相机画面尚未就绪，请稍后再试')
  }

  const { sx, sy, sw, sh } = getZoomedSourceRect(
    video.videoWidth,
    video.videoHeight,
    digitalZoom,
    aspectMode,
  )

  const longestSide = Math.max(sw, sh)
  const scale = longestSide > maxSide ? maxSide / longestSide : 1

  const targetWidth = Math.max(1, Math.round(sw * scale))
  const targetHeight = Math.max(1, Math.round(sh * scale))

  const canvas = getOffscreenCanvas()
  canvas.width = targetWidth
  canvas.height = targetHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('无法创建图像压缩画布')
  }

  if ('filter' in ctx) {
    ctx.filter =
      softwareBrightness !== 1 ? `brightness(${softwareBrightness})` : 'none'
  }

  if (mirrorHorizontal) {
    ctx.save()
    ctx.translate(targetWidth, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight)
    ctx.restore()
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight)
  }

  if ('filter' in ctx) {
    ctx.filter = 'none'
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality)
  const base64Length = dataUrl.length - 'data:image/jpeg;base64,'.length
  const sizeBytes = Math.round((base64Length * 3) / 4)
  const sizeKB = Math.max(1, Math.round(sizeBytes / 1024))

  return {
    dataUrl,
    width: targetWidth,
    height: targetHeight,
    sizeKB,
  }
}
