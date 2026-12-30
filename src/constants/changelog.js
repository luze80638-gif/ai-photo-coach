/**
 * 应用版本号与更新公告配置（每次 Git 迭代同步更新）
 */

export const APP_VERSION = 'v2.0.0'
export const LAST_SEEN_VERSION_KEY = 'ai_photo_coach_last_seen_version_v1'

export const CHANGELOG = [
  {
    version: 'v2.0.0',
    date: '2026-12-30',
    title: '「镜语 · Jingyu」正式定名 & 相机基础完全体',
    highlights: [
      '品牌正式定名「镜语 · Jingyu」，启动页与 PWA 桌面图标全面换装定制斜体行楷签名艺术字',
      '新增三档画质/分辨率切换（超清原画 4K 优先 / 标准高清 1080p / 流畅省电 720p），拍照提示同步显示实际输出像素',
      '新增智能补光：后置支持安卓/鸿蒙硬件 LED 常亮补光灯（Torch），前置自拍全端支持苹果同款「瞬闪补光 / 柔光边框常亮」',
      '新增极简徕卡风底部参数水印开关（默认关）：成片白边印上斜体「镜语」签名与焦段/滤镜/日期，无损底片保持干净无水印',
      '新增专业级「长按 0.55 秒 AE/AF 锁定」：逆光与构图微调时锁稳对焦与曝光，轻点画面随时解锁',
    ],
  },
  {
    version: 'v1.9.1',
    date: '2026-12-30',
    title: '内置 6 款人像摆姿升级为轻颜风精绘单线白描',
    highlights: [
      '彻底替换手写 SVG 粗糙轮廓，上线 6 款轻颜/醒图风精绘时尚单线白描透明底高清 PNG（真实 7.5 头身比例、发丝流向与优雅手势）',
      '采用模块化 `public/poses/*.png` 资源结构（单张仅 29–55 KB，配合 Cloudflare 缓存秒开），后续随时可单张微调或扩充更多姿势预设',
    ],
  },
  {
    version: 'v1.9.0',
    date: '2026-12-30',
    title: '高质感柔光姿势引导 & 照片一键提取人像轮廓',
    highlights: [
      '全面重绘 6 款内置人像摆姿模板：告别粗糙粗虚线，升级为 1.5px 连续柔光白线 + 6% 极淡磨砂剪影 + 内部细节线 + 眼线/脚底微标',
      '新增「+ 导入照片」一键提取姿势：复用已自托管的 MediaPipe PoseLandmarker 人像分割掩码（0 KB 额外模型体积），端侧零上传自动去除杂乱背景并生成干净纯白轮廓',
      '导入姿势支持「纯白线稿 / 半透明原图叠影」一键切换，最多保存 6 个自建姿势随时复用，全模板支持透明度（15%–95%）与大小缩放（75%–130%）微调',
      '历史版本公告新增「参考开源项目与学术资料」致谢栏，持续记录技术演进脉络',
    ],
    references: [
      {
        name: 'MediaPipe Pose Landmarker (Segmentation)',
        url: 'https://github.com/google-ai-edge/mediapipe',
        note: 'Google AI Edge 端侧人体关键点与像素级人像分割掩码',
      },
      {
        name: 'Informative Drawings (CVPR 2022)',
        url: 'https://github.com/carolineec/informative-drawings',
        note: 'CVPR 语义线稿提取论文与参考思路',
      },
      {
        name: 'IMG.LY Background Removal JS',
        url: 'https://github.com/imgly/background-removal-js',
        note: '纯浏览器端侧人像分割工程参考',
      },
      {
        name: 'SlayCamera Composition Guides',
        url: 'https://github.com/slaycamera/composition-guides',
        note: '移动人像构图与摆姿视觉参考',
      },
    ],
  },
  {
    version: 'v1.8.1',
    date: '2026-12-30',
    title: '修复 vivo/安卓打开黑屏 & 优化多镜头丝滑切换',
    highlights: [
      '修复 vivo 等国产安卓机型开流瞬间并发下发对焦/曝光/变焦约束导致的“有 UI 但画面全黑”问题，改为按需/首帧稳定后安全下发',
      '调整全屏与竖屏锁定顺序并避开国产自带浏览器全屏渲染冲突，新增 2.5 秒首帧黑屏看门狗（自动降级兼容清晰度并附一键恢复/切前后置诊断）',
      '优化自动切镜头黑屏卡顿：融合多摄优先走零黑屏原生变焦；硬切物理镜头时先双帧渲染定格图、新流拿到立刻挂载，等真实首帧解码渲染后再 220ms 柔和淡出',
    ],
  },
  {
    version: 'v1.8.0',
    date: '2026-12-29',
    title: '自定义调色滤镜工坊 & 拍后无损换滤镜上线',
    highlights: [
      '内置 7 款人像高质感滤镜（原图 / 清透日系 / 胶片复古 / 冷白去黄 / 落日暖阳 / 富士清新 / 质感黑白），支持 0%–100% 强度精细微调，取景预览与高清成片色彩 100% 同步',
      '新增「自定义调色工坊」：上半屏实时看相机取景，下半屏自由调节亮度、对比度、饱和度、复古暖调、色相、电影暗角与氛围叠色，命名保存至本地即可直接用于拍照与后期',
      '拍后无损换滤镜：快门自动保留最近 8 张无滤镜原始底片，点击左下角「相册」随时重新切换任意内置或自建滤镜、长按对比原图并保存成片',
      '发给 AI 导演分析的画面始终保持无滤镜原色，避免风格化调色干扰逆光与肤色判断',
    ],
  },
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
    references: [
      {
        name: 'Google MediaPipe Tasks Vision',
        url: 'https://github.com/google-ai-edge/mediapipe',
        note: '端侧 33 点人体骨骼关键点检测模型与 WASM 运行时',
      },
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
