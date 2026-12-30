/**
 * 高质感人像 Pose 摆姿引导模板库 + 用户自定义导入姿势持久化（v1.9.1）
 *
 * 模块化资源设计：
 * - 6 款内置预设采用精绘轻颜风单线白描透明底高清 PNG（存放在 public/poses/*.png，单张仅 29~55 KB）
 * - 后续新增或替换任意姿势，只需替换/放入 public/poses/<id>.png 并更新本数组即可，零代码耦合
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
    imageUrl: '/poses/standing_slim.png',
    tip: '重心放后脚，前脚轻点底边安全线，身体微侧显修长',
    directorHint:
      '全身显腿长站姿（前脚向前延伸接近底部 12% 脚底安全线、微侧身、头顶留白 15%~22%）',
  },
  {
    id: 'turning_back',
    name: '街拍回眸',
    tag: '全身/七分',
    isCustom: false,
    imageUrl: '/poses/turning_back.png',
    tip: '侧身背对镜头 45°，轻抬下巴回眸微笑，肩膀放松',
    directorHint:
      '街拍回眸姿态（侧身 45°、头部自然转向镜头、肩颈舒展、注意眼神光与背景留白）',
  },
  {
    id: 'half_casual',
    name: '半身日常',
    tag: '半身',
    isCustom: false,
    imageUrl: '/poses/half_casual.png',
    tip: '头微微歪向一侧，单手轻托下巴或自然整理衣领',
    directorHint:
      '半身日常人像（腰部以上取景、轻微歪头放松肩颈、手部自然动作避免僵硬）',
  },
  {
    id: 'sitting_cafe',
    name: '咖啡馆坐姿',
    tag: '坐姿',
    isCustom: false,
    imageUrl: '/poses/sitting_cafe.png',
    tip: '坐椅子前 1/3 处，背部挺直微前倾，双腿斜向伸展',
    directorHint:
      '坐姿人像（坐姿挺拔不驼背、双腿向画面对角斜向延伸至安全线上方，避免正对镜头显得腿短）',
  },
  {
    id: 'portrait_closeup',
    name: '氛围特写',
    tag: '特写',
    isCustom: false,
    imageUrl: '/poses/portrait_closeup.png',
    tip: '双眼对齐上三分线，眼神看镜头或略看侧方，注意面部光影',
    directorHint:
      '肩上情绪特写（眼睛位于画面上三分线附近、面部光线柔和立体、减少杂乱背景）',
  },
  {
    id: 'couple_duo',
    name: '双人合照',
    tag: '双人',
    isCustom: false,
    imageUrl: '/poses/couple_duo.png',
    tip: '一高一低自然向中间靠拢，避免并排笔直像证件照',
    directorHint:
      '双人合照构图（两人高低错落、肩部轻微向中间靠拢互动自然、确保两人面部均受光清晰）',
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
  return 0.85
}

export function savePoseOpacity(val) {
  const clamped = Math.min(0.95, Math.max(0.15, Number(val) || 0.85))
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
