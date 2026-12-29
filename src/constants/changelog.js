/**
 * 应用版本号与更新公告配置（每次 Git 迭代同步更新）
 */

export const APP_VERSION = 'v1.7.0'
export const LAST_SEEN_VERSION_KEY = 'ai_photo_coach_last_seen_version_v1'

export const CHANGELOG = [
  {
    version: 'v1.7.0',
    date: '2026-12-29',
    title: '前置自拍一键切换 & 环境感知多轮 AI 导演',
    highlights: [
      '右上角新增独立「前置 / 后置」一键翻转摄像头按钮，自拍自动水平镜像且成片/对比图同步所见即所得',
      '前置自拍模式下自动切换专属自拍指挥口吻，关闭后置专属的俯拍/切脚预警',
      '重构 AI 导演 Prompt：主动观察人物旁边的窗光、道具、绿植与背景杂物，支持灵动留白与道具互动，不再死板要求居中',
      '新增多轮连贯记忆：记住最近建议不重复念套话，调整到位后自动推进下一步指导',
    ],
  },
  {
    version: 'v1.6.1',
    date: '2026-12-29',
    title: '修复切后台语音播放与回前台黑屏问题',
    highlights: [
      '离开浏览器、切换应用或锁屏瞬间立刻停止正在播报的 AI 语音与倒计时',
      '切后台期间自动暂停端侧视觉推理与自动诊断，拦截在途请求的延迟发声，更省电不扰民',
      '修复离开浏览器再切回前台后相机画面黑屏问题，支持自动重连恢复（极端场景提供一键恢复兜底）',
    ],
  },
  {
    version: 'v1.6.0',
    date: '2026-12-29',
    title: '半透明人像 Pose 摆姿线框模板上线',
    highlights: [
      '精选 6 款高频出片摆姿线框（全身显腿长 / 街拍回眸 / 半身日常 / 咖啡馆坐姿 / 氛围特写 / 双人合照），自动贴合当前画幅且不拍入成片',
      '支持一键左右镜像翻转线框，轻松适配现场不同方向光线与背景',
      'AI 导演端云协同联动：选中 Pose 模板后，GLM 将顺着目标姿势提供针对性微调指导',
    ],
  },
  {
    version: 'v1.5.0',
    date: '2026-12-29',
    title: '端云协同视觉预检 & 版本公告上线',
    highlights: [
      '新增端侧零延迟像素光影分析（毫秒级识别严重逆光、过曝与画面失焦）',
      '新增自托管 MediaPipe 33 点人体关键点检测（本地精准判断切脚踝、头顶留白与人物居中，后台懒加载免国内 CDN 卡顿）',
      '升级端云协同：调用 GLM 视觉大模型时自动附带端侧量化光影与人体坐标，导演建议更精准',
      '启动页新增当前版本号显示与历史版本更新公告',
    ],
  },
  {
    version: 'v1.4.0',
    date: '2026-12-29',
    title: '曝光「小太阳」滑块 & 高清拍照优化',
    highlights: [
      '点击对焦框旁新增 iPhone 同款竖向「小太阳」曝光调节滑块，支持左上角一键归零',
      '摄像头首选流升级至 1080p，安卓/鸿蒙支持设备优先调用 ImageCapture 原生硬件高像素出图',
    ],
  },
  {
    version: 'v1.3.0',
    date: '2026-12-29',
    title: '画幅比例切换 & 倒计时快门',
    highlights: [
      '支持全屏 / 3:4 经典人像 / 1:1 方图一键切换，构图线与成片裁切所见即所得',
      '新增 关 / 3s / 5s 倒计时快门（大号读秒 + 滴答提示音 + 随时点快门取消）',
    ],
  },
  {
    version: 'v1.2.0',
    date: '2026-12-29',
    title: '60/120fps 动态水平仪 & 构图参考线',
    highlights: [
      '新增 4 档构图参考线（九宫格 / 黄金比例 / 仅脚底线 / 关闭）与顶部快捷切换',
      '新增独立 rAF 驱动的丝滑动态水平仪（端平变绿提醒）与一键开关',
    ],
  },
  {
    version: 'v1.1.0',
    date: '2026-12-29',
    title: '苹果同款滑动变焦刻度盘 & 自动对焦',
    highlights: [
      '新增快捷圆钮 + 按住左右滑动展开 0.1× 高精度刻度盘，并支持跨焦段自动切换物理镜头',
      '新增持续自动对焦（AF-C）、点击区域黄色对焦框及可自定义屏幕字幕策略',
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-28',
    title: 'AI 实时人像摄影导演公网首版',
    highlights: [
      '支持 iPhone / 安卓 / 华为鸿蒙三端公网免 Token 访问与微信内置浏览器引导',
      '集成免费智谱 GLM 视觉导演、中文语音外放、四态陀螺仪防抖、AR 目标框与拍前拍后对比相册',
    ],
  },
]

export function hasUnseenUpdate() {
  try {
    const lastSeen = window.localStorage.getItem(LAST_SEEN_VERSION_KEY)
    return lastSeen !== APP_VERSION
  } catch {
    return false
  }
}

export function markCurrentVersionSeen() {
  try {
    window.localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION)
  } catch {
    // ignore
  }
}
