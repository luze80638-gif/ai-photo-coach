/**
 * 端侧零上传「照片一键提取人像姿势轮廓」引擎（v1.9.0）
 *
 * 核心技术原理（复用已自托管的 MediaPipe pose_landmarker_lite.task，0 KB 额外模型体积）：
 * 1. 对用户导入的参考照片开启 `outputSegmentationMasks: true`，输出像素级人体置信度掩码（0.0~1.0），
 *    100% 剔除树叶、建筑、路人等杂乱背景；
 * 2. 对平滑后的人体概率掩码计算空间梯度，精准提取连续抗锯齿的纯白外轮廓线 + 极淡 6% 磨砂剪影填充；
 * 3. 在人体掩码内部（向内缩边 2px）叠加轻量高斯降噪 Sobel 细节线，保留头发走向、手臂交叉与领口层次；
 * 4. 若参考图未检测到人体（如二次元插画或剪影图），自动优雅降级为居中加权 Sobel 干净线稿 + 半透明叠影模式。
 */

let sharedSegLandmarkerPromise = null

async function getOrCreateSegLandmarker() {
  if (sharedSegLandmarkerPromise) return sharedSegLandmarkerPromise

  sharedSegLandmarkerPromise = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(
      '@mediapipe/tasks-vision'
    )
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')

    try {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/mediapipe/pose_landmarker_lite.task',
          delegate: 'GPU',
        },
        runningMode: 'IMAGE',
        numPoses: 2,
        minPoseDetectionConfidence: 0.35,
        minPosePresenceConfidence: 0.35,
        minTrackingConfidence: 0.35,
        outputSegmentationMasks: true,
      })
    } catch {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/mediapipe/pose_landmarker_lite.task',
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numPoses: 2,
        minPoseDetectionConfidence: 0.35,
        minPosePresenceConfidence: 0.35,
        minTrackingConfidence: 0.35,
        outputSegmentationMasks: true,
      })
    }
  })().catch((err) => {
    sharedSegLandmarkerPromise = null
    throw err
  })

  return sharedSegLandmarkerPromise
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('无法读取该图片，请换一张常见格式照片重试'))
    }
    img.src = objectUrl
  })
}

function resampleMaskBilinear(src, srcW, srcH, dstW, dstH) {
  const dst = new Float32Array(dstW * dstH)
  const scaleX = srcW / dstW
  const scaleY = srcH / dstH

  for (let y = 0; y < dstH; y++) {
    const fy = (y + 0.5) * scaleY - 0.5
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)))
    const y1 = Math.min(srcH - 1, y0 + 1)
    const wy = Math.max(0, Math.min(1, fy - y0))

    for (let x = 0; x < dstW; x++) {
      const fx = (x + 0.5) * scaleX - 0.5
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)))
      const x1 = Math.min(srcW - 1, x0 + 1)
      const wx = Math.max(0, Math.min(1, fx - x0))

      const v00 = src[y0 * srcW + x0]
      const v10 = src[y0 * srcW + x1]
      const v01 = src[y1 * srcW + x0]
      const v11 = src[y1 * srcW + x1]

      const top = v00 + (v10 - v00) * wx
      const bot = v01 + (v11 - v01) * wx
      dst[y * dstW + x] = top + (bot - top) * wy
    }
  }
  return dst
}

function boxBlurFloat32(src, w, h, radius = 1) {
  const tmp = new Float32Array(w * h)
  const dst = new Float32Array(w * h)
  const size = radius * 2 + 1

  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const cx = Math.max(0, Math.min(w - 1, x + k))
        sum += src[row + cx]
      }
      tmp[row + x] = sum / size
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const cy = Math.max(0, Math.min(h - 1, y + k))
        sum += tmp[cy * w + x]
      }
      dst[y * w + x] = sum / size
    }
  }

  return dst
}

function computeSobelMagnitude(rgba, w, h) {
  const gray = new Float32Array(w * h)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]
  }

  // 先做 3x3 轻柔高斯平滑，过滤皮肤毛孔、衣服纹理与墙面噪点
  const smooth = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w
    const r1 = y * w
    const r2 = (y + 1) * w
    for (let x = 1; x < w - 1; x++) {
      smooth[r1 + x] =
        (gray[r0 + x - 1] +
          2 * gray[r0 + x] +
          gray[r0 + x + 1] +
          2 * gray[r1 + x - 1] +
          4 * gray[r1 + x] +
          2 * gray[r1 + x + 1] +
          gray[r2 + x - 1] +
          2 * gray[r2 + x] +
          gray[r2 + x + 1]) /
        16
    }
  }

  const mag = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w
    const r1 = y * w
    const r2 = (y + 1) * w
    for (let x = 1; x < w - 1; x++) {
      const gx =
        -smooth[r0 + x - 1] +
        smooth[r0 + x + 1] -
        2 * smooth[r1 + x - 1] +
        2 * smooth[r1 + x + 1] -
        smooth[r2 + x - 1] +
        smooth[r2 + x + 1]
      const gy =
        -smooth[r0 + x - 1] -
        2 * smooth[r0 + x] -
        smooth[r0 + x + 1] +
        smooth[r2 + x - 1] +
        2 * smooth[r2 + x] +
        smooth[r2 + x + 1]
      mag[r1 + x] = Math.hypot(gx, gy)
    }
  }
  return mag
}

function estimatePercentile(values, percentile, filterMask = null, minMask = 0.5) {
  const hist = new Uint32Array(256)
  let total = 0
  for (let i = 0; i < values.length; i++) {
    if (filterMask && filterMask[i] < minMask) continue
    const bin = Math.min(255, Math.max(0, Math.round(values[i] * 0.5)))
    hist[bin] += 1
    total += 1
  }
  if (total === 0) return 60
  const target = Math.floor(total * percentile)
  let acc = 0
  for (let b = 0; b < 256; b++) {
    acc += hist[b]
    if (acc >= target) return Math.max(18, b * 2)
  }
  return 60
}

/**
 * 从用户上传的参考照片中提取：
 * - `lineartDataUrl`：透明底柔和纯白姿势轮廓线稿 PNG（优先 AI 人像分割去背景）
 * - `ghostDataUrl`：轻量压缩半透明叠影底图 JPEG
 * - `usedAiSegmentation`：是否成功启用 MediaPipe 人像分割去除杂乱背景
 */
export async function extractPoseFromPhotoFile(file) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('请选择图片文件（JPG / PNG / WebP / HEIC）')
  }

  const img = await loadImageFromFile(file)
  const natW = img.naturalWidth
  const natH = img.naturalHeight
  if (!natW || !natH) {
    throw new Error('图片尺寸无效')
  }

  const maxSide = 440
  const scale = Math.min(1, maxSide / Math.max(natW, natH))
  const w = Math.max(64, Math.round(natW * scale))
  const h = Math.max(64, Math.round(natH * scale))

  const workCanvas = document.createElement('canvas')
  workCanvas.width = w
  workCanvas.height = h
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true })
  if (!workCtx) {
    throw new Error('无法初始化图像处理画布')
  }
  workCtx.drawImage(img, 0, 0, w, h)

  // 1. 生成轻量叠影原图（供“半透明原图叠影”模式 1:1 抄光线、角度与道具）
  const ghostDataUrl = workCanvas.toDataURL('image/jpeg', 0.76)

  const srcData = workCtx.getImageData(0, 0, w, h).data
  const sobelMag = computeSobelMagnitude(srcData, w, h)

  // 2. 尝试用已自托管的 MediaPipe PoseLandmarker 提取像素级人体分割掩码（彻底去除杂乱背景）
  let personMask = null
  let eyeLineY = null

  try {
    const landmarker = await getOrCreateSegLandmarker()
    const result = landmarker.detect(workCanvas)

    const firstPose = result?.landmarks?.[0]
    if (firstPose && firstPose[2] && firstPose[5]) {
      const avgEyeY = ((firstPose[2].y + firstPose[5].y) / 2) * h
      if (avgEyeY > h * 0.06 && avgEyeY < h * 0.7) {
        eyeLineY = avgEyeY
      }
    }

    const masks = result?.segmentationMasks || []
    if (masks.length > 0) {
      let merged = null
      try {
        for (const mpMask of masks) {
          const raw = mpMask.getAsFloat32Array()
          const resampled = resampleMaskBilinear(
            raw,
            mpMask.width,
            mpMask.height,
            w,
            h,
          )
          if (!merged) {
            merged = resampled
          } else {
            for (let i = 0; i < merged.length; i++) {
              if (resampled[i] > merged[i]) merged[i] = resampled[i]
            }
          }
        }
      } finally {
        masks.forEach((m) => {
          try {
            m.close()
          } catch {
            // ignore
          }
        })
      }

      if (merged) {
        let fgCount = 0
        for (let i = 0; i < merged.length; i++) {
          if (merged[i] >= 0.45) fgCount += 1
        }
        const coverage = fgCount / (w * h)
        // 至少占画面 3% 才认定检测到有效人像主体
        if (coverage >= 0.03) {
          personMask = boxBlurFloat32(merged, w, h, 2)
        }
      }
    }
  } catch {
    personMask = null
  }

  // 3. 合成透明底纯白柔光姿势轮廓 PNG
  const outCanvas = document.createElement('canvas')
  outCanvas.width = w
  outCanvas.height = h
  const outCtx = outCanvas.getContext('2d')
  if (!outCtx) {
    throw new Error('无法生成姿势线稿画布')
  }

  const outImg = outCtx.createImageData(w, h)
  const dst = outImg.data
  const usedAiSegmentation = Boolean(personMask)

  if (personMask) {
    // AI 去背景精绘模式：连续柔光人体外轮廓 + 6% 极淡磨砂人体剪影 + 内部轻柔结构线
    const innerLow = estimatePercentile(sobelMag, 0.78, personMask, 0.72)
    const innerHigh = Math.max(innerLow + 28, estimatePercentile(sobelMag, 0.94, personMask, 0.72))

    for (let y = 2; y < h - 2; y++) {
      const row = y * w
      for (let x = 2; x < w - 2; x++) {
        const idx = row + x
        const m = personMask[idx]

        // 掩码梯度精准描绘平滑无锯齿的人体外轮廓
        const gx = personMask[idx + 1] - personMask[idx - 1]
        const gy = personMask[idx + w] - personMask[idx - w]
        const contourGrad = Math.hypot(gx, gy)

        // 外轮廓纯白亮度（抗锯齿柔滑过渡）
        const outerAlpha = Math.min(1, Math.max(0, (contourGrad - 0.065) * 4.4))

        // 极淡磨砂剪影填充（帮助快速感知头肩与腿部占比）
        const fillAlpha =
          m > 0.48 ? Math.min(0.08, ((m - 0.48) / 0.25) * 0.08) : 0

        // 人体内部细节线（向内收缩 2px，避免干扰清晰外轮廓）
        let innerAlpha = 0
        if (
          m > 0.78 &&
          personMask[idx - 2] > 0.72 &&
          personMask[idx + 2] > 0.72 &&
          personMask[idx - 2 * w] > 0.72 &&
          personMask[idx + 2 * w] > 0.72
        ) {
          const g = sobelMag[idx]
          if (g > innerLow) {
            const norm = Math.min(1, (g - innerLow) / (innerHigh - innerLow))
            innerAlpha = norm * 0.42
          }
        }

        const finalAlpha = Math.min(0.96, Math.max(outerAlpha * 0.95, fillAlpha + innerAlpha))
        if (finalAlpha > 0.01) {
          const p = idx * 4
          dst[p] = 255
          dst[p + 1] = 255
          dst[p + 2] = 255
          dst[p + 3] = Math.round(finalAlpha * 255)
        }
      }
    }
  } else {
    // 兜底降级模式（无真人主体或端侧模型不可用）：居中加权自适应 Sobel 干净线稿
    const low = estimatePercentile(sobelMag, 0.82)
    const high = Math.max(low + 32, estimatePercentile(sobelMag, 0.96))

    for (let y = 1; y < h - 1; y++) {
      const ny = (y / h - 0.5) * 2
      const row = y * w
      for (let x = 1; x < w - 1; x++) {
        const nx = (x / w - 0.5) * 2
        const distSq = nx * nx * 0.85 + ny * ny * 0.72
        const centerWeight = Math.max(0.32, 1 - distSq * 0.52)

        const g = sobelMag[row + x]
        if (g > low) {
          const norm = Math.min(1, (g - low) / (high - low))
          const alpha = norm * centerWeight * 0.88
          if (alpha > 0.04) {
            const p = (row + x) * 4
            dst[p] = 255
            dst[p + 1] = 255
            dst[p + 2] = 255
            dst[p + 3] = Math.round(alpha * 255)
          }
        }
      }
    }
  }

  outCtx.putImageData(outImg, 0, 0)

  // 若 MediaPipe 精准定位了双眼高度，额外叠加一条极细的柔和眼线微标
  if (eyeLineY != null) {
    outCtx.save()
    outCtx.strokeStyle = 'rgba(253, 224, 71, 0.65)'
    outCtx.lineWidth = 1.2
    outCtx.setLineDash([4, 4])
    outCtx.beginPath()
    outCtx.moveTo(w * 0.28, eyeLineY)
    outCtx.lineTo(w * 0.72, eyeLineY)
    outCtx.stroke()
    outCtx.restore()
  }

  const lineartDataUrl = outCanvas.toDataURL('image/png')

  return {
    lineartDataUrl,
    ghostDataUrl,
    width: w,
    height: h,
    usedAiSegmentation,
  }
}
