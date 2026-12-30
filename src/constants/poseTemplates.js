/**
 * 高质感人像 Pose 摆姿引导模板库 + 用户自定义导入姿势持久化（v1.9.0）
 *
 * 视觉重构（对标轻颜 / 醒图极简柔光剪影）：
 * - silhouettePaths：闭合流畅的连续人体剪影曲线（1.5px 柔和纯白实线 + 6% 磨砂微透填充，彻底告别粗糙粗虚线）
 * - detailPaths：0.95px 轻柔内部层次线（锁骨/发丝/叠手/腰线/椅面），一眼看懂动作细节
 * - anchors：极简构图微标（眼部水平刻度、脚底 12% 安全线落点锚标）
 * - 同步支持用户导入任意手机照片提取的自定义姿势（最多保存 6 个本地复用）
 */

const POSE_STORAGE_KEY = 'ai_photo_coach_pose_template_v1'
const POSE_MIRROR_STORAGE_KEY = 'ai_photo_coach_pose_mirror_v1'
const POSE_OPACITY_STORAGE_KEY = 'ai_photo_coach_pose_opacity_v1'
const POSE_SCALE_STORAGE_KEY = 'ai_photo_coach_pose_scale_v1'
const POSE_MODE_STORAGE_KEY = 'ai_photo_coach_pose_mode_v1'
const CUSTOM_POSES_STORAGE_KEY = 'ai_photo_coach_custom_poses_v1'

export const MAX_CUSTOM_POSES = 6

export const POSE_TEMPLATES = [
  {
    id: 'standing_slim',
    name: '全身显腿长',
    tag: '全身',
    isCustom: false,
    tip: '重心放后脚，前脚轻点底边安全线，身体微侧显修长',
    directorHint:
      '全身显腿长站姿（前脚向前延伸接近底部 12% 脚底安全线、微侧身、头顶留白 15%~22%）',
    silhouettePaths: [
      // 柔和自然椭圆形头部与微飘发梢外轮廓
      'M 151 54 C 135 54 125 68 126 86 C 127 101 135 113 150 114 C 165 114 174 102 175 86 C 176 68 167 54 151 54 Z',
      // 完整流畅的全身微侧 S 型站姿剪影（左臂轻叉腰、右臂自然舒展、前脚前伸点地）
      'M 142 114 C 138 121 124 124 114 134 C 102 146 96 164 98 180 C 100 192 110 200 123 204 C 124 218 119 236 121 256 C 123 288 126 322 129 348 C 130 353 136 355 144 354 C 149 353 150 348 150 340 C 149 314 150 288 153 268 C 163 294 174 323 185 349 C 188 355 196 357 204 353 C 209 350 209 344 205 336 C 195 310 185 282 178 254 C 181 240 180 226 177 214 C 183 224 188 232 193 236 C 199 238 202 232 201 220 C 199 194 196 164 190 144 C 185 130 174 122 160 114 Z',
    ],
    detailPaths: [
      // 叉腰手臂内侧三角留白（核心显瘦细节）
      'M 122 148 C 113 160 111 174 116 184 C 120 189 125 190 128 188 C 129 175 128 161 122 148 Z',
      // 右臂与躯干优雅分界线
      'M 176 146 C 175 170 173 192 177 214',
      // 轻柔锁骨与腰线暗示
      'M 134 130 C 144 134 158 134 168 130',
      'M 127 202 C 142 206 160 206 174 201',
    ],
    anchors: [
      { type: 'eyeLine', y: 82, x1: 131, x2: 170 },
      { type: 'footLine', y: 355, x1: 118, x2: 214 },
    ],
  },
  {
    id: 'turning_back',
    name: '街拍回眸',
    tag: '全身/七分',
    isCustom: false,
    tip: '侧身背对镜头 45°，轻抬下巴回眸微笑，肩膀放松',
    directorHint:
      '街拍回眸姿态（侧身 45°、头部自然转向镜头、肩颈舒展、注意眼神光与背景留白）',
    silhouettePaths: [
      // 微侧回眸头部与流畅长发弧线
      'M 148 58 C 132 58 121 71 122 89 C 123 105 133 117 147 118 C 161 118 171 107 172 90 C 173 72 163 58 148 58 Z',
      // 侧身迈步与抬手轻撩发丝的飘逸整体轮廓
      'M 138 118 C 124 126 111 138 106 158 C 102 174 104 192 115 204 C 117 224 121 246 128 266 C 124 296 117 325 111 350 C 110 355 116 357 123 355 C 128 354 132 349 135 339 C 141 317 148 294 155 276 C 164 298 175 324 185 349 C 188 355 196 356 202 352 C 206 349 205 342 201 332 C 193 309 184 284 179 260 C 184 244 186 226 184 208 C 194 198 201 182 199 162 C 197 142 184 126 161 118 Z',
    ],
    detailPaths: [
      // 回眸抬手轻触下颌/发丝曲线
      'M 118 152 C 112 170 118 188 134 196 C 144 200 152 192 150 176 C 148 164 142 152 138 142',
      // 侧腰与衣摆流动弧线
      'M 176 154 C 178 182 176 212 179 246',
      'M 122 212 C 140 218 162 218 178 210',
      // 微飘发丝线条
      'M 164 76 C 177 92 181 114 175 134',
    ],
    anchors: [
      { type: 'eyeLine', y: 86, x1: 126, x2: 165 },
      { type: 'footLine', y: 355, x1: 105, x2: 208 },
    ],
  },
  {
    id: 'half_casual',
    name: '半身日常',
    tag: '半身',
    isCustom: false,
    tip: '头微微歪向一侧，单手轻托下巴或自然整理衣领',
    directorHint:
      '半身日常人像（腰部以上取景、轻微歪头放松肩颈、手部自然动作避免僵硬）',
    silhouettePaths: [
      // 微微歪斜、线条舒展的半身头部
      'M 157 62 C 134 60 119 79 121 105 C 123 129 138 144 157 144 C 176 144 191 127 191 103 C 191 79 178 63 157 62 Z',
      // 舒展双肩 + 单手轻托脸颊的优雅半身剪影
      'M 140 144 C 118 152 89 166 74 196 C 61 222 56 266 56 356 L 244 356 C 244 268 240 222 228 196 C 214 166 190 152 173 144 Z',
    ],
    detailPaths: [
      // 轻托下巴的柔和手臂与手腕折线
      'M 86 240 C 90 272 104 288 122 278 C 134 270 140 236 140 198 C 140 176 136 156 132 144',
      // 自然下垂的右臂内缘
      'M 206 218 C 204 262 200 308 196 356',
      // 左侧腰身线与柔和锁骨弧线
      'M 102 276 C 103 306 105 332 107 356',
      'M 132 164 C 148 172 168 172 184 164',
    ],
    anchors: [{ type: 'eyeLine', y: 100, x1: 126, x2: 186 }],
  },
  {
    id: 'sitting_cafe',
    name: '咖啡馆坐姿',
    tag: '坐姿',
    isCustom: false,
    tip: '坐椅子前 1/3 处，背部挺直微前倾，双腿斜向伸展',
    directorHint:
      '坐姿人像（坐姿挺拔不驼背、双腿向画面对角斜向延伸至安全线上方，避免正对镜头显得腿短）',
    silhouettePaths: [
      // 头部
      'M 130 68 C 114 68 104 81 106 98 C 108 114 118 124 131 124 C 144 124 154 113 155 97 C 156 81 146 68 130 68 Z',
      // 挺拔微前倾上身 + 对角斜向延伸长腿的坐姿剪影
      'M 119 124 C 102 134 88 154 85 186 C 82 216 88 244 102 260 C 122 266 154 266 176 274 C 184 294 190 322 195 348 C 197 354 205 356 212 353 C 216 351 217 346 215 338 C 212 324 208 308 205 294 C 214 312 224 332 232 349 C 235 355 243 356 249 351 C 253 347 251 340 246 330 C 233 302 218 274 196 256 C 186 248 176 244 166 242 C 175 224 179 202 176 178 C 173 152 160 134 143 124 Z',
    ],
    detailPaths: [
      // 扶膝/搭桌手臂线条
      'M 146 152 C 162 176 176 200 194 216 C 202 223 210 226 216 226',
      // 双腿交叠分隔线
      'M 148 266 C 172 266 188 274 198 294',
      // 极简座椅边缘水平参考线
      'M 68 266 L 188 266',
    ],
    anchors: [
      { type: 'eyeLine', y: 94, x1: 111, x2: 150 },
      { type: 'footLine', y: 355, x1: 186, x2: 256 },
    ],
  },
  {
    id: 'portrait_closeup',
    name: '氛围特写',
    tag: '特写',
    isCustom: false,
    tip: '双眼对齐上三分线，眼神看镜头或略看侧方，注意面部光影',
    directorHint:
      '肩上情绪特写（眼睛位于画面上三分线附近、面部光线柔和立体、减少杂乱背景）',
    silhouettePaths: [
      // 黄金比例大特写头部轮廓（脸型流畅柔和）
      'M 150 56 C 112 56 90 90 93 136 C 96 180 121 214 150 214 C 179 214 204 180 207 136 C 210 90 188 56 150 56 Z',
      // 颈部与延展至画面底部的舒展肩颈剪影
      'M 125 206 C 123 228 117 244 106 256 C 74 268 44 294 28 356 L 272 356 C 256 294 226 268 194 256 C 183 244 177 228 175 206 Z',
    ],
    detailPaths: [
      // 柔和锁骨弧线与鼻梁中轴轻标
      'M 104 274 C 128 286 172 286 196 274',
      'M 150 124 L 150 156',
      'M 136 178 C 144 183 156 183 164 178',
    ],
    anchors: [{ type: 'eyeLine', y: 132, x1: 98, x2: 202 }],
  },
  {
    id: 'couple_duo',
    name: '双人合照',
    tag: '双人',
    isCustom: false,
    tip: '一高一低自然向中间靠拢，避免并排笔直像证件照',
    directorHint:
      '双人合照构图（两人高低错落、肩部轻微向中间靠拢互动自然、确保两人面部均受光清晰）',
    silhouettePaths: [
      // 左侧较高人物头部与自然贴近的肩身
      'M 114 68 C 96 68 86 84 88 103 C 90 121 100 132 114 132 C 128 132 138 121 140 103 C 142 84 132 68 114 68 Z',
      'M 98 132 C 74 142 56 164 52 204 C 48 248 50 302 54 356 L 160 356 C 160 302 158 250 156 206 C 154 166 144 144 128 132 Z',
      // 右侧略低微倾靠拢的人物头部与肩身
      'M 190 94 C 173 94 164 109 166 127 C 168 144 178 154 190 154 C 203 154 212 144 214 127 C 216 109 207 94 190 94 Z',
      'M 174 154 C 156 164 146 184 144 218 C 142 260 144 308 146 356 L 246 356 C 248 308 248 258 244 216 C 240 180 226 162 204 154 Z',
    ],
    detailPaths: [
      // 两人肩颈与手臂内缘柔和层次
      'M 86 226 C 86 270 88 314 90 356',
      'M 216 232 C 216 274 214 316 212 356',
      'M 100 152 C 110 157 120 157 130 152',
      'M 176 172 C 186 177 196 177 206 172',
    ],
    anchors: [
      { type: 'eyeLine', y: 98, x1: 93, x2: 135 },
      { type: 'eyeLine', y: 122, x1: 170, x2: 210 },
    ],
  },
]

function sanitizeCustomPose(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.lineartDataUrl) return null
  return {
    id: String(raw.id),
    name: String(raw.name || '照片姿势').slice(0, 12),
    tag: raw.usedAiSegmentation ? 'AI抠图' : '照片线稿',
    tip: '已从参考图提取轮廓，可切换「线稿 / 叠影」或微调透明度与大小',
    directorHint:
      '用户导入的自定义参考姿势构图（请帮助人物对齐参考构图比例、头肩姿态与自然光影）',
    isCustom: true,
    lineartDataUrl: String(raw.lineartDataUrl),
    ghostDataUrl: String(raw.ghostDataUrl || raw.lineartDataUrl),
    usedAiSegmentation: Boolean(raw.usedAiSegmentation),
    createdAt: Number(raw.createdAt) || Date.now(),
  }
}

export function loadCustomPoses() {
  try {
    const raw = window.localStorage.getItem(CUSTOM_POSES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.map(sanitizeCustomPose).filter(Boolean).slice(0, MAX_CUSTOM_POSES)
  } catch {
    return []
  }
}

export function saveCustomPoses(list) {
  let clean = (Array.isArray(list) ? list : [])
    .map(sanitizeCustomPose)
    .filter(Boolean)
    .slice(0, MAX_CUSTOM_POSES)

  // 若 localStorage 空间紧张，自动裁剪最旧的自建姿势直到写入成功
  while (clean.length > 0) {
    try {
      window.localStorage.setItem(CUSTOM_POSES_STORAGE_KEY, JSON.stringify(clean))
      return clean
    } catch {
      clean = clean.slice(0, clean.length - 1)
    }
  }
  try {
    window.localStorage.setItem(CUSTOM_POSES_STORAGE_KEY, '[]')
  } catch {
    // ignore
  }
  return []
}

export function findPoseById(id, customPoses = []) {
  if (!id) return null
  return (
    customPoses.find((p) => p.id === id) ||
    POSE_TEMPLATES.find((p) => p.id === id) ||
    null
  )
}

export function loadPoseTemplateId() {
  try {
    return window.localStorage.getItem(POSE_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function savePoseTemplateId(id) {
  const valid = id ? String(id) : ''
  try {
    window.localStorage.setItem(POSE_STORAGE_KEY, valid)
  } catch {
    // ignore
  }
  return valid
}

export function loadPoseMirrored() {
  try {
    return window.localStorage.getItem(POSE_MIRROR_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function savePoseMirrored(mirrored) {
  const next = Boolean(mirrored)
  try {
    window.localStorage.setItem(POSE_MIRROR_STORAGE_KEY, String(next))
  } catch {
    // ignore
  }
  return next
}

export function loadPoseOpacity() {
  try {
    const val = Number(window.localStorage.getItem(POSE_OPACITY_STORAGE_KEY))
    if (Number.isFinite(val) && val >= 0.15 && val <= 0.95) return val
  } catch {
    // ignore
  }
  return 0.8
}

export function savePoseOpacity(val) {
  const clamped = Math.min(0.95, Math.max(0.15, Number(val) || 0.8))
  try {
    window.localStorage.setItem(POSE_OPACITY_STORAGE_KEY, String(clamped))
  } catch {
    // ignore
  }
  return clamped
}

export function loadPoseScale() {
  try {
    const val = Number(window.localStorage.getItem(POSE_SCALE_STORAGE_KEY))
    if (Number.isFinite(val) && val >= 0.75 && val <= 1.3) return val
  } catch {
    // ignore
  }
  return 1
}

export function savePoseScale(val) {
  const clamped = Math.min(1.3, Math.max(0.75, Number(val) || 1))
  try {
    window.localStorage.setItem(POSE_SCALE_STORAGE_KEY, String(clamped))
  } catch {
    // ignore
  }
  return clamped
}

export function loadPoseDisplayMode() {
  try {
    const saved = window.localStorage.getItem(POSE_MODE_STORAGE_KEY)
    if (saved === 'ghost' || saved === 'lineart') return saved
  } catch {
    // ignore
  }
  return 'lineart'
}

export function savePoseDisplayMode(mode) {
  const valid = mode === 'ghost' ? 'ghost' : 'lineart'
  try {
    window.localStorage.setItem(POSE_MODE_STORAGE_KEY, valid)
  } catch {
    // ignore
  }
  return valid
}
