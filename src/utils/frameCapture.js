/**
 * 离屏 Canvas 无感抽帧与压缩工具（Stage 2 + 缩放裁剪同步）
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
 * 计算应用数字缩放后的视频中心裁剪区域
 */
export function getZoomedSourceRect(videoWidth, videoHeight, digitalZoom = 1) {
  const safeZoom = Math.max(1, Number(digitalZoom) || 1)
  const sw = videoWidth / safeZoom
  const sh = videoHeight / safeZoom
  const sx = (videoWidth - sw) / 2
  const sy = (videoHeight - sh) / 2
  return { sx, sy, sw, sh }
}

/**
 * 从 <video> 截取压缩帧用于视觉大模型上传（自动同步当前数字变焦裁切）
 * @param {HTMLVideoElement} video
 * @param {{ maxSide?: number, quality?: number, digitalZoom?: number }} [options]
 * @returns {{ dataUrl: string, width: number, height: number, sizeKB: number }}
 */
export function captureCompressedFrame(
  video,
  { maxSide = 640, quality = 0.65, digitalZoom = 1 } = {},
) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    throw new Error('相机画面尚未就绪，请稍后再试')
  }

  const srcWidth = video.videoWidth
  const srcHeight = video.videoHeight
  const longestSide = Math.max(srcWidth, srcHeight)
  const scale = longestSide > maxSide ? maxSide / longestSide : 1

  const targetWidth = Math.max(1, Math.round(srcWidth * scale))
  const targetHeight = Math.max(1, Math.round(srcHeight * scale))

  const canvas = getOffscreenCanvas()
  canvas.width = targetWidth
  canvas.height = targetHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('无法创建图像压缩画布')
  }

  const { sx, sy, sw, sh } = getZoomedSourceRect(srcWidth, srcHeight, digitalZoom)
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight)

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
