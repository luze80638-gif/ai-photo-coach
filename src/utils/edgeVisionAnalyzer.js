import { ASPECT_MODES } from './aspectRatio.js'
import { getSceneModeById } from '../constants/sceneModes.js'

/**
 * 端侧零延迟视觉分析算法（像素光影/逆光/清晰度 + MediaPipe 33 点人体骨骼解析）
 * 完全运行在手机浏览器本地，毫秒级计算量化指标并格式化为端云协同数据包喂给 GLM 大模型。
 */

/**
 * 像素级光影、逆光与拉普拉斯清晰度分析（在低分辨率 Canvas 上运行，耗时 < 2ms）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {{ x: number, y: number, w: number, h: number } | null} [faceRegion]
 */
export function analyzeCanvasLightingAndSharpness(ctx, width, height, faceRegion = null) {
  if (!ctx || !width || !height) return null

  const imageData = ctx.getImageData(0, 0, width, height)
  const data = imageData.data
  const totalPixels = width * height
  if (!totalPixels) return null

  // 灰度亮度缓冲（供拉普拉斯清晰度估算）
  const lumaGrid = new Float32Array(totalPixels)

  // 主体/面部区域：优先使用 MediaPipe 实测面部框，否则取经典人像中上主体区
  const sx0 = Math.floor((faceRegion ? faceRegion.x : 0.28) * width)
  const sx1 = Math.ceil((faceRegion ? faceRegion.x + faceRegion.w : 0.72) * width)
  const sy0 = Math.floor((faceRegion ? faceRegion.y : 0.18) * height)
  const sy1 = Math.ceil((faceRegion ? faceRegion.y + faceRegion.h : 0.65) * height)

  let sumAll = 0
  let sumSubject = 0
  let countSubject = 0
  let sumBg = 0
  let countBg = 0
  let highlightCount = 0
  let shadowCount = 0

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width
    const isTopBgBand = y < height * 0.25

    for (let x = 0; x < width; x += 1) {
      const idx = rowOffset + x
      const p = idx * 4
      // BT.601 标准感知亮度 Y（0~255）
      const luma = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
      lumaGrid[idx] = luma
      sumAll += luma

      if (luma >= 242) highlightCount += 1
      else if (luma <= 24) shadowCount += 1

      const inSubject = x >= sx0 && x <= sx1 && y >= sy0 && y <= sy1
      if (inSubject) {
        sumSubject += luma
        countSubject += 1
      } else if (isTopBgBand || x < width * 0.18 || x > width * 0.82) {
        sumBg += luma
        countBg += 1
      }
    }
  }

  // 拉普拉斯梯度方差估算主体中心区域清晰度（步长 2 采样极速计算）
  let lapSum = 0
  let lapSqSum = 0
  let lapCount = 0
  const lx0 = Math.max(1, Math.floor(width * 0.15))
  const lx1 = Math.min(width - 2, Math.floor(width * 0.85))
  const ly0 = Math.max(1, Math.floor(height * 0.15))
  const ly1 = Math.min(height - 2, Math.floor(height * 0.85))

  for (let y = ly0; y < ly1; y += 2) {
    const row = y * width
    for (let x = lx0; x < lx1; x += 2) {
      const center = lumaGrid[row + x]
      const lap =
        lumaGrid[row + x - 1] +
        lumaGrid[row + x + 1] +
        lumaGrid[row - width + x] +
        lumaGrid[row + width + x] -
        4 * center
      lapSum += lap
      lapSqSum += lap * lap
      lapCount += 1
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0
  const lapVar =
    lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0
  const sharpnessScore = Math.round(Math.sqrt(lapVar))

  const avgLuma = Math.round(sumAll / totalPixels)
  const subjectLuma =
    countSubject > 0 ? Math.round(sumSubject / countSubject) : avgLuma
  const bgLuma = countBg > 0 ? Math.round(sumBg / countBg) : avgLuma
  const backlightDiff = bgLuma - subjectLuma
  const highlightClipPct = Math.round((highlightCount / totalPixels) * 100)
  const shadowClipPct = Math.round((shadowCount / totalPixels) * 100)

  const isBacklit = backlightDiff >= 48 && subjectLuma <= 108 && bgLuma >= 135
  const isOverexposed = highlightClipPct >= 28 || avgLuma >= 218
  const isTooDark = avgLuma <= 44 && !isBacklit
  const isBlurry = sharpnessScore < 10

  return {
    avgLuma,
    subjectLuma,
    bgLuma,
    backlightDiff,
    highlightClipPct,
    shadowClipPct,
    sharpnessScore,
    isBacklit,
    isOverexposed,
    isTooDark,
    isBlurry,
    usedFaceRegion: Boolean(faceRegion),
  }
}

function isVisible(lm, minVis = 0.45) {
  return Boolean(
    lm &&
      Number.isFinite(lm.x) &&
      Number.isFinite(lm.y) &&
      (lm.visibility === undefined || lm.visibility >= minVis),
  )
}

/**
 * 解析 MediaPipe Pose Landmarker 输出的 33 个人体归一化关键点
 */
export function extractPoseMetrics(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 25) {
    return { hasPerson: false }
  }

  const nose = landmarks[0]
  const leftEye = landmarks[2]
  const rightEye = landmarks[5]
  const leftEar = landmarks[7]
  const rightEar = landmarks[8]
  const leftShoulder = landmarks[11]
  const rightShoulder = landmarks[12]
  const leftHip = landmarks[23]
  const rightHip = landmarks[24]
  const leftKnee = landmarks[25]
  const rightKnee = landmarks[26]
  const leftAnkle = landmarks[27]
  const rightAnkle = landmarks[28]
  const leftHeel = landmarks[29]
  const rightHeel = landmarks[30]
  const leftFoot = landmarks[31]
  const rightFoot = landmarks[32]

  const headPoints = [nose, leftEye, rightEye, leftEar, rightEar].filter((p) =>
    isVisible(p, 0.45),
  )
  const shoulderPoints = [leftShoulder, rightShoulder].filter((p) =>
    isVisible(p, 0.45),
  )

  if (headPoints.length === 0 && shoulderPoints.length < 2) {
    return { hasPerson: false }
  }

  const hipPoints = [leftHip, rightHip].filter((p) => isVisible(p, 0.4))
  const kneePoints = [leftKnee, rightKnee].filter((p) => isVisible(p, 0.4))
  const footPoints = [
    leftAnkle,
    rightAnkle,
    leftHeel,
    rightHeel,
    leftFoot,
    rightFoot,
  ].filter((p) => isVisible(p, 0.4))

  // 估算头顶 Y 坐标（眼睛/鼻子向上外推约 0.55 个头肩距，更贴近真实发顶）
  let headTopY = null
  if (headPoints.length > 0) {
    const minHeadY = Math.min(...headPoints.map((p) => p.y))
    let headOffset = 0.055
    if (shoulderPoints.length > 0) {
      const avgShoulderY =
        shoulderPoints.reduce((acc, p) => acc + p.y, 0) / shoulderPoints.length
      const neckSpan = Math.max(0.03, Math.min(0.22, avgShoulderY - minHeadY))
      headOffset = neckSpan * 0.52
    }
    headTopY = Math.max(0, Math.min(1, minHeadY - headOffset))
  }

  // 计算人物水平中心位置
  const centerAnchors =
    shoulderPoints.length > 0
      ? shoulderPoints
      : hipPoints.length > 0
        ? hipPoints
        : headPoints
  const centerX =
    centerAnchors.reduce((acc, p) => acc + p.x, 0) / centerAnchors.length

  let horizontalPosition = '居中'
  if (centerX < 0.36) horizontalPosition = '明显偏左'
  else if (centerX > 0.64) horizontalPosition = '明显偏右'

  // 估算面部亮度采样框（用于精准测面部逆光）
  let faceRegion = null
  if (headPoints.length > 0) {
    const xs = headPoints.map((p) => p.x)
    const ys = headPoints.map((p) => p.y)
    const minX = Math.max(0, Math.min(...xs) - 0.06)
    const maxX = Math.min(1, Math.max(...xs) + 0.06)
    const minY = Math.max(0, (headTopY ?? Math.min(...ys)) + 0.01)
    const maxY = Math.min(1, Math.max(...ys) + 0.08)
    if (maxX - minX > 0.03 && maxY - minY > 0.03) {
      faceRegion = {
        x: minX,
        y: minY,
        w: maxX - minX,
        h: maxY - minY,
      }
    }
  }

  // 判断景别（全身 / 七分半身 / 近景特写）
  let framingType = '近景特写'
  if (footPoints.length > 0) {
    framingType = '全身人像'
  } else if (kneePoints.length > 0 || hipPoints.length > 0) {
    framingType = '半身/七分人像'
  }

  // 脚踝/脚底是否压过或逼近 12% 安全线（y > 0.875）
  const lowestFootY =
    footPoints.length > 0 ? Math.max(...footPoints.map((p) => p.y)) : null
  const isAnkleNearBottom = lowestFootY !== null && lowestFootY >= 0.875

  const headMarginPct = headTopY !== null ? Math.round(headTopY * 100) : null
  const isHeadClipped = headTopY !== null && headTopY <= 0.045
  const isTooMuchHeadroom =
    headTopY !== null && headTopY >= 0.34 && framingType !== '全身人像'

  // 计算双肩水平倾斜角
  let shoulderTiltDeg = null
  if (isVisible(leftShoulder, 0.5) && isVisible(rightShoulder, 0.5)) {
    const dy = leftShoulder.y - rightShoulder.y
    const dx = Math.abs(leftShoulder.x - rightShoulder.x)
    if (dx > 0.04) {
      shoulderTiltDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI)
    }
  }

  return {
    hasPerson: true,
    framingType,
    centerX: Number(centerX.toFixed(2)),
    horizontalPosition,
    headTopY: headTopY !== null ? Number(headTopY.toFixed(2)) : null,
    headMarginPct,
    lowestFootY: lowestFootY !== null ? Number(lowestFootY.toFixed(2)) : null,
    footMarginPct:
      lowestFootY !== null ? Math.max(0, Math.round((1 - lowestFootY) * 100)) : null,
    isAnkleNearBottom,
    isHeadClipped,
    isTooMuchHeadroom,
    shoulderTiltDeg,
    faceRegion,
  }
}

/**
 * 根据端侧像素光影 + MediaPipe 骨骼关键点 + 当前拍摄场景生成最高优先级的零延迟本地预警
 */
export function selectEdgeWarning({
  lighting,
  pose,
  isFrontCamera = false,
  sceneMode = 'daily',
}) {
  const scene = getSceneModeById(sceneMode)

  if (!isFrontCamera && pose?.hasPerson && pose.isAnkleNearBottom && scene.id !== 'group') {
    return {
      code: 'ankle_cut',
      text: '脚踝快被切掉了 · 往后退半步或压低镜头',
    }
  }
  if (scene.prioritizeSharpness && lighting?.isBlurry) {
    return {
      code: 'night_blur',
      text: '夜景略模糊 · 双手稳住或开启补光灯',
    }
  }
  if (lighting?.isBacklit) {
    // 逆光氛围模式下允许适度剪影与暗调，仅在人脸极暗看不清时提醒
    if (!scene.relaxBacklightWarning || lighting.subjectLuma < 48) {
      return {
        code: 'backlit',
        text: '逆光脸偏暗 · 可上滑小太阳或微调角度',
      }
    }
  }
  if (pose?.hasPerson && pose.isHeadClipped) {
    return {
      code: 'head_clipped',
      text: '头顶太贴边 · 镜头稍微上抬留出呼吸感',
    }
  }
  if (lighting?.isOverexposed) {
    return {
      code: 'overexposed',
      text: '画面偏亮过曝 · 可下滑小太阳压暗高光',
    }
  }
  if (lighting?.isTooDark) {
    return {
      code: 'too_dark',
      text:
        scene.id === 'night'
          ? '夜景光线偏暗 · 请面向橱窗/路灯或开补光'
          : '环境偏暗易糊片 · 建议朝向光源或提亮',
    }
  }
  return null
}

/**
 * 端云协同防虚高扣分校准（防止视觉大模型当“老好人”在存在硬伤时乱给 85+ 高分）
 */
export function computeEdgeScoreCalibration({
  lighting,
  pose,
  rollDeg,
  isFrontCamera = false,
  sceneMode = 'daily',
}) {
  const scene = getSceneModeById(sceneMode)
  let penalty = 0
  let hasSevereDefect = false

  if (typeof rollDeg === 'number' && Number.isFinite(rollDeg)) {
    const absRoll = Math.abs(rollDeg)
    if (absRoll >= 8) {
      penalty += 12
      hasSevereDefect = true
    } else if (absRoll >= 5) {
      penalty += 6
    }
  }

  if (pose?.hasPerson) {
    if (!isFrontCamera && pose.isAnkleNearBottom && scene.id !== 'group') {
      penalty += scene.strictFootSafety ? 16 : 10
      hasSevereDefect = true
    }
    if (pose.isHeadClipped) {
      penalty += 12
      hasSevereDefect = true
    }
  }

  if (lighting) {
    if (lighting.isBacklit && (!scene.relaxBacklightWarning || lighting.subjectLuma < 48)) {
      penalty += 12
      hasSevereDefect = true
    }
    if (lighting.isOverexposed) {
      penalty += 10
      hasSevereDefect = true
    }
    if (lighting.isTooDark) {
      penalty += scene.id === 'night' ? 6 : 10
    }
    if (lighting.isBlurry) {
      penalty += scene.prioritizeSharpness ? 14 : 8
      if (scene.prioritizeSharpness) hasSevereDefect = true
    }
  }

  return {
    penalty: Math.min(35, penalty),
    hasSevereDefect,
    edgeDetectedPerson: pose ? Boolean(pose.hasPerson) : null,
  }
}

/**
 * 将端侧传感器 + 像素光影 + 人体关键点 + 拍摄场景汇总为端云协同描述（喂给 GLM 视觉模型）
 */
export function formatEdgeTelemetryForGLM({
  tiltInfo,
  rollDeg,
  zoom,
  aspectMode,
  lighting,
  pose,
  poseTemplate = null,
  sceneMode = 'daily',
  isFrontCamera = false,
}) {
  const scene = getSceneModeById(sceneMode)
  const parts = [
    isFrontCamera
      ? '【前置自拍模式】用户正使用前置摄像头自拍（画面已镜像，左右方向与用户所见一致）'
      : '【后置拍摄模式】',
    scene.promptFocus,
  ]

  if (tiltInfo && !isFrontCamera) {
    parts.push(`机位姿态：${tiltInfo}`)
  }
  if (typeof rollDeg === 'number' && Number.isFinite(rollDeg)) {
    const absRoll = Math.abs(Math.round(rollDeg))
    parts.push(absRoll <= 2 ? '画面水平端正' : `画面横向歪斜约 ${absRoll}°`)
  }

  const aspectLabel =
    ASPECT_MODES.find((m) => m.id === aspectMode)?.label || '全屏'
  parts.push(`当前参数：${aspectLabel}画幅，${Number(zoom || 1).toFixed(1)}× 变焦`)

  if (poseTemplate) {
    parts.push(
      `目标摆姿模板：「${poseTemplate.name}」（导演请顺着该模板指导，要点：${poseTemplate.directorHint}）`,
    )
  }

  if (pose?.hasPerson) {
    const poseBits = [`端侧骨骼识别到${pose.framingType}（人物水平${pose.horizontalPosition}）`]
    if (pose.headMarginPct !== null) {
      poseBits.push(
        `头顶距画面上边约 ${pose.headMarginPct}%${pose.isHeadClipped ? '（头顶过近有裁切风险）' : ''}`,
      )
    }
    if (pose.footMarginPct !== null) {
      poseBits.push(
        `脚部距底边约 ${pose.footMarginPct}%${pose.isAnkleNearBottom ? '（已压 12% 脚底安全线，快切脚踝！）' : ''}`,
      )
    }
    parts.push(poseBits.join('，'))
  } else if (pose && pose.hasPerson === false) {
    parts.push(
      '【重要警告】端侧人体骨骼模型未检测到真实人物！请先严格肉眼确认画面中到底有没有真实人像；如果只是电脑屏幕、桌面、键盘、天花板或杂物，必须输出 has_person: false 且给 30 分以下，严禁夸奖构图！',
    )
  }

  if (lighting) {
    const lightTag = lighting.isBacklit
      ? '明显逆光/人脸偏暗'
      : lighting.isOverexposed
        ? '局部过曝偏亮'
        : lighting.isTooDark
          ? '环境整体偏暗'
          : '曝光基本均衡'
    parts.push(
      `端侧测光：${lightTag}（${lighting.usedFaceRegion ? '面部' : '主体区'}亮度 ${lighting.subjectLuma}/255，背景亮度 ${lighting.bgLuma}/255，高光溢出 ${lighting.highlightClipPct}%，清晰度指标 ${lighting.sharpnessScore}）`,
    )
  }

  return parts.join('；')
}
