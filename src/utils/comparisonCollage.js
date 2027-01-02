import { computeCroppedSourceRect } from './aspectRatio.js'
import {
  applyFilterOverlaysToCanvas,
  buildCssFilterString,
  isFilterActive,
} from '../constants/filters.js'

/**
 * 拍前 / 拍后左右拼接对比图生成工具（Stage 3）
 * 利用离屏 Canvas 将初始画面（调整前）与快门成片（AI 指导后）左右拼接，
 * 输出高清 JPEG DataURL，支持在 iPhone Safari 中长按保存到相册。
 */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('无法加载对比图片'))
    img.src = src
  })
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawCoverImage(ctx, img, dx, dy, dw, dh) {
  const imgRatio = img.naturalWidth / img.naturalHeight
  const boxRatio = dw / dh

  let sx = 0
  let sy = 0
  let sw = img.naturalWidth
  let sh = img.naturalHeight

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio
    sx = (img.naturalWidth - sw) / 2
  } else {
    sh = img.naturalWidth / boxRatio
    sy = (img.naturalHeight - sh) / 2
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)
}

function drawLabelPill(ctx, text, x, y, bgColor, textColor) {
  ctx.save()
  ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'
  const textMetrics = ctx.measureText(text)
  const padX = 20
  const pillW = Math.ceil(textMetrics.width + padX * 2)
  const pillH = 46

  drawRoundedRectPath(ctx, x, y, pillW, pillH, 23)
  ctx.fillStyle = bgColor
  ctx.fill()

  ctx.fillStyle = textColor
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + padX, y + pillH / 2 + 1)
  ctx.restore()
}

/**
 * 截取当前视频帧为快照 DataURL（用于保存“调整前”初始帧与“调整后”成片，支持同步数字变焦、画幅裁切与软件亮度）
 */
export function captureSnapshotDataUrl(
  video,
  {
    maxHeight = 1280,
    quality = 0.9,
    digitalZoom = 1,
    aspectMode = 'full',
    softwareBrightness = 1,
    mirrorHorizontal = false,
    filterDef = null,
    filterIntensity = 1,
  } = {},
) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null
  }

  const { sx, sy, sw, sh } = computeCroppedSourceRect(
    video.videoWidth,
    video.videoHeight,
    digitalZoom,
    aspectMode,
  )

  const scale = sh > maxHeight ? maxHeight / sh : 1
  const w = Math.max(1, Math.round(sw * scale))
  const h = Math.max(1, Math.round(sh * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const combinedFilter = buildCssFilterString(
    filterDef,
    filterIntensity,
    softwareBrightness,
  )
  if (combinedFilter !== 'none' && 'filter' in ctx) {
    ctx.filter = combinedFilter
  }

  if (mirrorHorizontal) {
    ctx.save()
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h)
    ctx.restore()
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h)
  }

  if ('filter' in ctx) {
    ctx.filter = 'none'
  }
  if (isFilterActive(filterDef, filterIntensity)) {
    applyFilterOverlaysToCanvas(ctx, w, h, filterDef, filterIntensity)
  }

  return canvas.toDataURL('image/jpeg', quality)
}

/**
 * 生成左右拼接对比图
 * @param {{ beforeImage: string, beforeScore: number | null, afterImage: string, afterScore: number | null }} params
 * @returns {Promise<string>}
 */
export async function generateComparisonCollage({
  beforeImage,
  beforeScore,
  afterImage,
  afterScore,
}) {
  const [imgBefore, imgAfter] = await Promise.all([
    loadImage(beforeImage),
    loadImage(afterImage),
  ])

  // 统一采用 3:4 竖屏单格比例（左右双格拼接后美观紧凑，适合手机查看与分享）
  const panelW = 540
  const panelH = 720
  const outerPad = 28
  const gap = 18
  const headerH = 74
  const footerH = 54

  const totalW = outerPad * 2 + panelW * 2 + gap
  const totalH = headerH + panelH + footerH

  const canvas = document.createElement('canvas')
  canvas.width = totalW
  canvas.height = totalH

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('无法初始化对比图画布')
  }

  // 背景深色卡片
  ctx.fillStyle = '#09090b'
  ctx.fillRect(0, 0, totalW, totalH)

  // 顶部标题栏
  ctx.fillStyle = '#ffffff'
  ctx.font = '600 30px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText('AI 摄影导演 · 拍前 / 拍后对比', outerPad, headerH / 2 + 2)

  // 若前后均有评分且分数提升，右上角展示提分徽章
  if (beforeScore != null && afterScore != null) {
    const delta = afterScore - beforeScore
    const deltaText = delta >= 0 ? `审美分 +${delta}` : `审美分 ${delta}`
    ctx.save()
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
    const textW = ctx.measureText(deltaText).width
    const badgeW = textW + 32
    const badgeH = 40
    const badgeX = totalW - outerPad - badgeW
    const badgeY = (headerH - badgeH) / 2

    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 20)
    ctx.fillStyle = delta >= 0 ? 'rgba(16, 185, 129, 0.22)' : 'rgba(251, 191, 36, 0.22)'
    ctx.fill()

    ctx.fillStyle = delta >= 0 ? '#6ee7b7' : '#fde68a'
    ctx.textBaseline = 'middle'
    ctx.fillText(deltaText, badgeX + 16, badgeY + badgeH / 2 + 1)
    ctx.restore()
  }

  // 左侧图（调整前）
  const leftX = outerPad
  const imgY = headerH
  ctx.save()
  drawRoundedRectPath(ctx, leftX, imgY, panelW, panelH, 20)
  ctx.clip()
  drawCoverImage(ctx, imgBefore, leftX, imgY, panelW, panelH)
  ctx.restore()

  // 右侧图（AI 指导后）
  const rightX = outerPad + panelW + gap
  ctx.save()
  drawRoundedRectPath(ctx, rightX, imgY, panelW, panelH, 20)
  ctx.clip()
  drawCoverImage(ctx, imgAfter, rightX, imgY, panelW, panelH)
  ctx.restore()

  // 左右角标
  const beforeLabel = beforeScore != null ? `调整前 · ${beforeScore}分` : '调整前'
  const afterLabel = afterScore != null ? `AI 指导后 · ${afterScore}分` : 'AI 指导后'

  drawLabelPill(
    ctx,
    beforeLabel,
    leftX + 20,
    imgY + 20,
    'rgba(0, 0, 0, 0.68)',
    '#f4f4f5',
  )
  drawLabelPill(
    ctx,
    afterLabel,
    rightX + 20,
    imgY + 20,
    'rgba(16, 185, 129, 0.88)',
    '#052e16',
  )

  // 底部水印说明
  ctx.fillStyle = '#a1a1aa'
  ctx.font = '400 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    'AI PHOTO COACH · AI 实时人像摄影导演 · 拍前构图与光影指挥',
    outerPad,
    headerH + panelH + footerH / 2,
  )

  return canvas.toDataURL('image/jpeg', 0.92)
}
