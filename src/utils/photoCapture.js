import { computeCroppedSourceRect } from './aspectRatio.js'
import {
  applyFilterOverlaysToCanvas,
  buildCssFilterString,
  isFilterActive,
} from '../constants/filters.js'

/**
 * 高清拍照管线（ImageCapture 原生硬件出图优先 + 1080p Canvas 高清兜底 + 无损底片双输出）
 * - 同时生成：① 套用当前滤镜的高清成片（立即下载），② 无滤镜原始底片（用于拍后无损换滤镜）
 * - 若当前为“原图”无滤镜，仅渲染一次复用结果，零额外耗时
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

function drawCroppedSource(ctx, source, sx, sy, sw, sh, outW, outH, mirrorHorizontal) {
  if (mirrorHorizontal) {
    ctx.save()
    ctx.translate(outW, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH)
    ctx.restore()
  } else {
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH)
  }
}

async function renderSourcePairToJpeg(
  source,
  srcW,
  srcH,
  {
    digitalZoom = 1,
    aspectMode = 'full',
    softwareBrightness = 1,
    mirrorHorizontal = false,
    filterDef = null,
    filterIntensity = 1,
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
  let targetLongSide = upscaleToBase ? Math.max(srcW, srcH) : cropLongSide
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

  // 1. 先渲染无滤镜原始底片（保留变焦、画幅、镜像与曝光，不含色彩滤镜，供拍后无损换滤镜）
  if ('filter' in ctx) {
    ctx.filter =
      softwareBrightness !== 1 ? `brightness(${softwareBrightness})` : 'none'
  }
  drawCroppedSource(ctx, source, sx, sy, sw, sh, outW, outH, mirrorHorizontal)
  if ('filter' in ctx) {
    ctx.filter = 'none'
  }

  const rawResult = await canvasToJpegResult(canvas, 0.93)

  // 若未启用色彩滤镜，直接复用原图结果
  if (!isFilterActive(filterDef, filterIntensity)) {
    return {
      blob: rawResult.blob,
      dataUrl: rawResult.dataUrl,
      rawBlob: rawResult.blob,
      rawDataUrl: rawResult.dataUrl,
      width: outW,
      height: outH,
    }
  }

  // 2. 再在同一画布上渲染套用滤镜的高清成片
  ctx.clearRect(0, 0, outW, outH)
  const combinedFilter = buildCssFilterString(
    filterDef,
    filterIntensity,
    softwareBrightness,
  )
  if (combinedFilter !== 'none' && 'filter' in ctx) {
    ctx.filter = combinedFilter
  }
  drawCroppedSource(ctx, source, sx, sy, sw, sh, outW, outH, mirrorHorizontal)
  if ('filter' in ctx) {
    ctx.filter = 'none'
  }
  applyFilterOverlaysToCanvas(ctx, outW, outH, filterDef, filterIntensity)

  const filteredResult = await canvasToJpegResult(canvas, 0.95)
  return {
    blob: filteredResult.blob,
    dataUrl: filteredResult.dataUrl,
    rawBlob: rawResult.blob,
    rawDataUrl: rawResult.dataUrl,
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
 * 拍摄高清成片 + 无损原始底片（自动优先硬件 ImageCapture，失败或不支持时回退至视频帧 Canvas）
 */
export async function captureHighResPhoto({
  video,
  stream,
  digitalZoom = 1,
  aspectMode = 'full',
  softwareBrightness = 1,
  mirrorHorizontal = false,
  filterDef = null,
  filterIntensity = 1,
}) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    throw new Error('相机画面准备中，请稍候')
  }

  try {
    const hardwareBlob = await tryHardwareTakePhoto(stream)
    if (hardwareBlob) {
      const img = await loadBlobToImage(hardwareBlob)
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const videoPortrait = video.videoHeight >= video.videoWidth
        const photoPortrait = img.naturalHeight >= img.naturalWidth
        if (videoPortrait === photoPortrait) {
          const result = await renderSourcePairToJpeg(
            img,
            img.naturalWidth,
            img.naturalHeight,
            {
              digitalZoom,
              aspectMode,
              softwareBrightness,
              mirrorHorizontal,
              filterDef,
              filterIntensity,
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

  const fallback = await renderSourcePairToJpeg(
    video,
    video.videoWidth,
    video.videoHeight,
    {
      digitalZoom,
      aspectMode,
      softwareBrightness,
      mirrorHorizontal,
      filterDef,
      filterIntensity,
      maxLongSide: 2560,
      upscaleToBase: true,
    },
  )
  return { ...fallback, sourceType: 'video' }
}
