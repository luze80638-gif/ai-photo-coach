import { computeCroppedSourceRect } from './aspectRatio.js'
import { getCameraQualityConfig } from '../constants/cameraPreferences.js'
import {
  applyFilterOverlaysToCanvas,
  buildCssFilterString,
  isFilterActive,
} from '../constants/filters.js'

/**
 * 镜语高清拍照管线（v2.0.0）
 * - 支持三档画质（超清原画 4K 优先 / 标准高清 1080p / 流畅省电 720p）与硬件 ImageCapture 优先出图
 * - 双输出：① 套用当前滤镜（+ 可选徕卡风底部参数水印）的高清成片；② 100% 无水印无滤镜的原始底片供拍后换滤镜
 * - 极简底部参数水印使用「镜语 · Jingyu」斜体 B 透明艺术字（/brand/jingyu-wordmark-dark.png）
 */

let cachedBrandDarkPromise = null

function loadBrandDarkWordmark() {
  if (cachedBrandDarkPromise) return cachedBrandDarkPromise
  cachedBrandDarkPromise = new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = '/brand/jingyu-wordmark-dark.png'
  })
  return cachedBrandDarkPromise
}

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

function canvasToJpegResult(canvas, quality = 0.94) {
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

function formatWatermarkDate() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

/**
 * 在成片底部合成极简徕卡/拍立得风白色参数水印条（原始无损底片不受影响）
 */
async function composeBottomWatermarkCanvas(photoCanvas, watermark = {}) {
  const w = photoCanvas.width
  const h = photoCanvas.height
  const barH = Math.max(96, Math.round(Math.min(w, h) * 0.145))

  const out = document.createElement('canvas')
  out.width = w
  out.height = h + barH
  const ctx = out.getContext('2d')
  if (!ctx) return photoCanvas

  // 1. 照片本体
  ctx.drawImage(photoCanvas, 0, 0)

  // 2. 底部纯白留白条
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, h, w, barH)

  const padX = Math.round(w * 0.045)
  const wordmarkImg = await loadBrandDarkWordmark()

  let dividerX = padX + Math.round(barH * 1.45)

  // 3. 左侧：「镜语 · Jingyu」斜体 B 透明艺术字
  if (wordmarkImg && wordmarkImg.naturalWidth > 0 && wordmarkImg.naturalHeight > 0) {
    const targetH = Math.round(barH * 0.66)
    const targetW = Math.round(
      (targetH * wordmarkImg.naturalWidth) / wordmarkImg.naturalHeight,
    )
    const drawY = h + Math.round((barH - targetH) / 2)
    ctx.drawImage(wordmarkImg, padX, drawY, targetW, targetH)
    dividerX = padX + targetW + Math.round(w * 0.032)
  } else {
    ctx.save()
    ctx.fillStyle = '#18181b'
    ctx.font = `italic 600 ${Math.round(barH * 0.34)}px Georgia, "Songti SC", serif`
    ctx.textBaseline = 'middle'
    ctx.fillText('镜语 Jingyu', padX, h + barH / 2)
    ctx.restore()
  }

  // 4. 极细竖向分割线
  ctx.save()
  ctx.strokeStyle = '#e4e4e7'
  ctx.lineWidth = Math.max(1, Math.round(barH * 0.014))
  ctx.beginPath()
  ctx.moveTo(dividerX, h + Math.round(barH * 0.24))
  ctx.lineTo(dividerX, h + Math.round(barH * 0.76))
  ctx.stroke()
  ctx.restore()

  // 5. 右侧两行极简摄影参数
  const metaX = dividerX + Math.round(w * 0.032)
  const zoomText = `${Number(watermark.zoom || 1).toFixed(1)}×`
  const filterName = watermark.filterName || '原图'
  const line1 = `${zoomText}  ·  ${filterName}  ·  AI LENS DIRECTOR`
  const line2 = `${formatWatermarkDate()}  ·  ${w} × ${h}`

  ctx.save()
  ctx.textBaseline = 'middle'
  const primaryFontPx = Math.max(14, Math.round(barH * 0.175))
  const secondaryFontPx = Math.max(12, Math.round(barH * 0.15))

  ctx.fillStyle = '#27272a'
  ctx.font = `600 ${primaryFontPx}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif`
  ctx.fillText(line1, metaX, h + Math.round(barH * 0.4))

  ctx.fillStyle = '#71717a'
  ctx.font = `400 ${secondaryFontPx}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif`
  ctx.fillText(line2, metaX, h + Math.round(barH * 0.64))
  ctx.restore()

  return out
}

/**
 * 供「拍后换滤镜」导出复用：在任意成片 DataURL 底部合成斜体「镜语」参数水印
 */
export async function applyWatermarkToDataUrl(imageDataUrl, watermark = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = async () => {
      try {
        const base = document.createElement('canvas')
        base.width = img.naturalWidth
        base.height = img.naturalHeight
        const ctx = base.getContext('2d')
        if (!ctx) {
          resolve(imageDataUrl)
          return
        }
        ctx.drawImage(img, 0, 0)
        const stamped = await composeBottomWatermarkCanvas(base, watermark)
        resolve(stamped.toDataURL('image/jpeg', 0.95))
      } catch (err) {
        reject(err)
      }
    }
    img.onerror = () => resolve(imageDataUrl)
    img.src = imageDataUrl
  })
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
    qualityMode = 'hd',
    watermark = null,
    upscaleToBase = false,
  } = {},
) {
  const qCfg = getCameraQualityConfig(qualityMode)
  const { sx, sy, sw, sh } = computeCroppedSourceRect(
    srcW,
    srcH,
    digitalZoom,
    aspectMode,
  )

  const cropLongSide = Math.max(sw, sh)
  let targetLongSide = upscaleToBase ? Math.max(srcW, srcH) : cropLongSide
  if (targetLongSide > qCfg.maxLongSide) {
    targetLongSide = qCfg.maxLongSide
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

  // 1. 先渲染无滤镜无水印原始底片（供拍后无损换滤镜）
  if ('filter' in ctx) {
    ctx.filter =
      softwareBrightness !== 1 ? `brightness(${softwareBrightness})` : 'none'
  }
  drawCroppedSource(ctx, source, sx, sy, sw, sh, outW, outH, mirrorHorizontal)
  if ('filter' in ctx) {
    ctx.filter = 'none'
  }

  const rawQuality = Math.min(0.95, qCfg.jpegQuality)
  const rawResult = await canvasToJpegResult(canvas, rawQuality)

  const hasFilter = isFilterActive(filterDef, filterIntensity)
  const hasWatermark = Boolean(watermark?.enabled)

  // 若无滤镜且无水印，直接复用原图结果（零额外耗时）
  if (!hasFilter && !hasWatermark) {
    return {
      blob: rawResult.blob,
      dataUrl: rawResult.dataUrl,
      rawBlob: rawResult.blob,
      rawDataUrl: rawResult.dataUrl,
      width: outW,
      height: outH,
    }
  }

  // 2. 若启用滤镜，重新绘制带滤镜画面
  if (hasFilter) {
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
  }

  // 3. 若开启极简底部参数水印，在成片底部合成「镜语 · Jingyu」白边水印
  const finalCanvas = hasWatermark
    ? await composeBottomWatermarkCanvas(canvas, watermark)
    : canvas

  const filteredResult = await canvasToJpegResult(finalCanvas, qCfg.jpegQuality)
  return {
    blob: filteredResult.blob,
    dataUrl: filteredResult.dataUrl,
    rawBlob: rawResult.blob,
    rawDataUrl: rawResult.dataUrl,
    width: finalCanvas.width,
    height: finalCanvas.height,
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
 * 拍摄高清成片（支持画质档位 + 可选底部水印）+ 无损原始底片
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
  qualityMode = 'hd',
  watermark = null,
}) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    throw new Error('相机画面准备中，请稍候')
  }

  // 流畅省电档（720p）直接走轻量视频帧出图，其余档位优先原生硬件 ImageCapture 高像素
  if (qualityMode !== 'smooth') {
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
                qualityMode,
                watermark,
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
      qualityMode,
      watermark,
      upscaleToBase: true,
    },
  )
  return { ...fallback, sourceType: 'video' }
}
