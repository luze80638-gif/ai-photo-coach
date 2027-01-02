# 开发迭代日志（Dev Log）

> 每次完成功能改版或 Bug 修复并推送 Git 后，在此追加一条简洁记录，与 Git commit 保持同步。

## 2026-12-27 ~ 2026-12-28：Stage 1 ~ Stage 3 与跨端上线
- **Stage 1（骨架与相机预览）**：初始化 Vite + React + Tailwind + `@vitejs/plugin-basic-ssl`，完成权限解锁引导页、全屏后置取景、底部 12% 脚底安全线与快门高清下载。
- **竖屏保护**：新增 `PortraitLockOverlay` 横屏提示遮罩，并在支持设备上尝试调用 `screen.orientation.lock('portrait')`。
- **Stage 2（免费 GLM 与语音导演）**：接入智谱免费 `glm-4v-flash`（内置导演 System Prompt 与 640px 压缩抽帧），完成顶部状态/评分 HUD、双环快门状态色与中文语音播报。
- **Stage 3（四态防抖、AR 框与对比相册）**：实现 `MOVING / STABILIZING / ANALYZING / COOLDOWN` 四态状态机、端侧 `beta` 俯拍预警、AR 归一化目标对齐虚线框，以及拍前/拍后左右拼接对比相册（支持 iOS 长按存相册）。
- **混合缩放初版**：加入双指捏合缩放与变焦裁切同步（预览、成片、对比图与 AI 抽帧全一致）。
- **跨端兼容与公网代理**（`77e2b38`）：新增微信等内置浏览器拦截页、多后置镜头切换、安卓/鸿蒙全屏锁竖屏、国产机型 TTS 提示音兜底、`accelerationIncludingGravity` 兼容及云端边缘代理 `functions/api/glm.js`，首次推送至 GitHub。

## 2026-12-29：公网部署迁移与相机体验迭代
- **公网免费永久部署**：排查 EdgeOne 默认域名 401（3 小时 `eo_time` 预览限制），迁移并成功部署至 Cloudflare Pages（`https://ai-photo-coach-3d8.pages.dev`），端到端验证 `/api/glm` 返回 HTTP 200。
- **自动对焦与点击区域对焦**（`5e1b5f2`）：新增 `useCameraFocus.js`，开启硬件连续自动对焦（AF-C）与点击取景画面定点对焦（扣减 `object-cover` 与 `digitalZoom` 偏移），叠加动态黄色对焦框。
- **精简字幕与自定义设置**（`0aeba04`）：默认开启语音时隐藏悬浮字幕胶囊不挡取景视野，并在设置弹窗中新增 3 档字幕自定义（`仅静音/无语音包`、`始终关闭`、`始终显示`）；点击顶部状态胶囊可重播语音。
- **苹果相机滑动刻度盘 + 自动切镜头**（`5147bfc`）：新增 `ZoomControl.jsx`（默认快捷圆钮、按住左右滑动展开对数刻度尺、松手 1.5s 自动收起），并按倍率区间（`<0.9x` 超广角 / `0.9x~2.7x` 主摄 / `>=2.8x` 长焦）防抖自动切换物理镜头，加入切流定格过渡防黑屏。
- **黑屏热修复**（`2e461e1`）：修复 `CameraViewfinder.jsx` 中 `showToast` 声明顺序导致的 TDZ `ReferenceError` 崩溃黑屏，并修正 `useCameraZoom.js` 避免首次进入页面时误触发自动切镜头。
- **结构化项目记忆库**（`e0e52b0`）：新增 `docs/` 三个跨会话记忆文档（零隐私/零密钥）。
- **动态水平仪 + 构图参考线切换**（`1d29e44`）：基于 `accelerationIncludingGravity` 实现无万向节死锁且统一兼容 iOS/安卓的中央动态水平仪（端平 ≤ 1.5° 变绿并轻震反馈）；新增 `CompositionOverlay.jsx` 支持 4 档构图线（九宫格 / 黄金比例 / 仅脚底线 / 关闭），支持顶部快捷一键切换与设置持久化。
- **水平仪 60/120fps 流畅度优化与一键开关**（`21f5cd5`）：将横滚角从 React `useState` 改为零重渲染的 `rollAngleRef`，在 `CompositionOverlay` 中通过独立 `requestAnimationFrame` + 帧率无关指数插值直接驱动 GPU `rotate3d` 彻底消除卡顿；同时在取景器左上角增加「水平仪 开/关」一键切换胶囊。
- **画幅比例切换 + 倒计时快门**（`ec9a5f0`）：新增 `aspectRatio.js` 支持 `全屏 / 3:4 / 1:1` 三档画幅（含取景暗边遮罩、构图线/脚底安全线自动收拢贴合画幅框，以及拍照成片/对比图/AI 抽帧全同步裁切）；新增 `关 / 3s / 5s` 倒计时快门（居中大号读秒 + 每秒轻滴答提示音 + 再点快门随时取消）。
- **曝光「小太阳」滑块 + 高清拍照画质优化（第一阶段收官）**（`f09a8e4`）：新增 `useCameraExposure.js` 在对焦框旁提供 iPhone 同款竖向小太阳曝光滑块（支持硬件 `exposureCompensation` 优先、iOS Safari 自动软件预览+成片同步亮度补偿，左上角支持一键归零）；升级摄像头首选流至 `1920×1080` 并新增 `photoCapture.js` 优先调用 `ImageCapture.takePhoto()` 原生硬件高像素拍照。
- **v1.5.0：端云协同视觉预检（方案 B）+ 版本号与启动页更新公告**（`fc60f15`）：安装并自托管 `@mediapipe/tasks-vision` WASM 与 `pose_landmarker_lite.task`（配合 `public/_headers` 强缓存，后台异步懒加载、450ms 降频防发热）；新增 `edgeVisionAnalyzer.js` 与 `useEdgeVision.js` 实现毫秒级逆光/过曝/清晰度预检及 33 点人体关键点检测（切脚踝/头顶留白/景别/面部精准测光），并将量化数据融入 GLM 请求实现端云协同；新增 `changelog.js` 在启动页展示当前版本号 `v1.5.0` 与历史版本更新公告。
- **v1.6.0：半透明人像 Pose 摆姿线框模板**（`1d578a4`）：新增 `poseTemplates.js`、`PoseTemplateOverlay.jsx` 与 `PosePickerBar.jsx`，内置 6 款人像摆姿矢量轮廓（全身显腿长/街拍回眸/半身日常/咖啡馆坐姿/氛围特写/双人合照），自动收拢贴合 `全屏 / 3:4 / 1:1` 画幅框、支持一键左右镜像翻转且绝不拍入成片；并与 GLM 端云协同联动，使 AI 导演顺着目标模板做针对性指导。
- **v1.6.1：修复离开浏览器/锁屏后台语音播报与回前台黑屏**（`d6f8b86` + `6af2eda`）：监听 `visibilitychange`、`pagehide`、`pageshow` 与 `focus`，切后台瞬间掐断 `speechSynthesis` 与倒计时并暂停端侧推理和自动诊断；切回前台自动检测视频轨是否被系统终止/静音并无缝重新拉起摄像头（极端场景提供一键恢复预览兜底）。
- **v1.7.0：前置自拍摄像头一键翻转 + 环境感知与多轮连贯 AI 导演**（`19ac6a4`）：在 `permissions.js` 与 `App.jsx` 新增 `requestCameraByFacing` 与独立前后置翻转按钮，前置模式下自动水平镜像预览/成片/抽帧、关闭后置俯拍与切脚预警且不抢切后置镜头；重构 `glmClient.js` 导演 Prompt 引导观察人物周围道具/光线/背景进行灵动构图，并传入最近 2 轮历史建议实现多轮连贯不复读。
- **v1.8.0：实时人像滤镜 + 自定义调色工坊 + 拍后无损换滤镜**（`036080c`）：新增 `filters.js`、`FilterPickerBar.jsx` 与 `FilterStudioSheet.jsx`，内置 7 款人像滤镜（支持 `0%–100%` 强度调节与预览/成片/对比图统一色彩渲染）并支持上半屏实时取景自调 6 项核心色彩参数+叠色/黑白保存至 `localStorage`；升级 `photoCapture.js` 双输出无损原始底片（保留最近 8 张并自动回收 Blob URL 防内存溢出）及双标签 `ComparisonModal.jsx` 支持拍后无损换滤镜、按住对比原图与保存；发给 GLM 的 640px 抽帧严格保持无滤镜原色。

## 2026-12-30：vivo/安卓黑屏与切镜头丝滑度专项修复
- **v1.8.1：修复 vivo/安卓开屏黑屏与自动切镜头黑屏卡顿**（`c4313fb`）：移除开流第 0 毫秒无意义的 `zoom=1`、`exposureCompensation=0` 与冗余 `focusMode` 并发 `applyConstraints` 轰炸；调整 `requestStage1Permissions` 拿流后再安全锁竖屏（跳过部分国产自带浏览器易冲突的 `requestFullscreen`）；新增 `requestCompatibleCamera` 与 2.5 秒首帧黑屏看门狗（自动降级拉流 + 恢复诊断浮层）；优化多镜头切换（融合多摄走零黑屏原生光学变焦、拿到新流立刻 `setStream`、双帧预绘定格遮罩 + `requestVideoFrameCallback` 真实首帧解码后 `220ms` 淡出）。
- **v1.9.0：高质感柔光姿势引导 & 照片一键提取人像轮廓 + 开源学术致谢栏**（`4af1fb6`）：
  - **视觉重绘**：重构 `poseTemplates.js` 与 `PoseTemplateOverlay.jsx`，将 6 款内置预设升级为三层精细结构（1.5px 连续柔光纯白外轮廓 + 6% 极淡磨砂剪影 + 0.95px 内部层次线 + 眼线/脚底微标），并新增透明度（15%–95%）与大小缩放（75%–130%）持久化调节。
  - **照片一键提取姿势**：新增 `poseExtractor.js`，复用已自托管的 MediaPipe `pose_landmarker_lite.task` 并开启 `outputSegmentationMasks: true`（0 KB 额外模型体积），纯前端去除杂乱背景提取平滑纯白人体外轮廓与内部细节线（无真人时优雅降级为居中加权 Sobel 线稿），同时支持「纯白线稿 / 半透明原图叠影」一键切换与本地保存最多 6 个自建姿势。
  - **开源致谢与论文引用**：在 `changelog.js` 与 `LaunchScreen.jsx` 历史版本弹窗新增 `references` 致谢展示栏。
  - **本期参考开源项目与学术资料**：
    - `google-ai-edge/mediapipe`（`@mediapipe/tasks-vision` Pose Landmarker & 人像分割掩码 API）
    - `carolineec/informative-drawings`（CVPR 2022 论文 *Informative Drawings* 语义线稿提取设计思路）
    - `hpc203/informative-drawings-onnxrun-cpp-py`（线稿模型 ONNX 轻量化推理参考）
    - `imgly/background-removal-js`（纯浏览器端侧人像分割工程架构参考）
    - `slaycamera/composition-guides`、`leisure-cat/ai-photo-poses`、`jellydn/ai-photo-coach`（移动人像构图与摆姿引导 UI 参考）
- **v1.9.1：6 款内置人像摆姿升级为轻颜风精绘单线白描 PNG**（`14cafec`）：彻底替换手写 SVG 贝塞尔轮廓，生成并精细抠出 6 张纯白抗锯齿透明底 `600×800` 高清白描 PNG 放入 `public/poses/`（单张 29–62 KB，配合 `public/_headers` 边缘缓存），重构 `poseTemplates.js`、`PoseTemplateOverlay.jsx` 与 `PosePickerBar.jsx` 支持模块化一键替换与扩充。
- **v2.0.0：相机基础完全体**（`9063f58`）：
  - 视觉升级：统一更新 `index.html`、`manifest.webmanifest`、`LaunchScreen.jsx` 与 `comparisonCollage.js`。
  - 画质三档调节：新增 `cameraPreferences.js`，支持 `超清原画（4K 优先）/ 标准高清（1080p）/ 流畅省电（720p）` 动态切流与导出质量联动，拍照提示显示真实输出像素。
  - 智能补光：新增 `useCameraTorch.js` 支持安卓/鸿蒙后置硬件 LED 补光灯；前置自拍全端支持「关 / 拍照瞬闪补光 / 暖白柔光边框常亮」。
  - 极简底部参数水印：在 `photoCapture.js` 支持可选白边底部参数水印（印上光学标识、焦段、滤镜名、日期与分辨率），同时保持无损原始底片干净无水印。
  - 长按 `AE/AF 锁定`：在 `useCameraFocus.js` 与 `CameraViewfinder.jsx` 实现长按 0.55s 锁定对焦与曝光、顶部黄色徽章提示及轻点解锁。
- **v2.1.0：哈苏极简纯黑白 UI 视觉重构（方案 3）**（`14560e7`）：全面采用纯粹单色极简美学（`#050507` + `#ffffff` + 极细玻璃边），重构 `LaunchScreen.jsx` 为大留白摄影展海报风格；大幅简化 `CameraViewfinder.jsx` 顶栏为单行呼吸布局并将二级工具收敛进右上角 `⋯` 折叠毛玻璃抽屉；在 `ZoomControl.jsx` 两侧对称挂载极简「姿势 / 滤镜」触点；同步统一 `FilterPickerBar.jsx`、`FilterStudioSheet.jsx`、`PosePickerBar.jsx`、`SettingsModal.jsx` 与 `ComparisonModal.jsx` 为纯净单色视觉语言。
- **v2.1.1：细节封口（PWA 桌面图标 + 拍后水印导出 + 快门音效与蓝牙自拍杆遥控）**（`79b4ee4`）：生成 `public/icons/` 纯黑底 PWA 专属桌面图标并接入 `manifest.webmanifest` 与 `index.html`；在 `photoCapture.js` 导出 `applyWatermarkToDataUrl` 使 `ComparisonModal.jsx` 拍后换滤镜也支持带水印导出；在 `speech.js` 合成轻脆机械快门声 `playShutterSound()` 并在设置中支持一键开关；在 `CameraViewfinder.jsx` 接入蓝牙自拍杆/键盘遥控拍照。

## 2026-12-31：桌面安装引导完善
- **v2.1.2：新增「安装到手机桌面」指引弹窗与公告教程**（`76f5502`）：在 `changelog.js` 公告中写入 iPhone Safari 与安卓/华为/vivo 2 步桌面安装方法；在 `LaunchScreen.jsx` 底部新增极简「安装到桌面」入口（已从主屏幕独立启动时自动隐藏；安卓 Chrome/Edge 捕获 `beforeinstallprompt` 支持一键原生安装）；在 `ROADMAP_AND_RULES.md` 固化第 6 条「面向普通用户的零门槛引导原则」。
- **v2.1.3：修复荣耀等国产老内核自带浏览器白屏无样式问题**（`6650446`）：排查定位 Tailwind CSS v4 输出的 `@layer`（需 Chromium 99+）与 `oklch()`（需 Chromium 111+）会被荣耀自带浏览器等老 Chromium 内核整体忽略；在 `vite.config.js` 新增后处理兼容插件，打包时自动展平 `@layer` 并通过 `lightningcss` 降级至 Chrome 70 / Safari 13，同时为 `dvh`、`translate` 与 `:where(.space-*)` 补齐兜底，并在 `index.html` 与 `src/index.css` 初始化核心变量与暗夜底色。
- **v2.2.0：5 档拍摄场景模式 & 严谨防虚高 AI 评分 + 免费模型白名单安全锁（第二阶段收官）**（`c9f6b74`）：新增 `sceneModes.js` 并在取景器右上角 `⋯` 抽屉顶行提供 `日常 / 显高 / 逆光 / 夜景 / 合照` 5 档切换，联动 `edgeVisionAnalyzer.js`、`useEdgeVision.js` 与 `glmClient.js` 动态调整端侧预警与云端导演重点；重构 `DIRECTOR_SYSTEM_PROMPT` 与 `parseDirectorResponse` 增加 `has_person` 无人像熔断（≤ 26 分）、五档严苛评分标尺及端云硬伤扣分校准，默认升级至免费新版 `glm-4.6v-flash`；在 `functions/api/glm.js` 加入免费 Flash 模型白名单安全锁并在 `SettingsModal.jsx` 折叠高级自定义 API 配置区。

## 2027-01-02：PWA 桌面图标启动速度专项优化
- **v2.2.1：桌面图标极速秒开优化（PWA App-Shell 缓存 + 首屏拆包 + 0ms 开屏占位）**（`a14fa64`）：新增 `public/sw.js` 并在 `src/main.jsx` 生产环境 `load` 后注册轻量 Service Worker（导航走本地秒出 + 后台静默刷新，`/assets/*` 走 Cache-First，绝不拦截 `/api/*` 与 26MB+ `/mediapipe/*`）；在 `src/App.jsx` 将 `CameraViewfinder` 改为 `React.lazy` 懒加载并在首屏空闲时静默预热，显著缩减首屏 JS 体积；在 `index.html` 加入 `0ms` 内联暗夜开屏骨架与品牌艺术字 `<link rel="preload">`，并补齐 `public/_headers` 的 `/assets/*` 永久强缓存与 `/sw.js` `no-cache` 头。
- **v2.2.2：公测防盗刷安全加固 & 429 友好排队提示**（`f3a144e`）：升级 `functions/api/glm.js` 增加同源 `Origin/Referer` 校验（移除通配符 CORS 防外站与脚本盗刷）、`512 KB` 请求体积上限、免费通道 `max_tokens <= 400` / `stream: false` / 消息条数锁定与轻量单 IP 频控；将上游及本地 `429` 统一转为友好中文排队提示并同步优化 `src/utils/glmClient.js` 文案；同步升级 `public/sw.js` 缓存版本至 `v2.2.2`。
- **v2.2.3：极简光学图形视觉焕新 & GNU GPLv3 开源协议上线**（本次迭代）：启动页与 PWA 桌面图标统一升级为纯黑底极简光学取景框纯图形徽标，水印与对比图切换为极简光学纯文字排版，并新增根目录 `LICENSE`（GNU GPLv3）开源许可证。
