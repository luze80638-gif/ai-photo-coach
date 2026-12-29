import { computeCroppedSourceRect } from './aspectRatio.js'

/**
 * 高清拍照管线（ImageCapture 原生硬件出图优先 + 1080p Canvas 高清兜底）
 * - 在支持 ImageCapture.takePhoto() 的安卓/鸿蒙浏览器上优先抓硬件高像素原图
 * - 自动按当前 digitalZoom、画幅比例（全屏 / 3:4 / 1:1）与软件曝光亮度精准裁切出图
 * - 任意异常或超时自动无缝回退至 <video> 高清 Canvas 出图，确保快门 100% 稳定
 */

function loadBlobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('无法解码硬件拍照图像'))
    }
    img.src = url
  })
}

function canvasToJpegResult(canvas, quality = 0.95) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve({ blob, dataUrl: null })
          } else {
            resolve({ blob: null, dataUrl: canvas.toDataURL('image/jpeg', quality) })
          }
        },
        'image/jpeg',
        quality,
      )
    } else {
      resolve({ blob: null, dataUrl: canvas.toDataURL('image/jpeg', quality) })
    }
  })
}

async function renderSourceToHighResJpeg(
  source,
  srcW,
  srcH,
  {
    digitalZoom = 1,
    aspectMode = 'full',
    softwareBrightness = 1,
    mirrorHorizontal = false,
    maxLongSide = 3000,
    upscaleToBase = false,
  } = {},
) {
  const { sx, sy, sw, sh } = computeCroppedSourceRect(
    srcW,
    srcH,
    digitalZoom,
    aspectMode,
  )

  const cropLongSide = Math.max(sw, sh)
  let targetLongSide = cropLongSide

  if (upscaleToBase) {
    targetLongSide = Math.max(srcW, srcH)
  }
  if (targetLongSide > maxLongSide) {
    targetLongSide = maxLongSide
  }

  const outScale = targetLongSide / cropLongSide
  const outW = Math.max(1, Math.round(sw * outScale))
  const outH = Math.max(1, Math.round(sh * outScale))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('无法初始化高清画布')
  }

  if (softwareBrightness !== 1 && 'filter' in ctx) {
    ctx.filter = `brightness(${softwareBrightness})`
  }

  if (mirrorHorizontal) {
    ctx.save()
    ctx.translate(outW, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH)
    ctx.restore()
  } else {
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH)
  }

  const { blob, dataUrl } = await canvasToJpegResult(canvas, 0.95)
  return {
    blob,
    dataUrl,
    width: outW,
    height: outH,
  }
}

async function tryHardwareTakePhoto(stream, timeoutMs = 2400) {
  if (typeof window === 'undefined' || typeof window.ImageCapture !== 'function') {
    return null
  }

  const videoTrack = stream?.getVideoTracks?.()?.[0]
  if (!videoTrack || videoTrack.readyState !== 'live') {
    return null
  }

  const imageCapture = new window.ImageCapture(videoTrack)
  if (typeof imageCapture.takePhoto !== 'function') {
    return null
  }

  let timeoutId = null
  try {
    const photoBlob = await Promise.race([
      imageCapture.takePhoto(),
      new Promise((_, reject) => {
        timeoutId = window.setTimeout(
          () => reject(new Error('takePhoto timeout')),
          timeoutMs,
        )
      }),
    ])
    return photoBlob || null
  } catch {
    return null
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId)
  }
}

/**
 * 拍摄高清成片（自动优先硬件 ImageCapture，失败或不支持时回退至视频帧 Canvas）
 */
export async function captureHighResPhoto({
  video,
  stream,
  digitalZoom = 1,
  aspectMode = 'full',
  softwareBrightness = 1,
  mirrorHorizontal = false,
}) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    throw new Error('相机画面准备中，请稍候')
  }

  // 1. 尝试调用原生硬件高像素拍照（安卓 Chrome / 支持 ImageCapture 的鸿蒙浏览器）
  try {
    const hardwareBlob = await tryHardwareTakePhoto(stream)
    if (hardwareBlob) {
      const img = await loadBlobToImage(hardwareBlob)
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        // 判断硬件照片朝向是否与当前取景视频一致，避免个别机型 EXIF 方向倒置
        const videoPortrait = video.videoHeight >= video.videoWidth
        const photoPortrait = img.naturalHeight >= img.naturalWidth
        if (videoPortrait === photoPortrait) {
          const result = await renderSourceToHighResJpeg(
            img,
            img.naturalWidth,
            img.naturalHeight,
            {
              digitalZoom,
              aspectMode,
              softwareBrightness,
              mirrorHorizontal,
              maxLongSide: 3000,
              upscaleToBase: false,
            },
          )
          return { ...result, sourceType: 'hardware' }
        }
      }
    }
  } catch {
    // 静默回退至视频帧高清捕获
  }

  // 2. 高清视频流 Canvas 捕获（1080p 理想流）
  const fallback = await renderSourceToHighResJpeg(
    video,
    video.videoWidth,
    video.videoHeight,
    {
      digitalZoom,
      aspectMode,
      softwareBrightness,
      mirrorHorizontal,
      maxLongSide: 2560,
      upscaleToBase: true,
    },
  )
  return { ...fallback, sourceType: 'video' }
}
