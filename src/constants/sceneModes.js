/**
 * 镜语 5 档拍摄场景模式配置（v2.2.0 · 第二阶段收官）
 * 每个场景联动：云端 GLM 导演评判重点 + 端侧光影/骨骼预警策略
 */

const SCENE_STORAGE_KEY = 'jingyu_scene_mode_v1'

export const SCENE_MODES = [
  {
    id: 'daily',
    label: '日常人像',
    shortLabel: '日常',
    desc: '自然留白与身边道具互动',
    promptFocus:
      '【场景：日常人像】重点关注自然灵动的留白、面部干净光线以及人物与身边环境/道具（窗光、桌椅、杯子、绿植等）的互动，避免证件照式呆板站姿。',
    relaxBacklightWarning: false,
    prioritizeSharpness: false,
    strictFootSafety: false,
  },
  {
    id: 'full_body',
    label: '全身显高',
    shortLabel: '显高',
    desc: '低机位仰拍 · 脚贴底线 · 头顶留白',
    promptFocus:
      '【场景：全身显高】重点考核身材比例：机位应低至腰部微仰拍、脚部贴近底部 12% 安全线但绝不切脚踝、头顶保留 15%~25% 呼吸留白、前脚微伸显腿长。',
    relaxBacklightWarning: false,
    prioritizeSharpness: false,
    strictFootSafety: true,
  },
  {
    id: 'backlight',
    label: '逆光氛围',
    shortLabel: '逆光',
    desc: '借发丝轮廓光 · 允许柔和暗调',
    promptFocus:
      '【场景：逆光氛围】用户正在刻意拍逆光/侧逆光情绪片！不要机械要求“别逆光”，而是重点指导如何拍出漂亮的发丝轮廓光、让人物微侧脸借环境反光、或微压高光防天空死白。只有脸完全漆黑看不清五官时才提醒补光或微调角度。',
    relaxBacklightWarning: true,
    prioritizeSharpness: false,
    strictFootSafety: false,
  },
  {
    id: 'night',
    label: '夜景人像',
    shortLabel: '夜景',
    desc: '借霓虹橱窗补光 · 稳手防糊片',
    promptFocus:
      '【场景：夜景人像】重点关注面部是否有足够环境光（路灯、橱窗、招牌、霓虹或开启手机补光灯）以及画面清晰防抖；提醒人物面向附近光源、避开脸部杂乱色斑，利用背景灯光营造虚化氛围。',
    relaxBacklightWarning: false,
    prioritizeSharpness: true,
    strictFootSafety: false,
  },
  {
    id: 'group',
    label: '多人合照',
    shortLabel: '合照',
    desc: '高低错落互动 · 全员清晰受光',
    promptFocus:
      '【场景：多人合照】重点关注多人站位层次与互动：避免一字排开呆板像集体照，引导高低错落、肩部自然向中间微靠；同时检查是否有人被边缘裁切、被遮挡或脸部发暗，确保每个人都清晰自然。',
    relaxBacklightWarning: false,
    prioritizeSharpness: false,
    strictFootSafety: false,
  },
]

export function getSceneModeById(id) {
  return SCENE_MODES.find((s) => s.id === id) || SCENE_MODES[0]
}

export function loadSceneMode() {
  try {
    const saved = window.localStorage.getItem(SCENE_STORAGE_KEY)
    if (SCENE_MODES.some((s) => s.id === saved)) return saved
  } catch {
    // ignore
  }
  return 'daily'
}

export function saveSceneMode(id) {
  const valid = SCENE_MODES.some((s) => s.id === id) ? id : 'daily'
  try {
    window.localStorage.setItem(SCENE_STORAGE_KEY, valid)
  } catch {
    // ignore
  }
  return valid
}
