# 项目现状与架构速查（Project Context）

> 本文档为跨会话开发记忆库的一部分。新对话开始时，先阅读 `docs/` 下三个文档即可快速恢复全部工程上下文。

## 1. 项目简介
**镜语 · Jingyu（AI 实时人像摄影导演 · Web / PWA 跨端版）**
运行在手机浏览器中的“实时 AI 摄影导演”：在人像取景阶段结合手机陀螺仪传感器、端侧 MediaPipe 视觉预检与云端视觉大模型，实时评估人物构图、姿态与面部光影，通过极简 HUD、精绘人像摆姿引导与中文语音外放同步指导调整机位与姿态。

## 2. 技术栈与线上部署
- **前端**：React 19 + Vite 6 + Tailwind CSS v4
- **本地 HTTPS**：`@vitejs/plugin-basic-ssl`（`vite.config.js` 开启 `host: true, https: true` 并配置 `/api/glm` 开发代理）
- **云端部署**：Cloudflare Pages（自动监听 GitHub `main` 分支部署）
  - **公开仓库**：`https://github.com/luze80638-gif/ai-photo-coach`
  - **永久公网 HTTPS**：`https://ai-photo-coach-3d8.pages.dev`
- **服务端边缘代理**：`functions/api/glm.js`（Cloudflare Pages Functions / 兼顾 EdgeOne Pages 规范）
  - 从云端环境变量 `GLM_API_KEY` 读取密钥并转发至智谱开放平台 `https://open.bigmodel.cn/api/paas/v4/chat/completions`（默认免费视觉模型 `glm-4v-flash`，支持切换 `glm-4.6v-flash`）
  - 本地开发密钥存放在 `.env.local`（已被 `.gitignore` 严格忽略，不入库）

## 3. 核心目录结构
- `functions/api/glm.js`：云端同源代理函数（保护 API Key + 同源防盗刷校验 + 512 KB 体积限制 + 免费 Flash 模型白名单/参数锁 + 轻量单 IP 频控与 429 友好提示）
- `public/sw.js`：轻量原生 PWA App-Shell Service Worker（导航本地秒出 + 后台静默拉新、`/assets/*` Cache-First，严禁拦截 `/api/*` 与 `/mediapipe/*`）
- `public/mediapipe/`：自托管 MediaPipe WASM 运行时与 `pose_landmarker_lite.task`（配合 `public/_headers` 强缓存，国内免 Google CDN）
- `public/brand/`：「镜语 · Jingyu」定制斜体行楷透明底品牌艺术字（深底白字 `jingyu-wordmark-light.png` + 白边水印深色 `jingyu-wordmark-dark.png`）
- `public/icons/`：纯黑丝绒底斜体「镜语」PWA 专属桌面图标与 Favicon（`icon-192.png` / `icon-512.png` / `apple-touch-icon.png`）
- `public/poses/`：6 款精绘轻颜风极简时尚白描透明底高清 PNG（单张 29–62 KB，模块化可随时替换扩充）
- `src/constants/changelog.js`：统一版本号（当前 `v2.2.2`）、启动页更新公告及开源/学术参考致谢记录
- `src/constants/sceneModes.js`：5 档拍摄场景模式配置（日常人像/全身显高/逆光氛围/夜景人像/多人合照）与端云协同规则联动
- `src/constants/cameraPreferences.js`：三档画质/分辨率预设（4K/1080p/720p）、极简底部参数水印与前置屏幕补光偏好持久化
- `src/constants/filters.js`：内置 7 款人像滤镜 + 自定义调色配方 `localStorage` 持久化 + 统一预览/Canvas/拍后重渲染引擎
- `src/constants/poseTemplates.js`：6 款轻颜风透明底白描人像预设配置 + 用户导入自定义姿势（最多 6 个）及透明度/缩放/模式持久化
- `src/utils/poseExtractor.js`：端侧零上传「照片一键提取人像轮廓」引擎（复用已自托管 MediaPipe `outputSegmentationMasks` 去除杂乱背景 + 掩码梯度外轮廓 + 内部轻 Sobel 细节线 + 半透明叠影双模式）
- `src/App.jsx`：顶层权限启动流转、多摄像头流生命周期与切镜头调度
- `src/components/LaunchScreen.jsx`：启动引导页（点击一次性解锁摄像头/陀螺仪/语音/全屏）
- `src/components/CameraViewfinder.jsx`：全屏取景器主界面（HUD、快门、对焦框、AR 引导、对比图触发）
- `src/components/ZoomControl.jsx`：iPhone 相机风格变焦组件（快捷圆钮 + 滑动展开 0.1x 刻度尺 + 松手自动收起）
- `src/components/CompositionOverlay.jsx`：画幅遮罩（全屏/3:4/1:1）+ 4 档构图参考线（自动贴合画幅框）+ 中央 60/120fps 动态水平仪
- `src/components/PoseTemplateOverlay.jsx` & `src/components/PosePickerBar.jsx`：高质感柔光剪影/自建照片姿势叠层（支持纯白线稿/原图叠影双模式、左右翻转、透明度与缩放调节及画幅贴合）与底部导入选择条
- `src/components/FilterPickerBar.jsx` & `src/components/FilterStudioSheet.jsx`：底部滤镜选择与强度条 + 半屏实时预览「自定义调色滤镜工坊」抽屉
- `src/utils/aspectRatio.js`：画幅比例（全屏/3:4/1:1）与倒计时快门（关/3s/5s）持久化及裁切计算
- `src/components/ArTargetBox.jsx`：大模型归一化坐标 `[x, y, w, h]` 圆角虚线对齐框（琥珀黄/翠绿）
- `src/components/ComparisonModal.jsx`：双标签相册弹窗（「拍后无损换滤镜」基于最近 8 张无滤镜原始底片重新调色/按住看原图/保存 + 「拍前/拍后对比图」）
- `src/components/SettingsModal.jsx`：模型设置 + 屏幕指令字幕 3 档偏好（`仅静音/无语音包` / `始终关闭` / `始终显示`）
- `src/components/PortraitLockOverlay.jsx`：移动端横屏拦截提示遮罩（兜底 iOS Safari 不支持 JS 锁屏）
- `src/components/InAppBrowserGuard.jsx`：微信/QQ/微博/抖音等内置浏览器拦截引导页
- `src/hooks/useDirectorStateMachine.js`：四态防抖状态机（`MOVING` → 静止 1s `STABILIZING` → `ANALYZING` → 语音+3.5s `COOLDOWN`）与端侧俯拍预警（`15° <= beta <= 72°`）
- `src/hooks/useCameraZoom.js`：硬件变焦优先 + 数字裁剪兜底 + 多后置物理镜头按焦段自动防抖切换
- `src/hooks/useCameraFocus.js`：连续自动对焦（AF-C）、点击区域定点对焦与长按 0.55s `AE/AF 锁定`
- `src/hooks/useCameraExposure.js`：混合曝光补偿（硬件 `exposureCompensation` 优先 + 软件亮度预览与成片同步兜底）
- `src/hooks/useCameraTorch.js`：后置硬件 LED 补光灯（Torch）探测、一键开关与切后台自动熄灭
- `src/hooks/useEdgeVision.js`：端侧零延迟视觉预检（450ms 降频推理，结合像素光影与懒加载 MediaPipe 33 点骨骼）
- `src/utils/edgeVisionAnalyzer.js`：像素级主体/背景亮度、逆光、拉普拉斯清晰度与 33 点人体骨骼解析及端云协同数据格式化
- `src/utils/photoCapture.js`：高清拍照管线（优先 `ImageCapture.takePhoto()` 原生硬件出图，双输出滤镜高清成片 + 无滤镜原始底片供拍后无损换滤镜）
- `src/utils/permissions.js`：跨端硬件权限解锁、后置镜头角色归类（超广角/主摄/长焦）与流切换
- `src/utils/frameCapture.js`：离屏 Canvas 长边 640px / JPEG 0.65 无感压缩抽帧（同步变焦裁剪）
- `src/utils/comparisonCollage.js`：Canvas 左右拼接对比图生成（调整前 vs AI 指导后）
- `src/utils/glmClient.js`：GLM 导演 Prompt 封装、同源代理路由与容错 JSON 解析
- `src/utils/speech.js`：Web Speech API 中文语音播报 + 国产安卓/鸿蒙无 TTS 时的 Web Audio 双音提示音兜底

## 4. 三端浏览器（iOS / Android / 鸿蒙）核心备忘
1. **iOS Safari**：`<video>` 必须同时具备 `autoPlay`、`playsInline`、`muted` 与 `webkit-playsinline`；陀螺仪 `requestPermission()` 与 `speechSynthesis` 解锁必须在点击手势同步阶段触发；WebKit 暂不支持网页原生锁屏与 `pointsOfInterest` 硬件定点对焦，均已做优雅降级。
2. **Android / 华为鸿蒙**：部分国产机型精简 Google TTS 导致 `speechSynthesis` 无声（已做 1.6s 看门狗 + Web Audio 提示音兜底）；多摄机型需先停止旧轨再切新镜头避免占用报错；部分机型 `devicemotion.acceleration` 为 `null`（已做 `accelerationIncludingGravity` 差分兜底）。
3. **部署踩坑记录**：EdgeOne Pages 免费默认域名 `*.edgeone.dev` 需带 3 小时时效签名参数（否则报 401 `eo_time missing`），故已迁移至 Cloudflare Pages 免费永久免 Token 访问。
