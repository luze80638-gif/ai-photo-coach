import { useState } from 'react'
import {
  DEFAULT_API_URL,
  DEFAULT_MODEL,
  FREE_GLM_MODELS,
} from '../utils/glmClient.js'
import { APP_VERSION } from '../constants/changelog.js'
import { CAMERA_QUALITY_MODES } from '../constants/cameraPreferences.js'
import { GRID_MODES } from './CompositionOverlay.jsx'

const CAPTION_MODE_STORAGE_KEY = 'ai_photo_coach_caption_mode_v1'

export const CAPTION_MODES = [
  { id: 'fallback', label: '仅静音/无语音包' },
  { id: 'off', label: '始终关闭' },
  { id: 'always', label: '始终显示' },
]

export function loadCaptionMode() {
  try {
    const saved = window.localStorage.getItem(CAPTION_MODE_STORAGE_KEY)
    if (saved === 'fallback' || saved === 'off' || saved === 'always') {
      return saved
    }
  } catch {
    // 忽略无痕模式存储限制
  }
  return 'fallback'
}

export function saveCaptionMode(mode) {
  const valid =
    mode === 'fallback' || mode === 'off' || mode === 'always' ? mode : 'fallback'
  try {
    window.localStorage.setItem(CAPTION_MODE_STORAGE_KEY, valid)
  } catch {
    // 忽略无痕模式存储限制
  }
  return valid
}

export default function SettingsModal({
  config,
  captionMode,
  gridMode,
  levelEnabled,
  edgeVisionEnabled,
  qualityMode,
  watermarkEnabled,
  shutterSoundEnabled,
  onSave,
  onClose,
}) {
  const [apiKey, setApiKey] = useState(config.apiKey || '')
  const [model, setModel] = useState(config.model || DEFAULT_MODEL)
  const [apiUrl, setApiUrl] = useState(config.apiUrl || DEFAULT_API_URL)
  const [nextCaptionMode, setNextCaptionMode] = useState(captionMode || 'fallback')
  const [nextGridMode, setNextGridMode] = useState(gridMode || 'thirds')
  const [nextLevelEnabled, setNextLevelEnabled] = useState(
    levelEnabled !== undefined ? Boolean(levelEnabled) : true,
  )
  const [nextEdgeVision, setNextEdgeVision] = useState(
    edgeVisionEnabled !== undefined ? Boolean(edgeVisionEnabled) : true,
  )
  const [nextQualityMode, setNextQualityMode] = useState(qualityMode || 'hd')
  const [nextWatermarkEnabled, setNextWatermarkEnabled] = useState(
    Boolean(watermarkEnabled),
  )
  const [nextShutterSound, setNextShutterSound] = useState(
    shutterSoundEnabled !== undefined ? Boolean(shutterSoundEnabled) : true,
  )
  const [showKey, setShowKey] = useState(false)
  const [showAdvancedApi, setShowAdvancedApi] = useState(() =>
    Boolean(!import.meta.env.PROD || (config.apiKey || '').trim()),
  )

  const handleSubmit = (e) => {
    e.preventDefault()
    onSave({
      apiKey: apiKey.trim(),
      model: model.trim() || DEFAULT_MODEL,
      apiUrl: apiUrl.trim() || DEFAULT_API_URL,
      captionMode: nextCaptionMode,
      gridMode: nextGridMode,
      levelEnabled: nextLevelEnabled,
      edgeVisionEnabled: nextEdgeVision,
      qualityMode: nextQualityMode,
      watermarkEnabled: nextWatermarkEnabled,
      shutterSoundEnabled: nextShutterSound,
    })
    onClose()
  }

  const handleReset = () => {
    setModel(DEFAULT_MODEL)
    setApiUrl(DEFAULT_API_URL)
    setNextCaptionMode('fallback')
    setNextGridMode('thirds')
    setNextLevelEnabled(true)
    setNextEdgeVision(true)
    setNextQualityMode('hd')
    setNextWatermarkEnabled(false)
    setNextShutterSound(true)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="大模型与取景器设置"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 px-5 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="max-h-[86dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-white/15 bg-zinc-900/95 p-5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-white">镜语 · 相机与 AI 设置</h2>
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-300">
                {APP_VERSION}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              {import.meta.env.PROD
                ? '已内置免费 AI 导演服务，无需填写密钥即可直接使用'
                : '默认接入智谱 AI 免费视觉模型，Key 仅保存于本机浏览器'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-300 active:scale-90"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 拍照画质与分辨率档位 */}
          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>拍照画质 / 分辨率</span>
              <span className="text-[11px] font-normal text-zinc-400">
                {CAMERA_QUALITY_MODES.find((m) => m.id === nextQualityMode)?.desc}
              </span>
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-black/45 p-1">
              {CAMERA_QUALITY_MODES.map((item) => {
                const active = nextQualityMode === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNextQualityMode(item.id)}
                    className={`rounded-xl px-2 py-2 text-[11px] font-medium transition ${
                      active
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 极简胶片/徕卡风底部参数水印开关 */}
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-zinc-200">
                极简底部参数水印（镜语签名）
              </p>
              <p className="text-[11px] text-zinc-400">
                成片底部留白印上斜体「镜语」签名与焦段/滤镜/日期；原始底片无水印
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={nextWatermarkEnabled}
              onClick={() => setNextWatermarkEnabled((prev) => !prev)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                nextWatermarkEnabled ? 'bg-white' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`block h-5 w-5 translate-y-0.5 rounded-full shadow transition-transform ${
                  nextWatermarkEnabled
                    ? 'translate-x-5.5 bg-zinc-950'
                    : 'translate-x-0.5 bg-zinc-300'
                }`}
              />
            </button>
          </div>

          {/* 轻脆机械快门音效开关 */}
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-zinc-200">快门音效</p>
              <p className="text-[11px] text-zinc-400">
                拍照时播放轻脆机械快门声（同时支持蓝牙自拍杆遥控拍照）
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={nextShutterSound}
              onClick={() => setNextShutterSound((prev) => !prev)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                nextShutterSound ? 'bg-white' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`block h-5 w-5 translate-y-0.5 rounded-full shadow transition-transform ${
                  nextShutterSound
                    ? 'translate-x-5.5 bg-zinc-950'
                    : 'translate-x-0.5 bg-zinc-300'
                }`}
              />
            </button>
          </div>

          {/* 构图参考线 */}
          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>构图参考线</span>
              <span className="text-[11px] font-normal text-zinc-400">
                也可在顶部快捷一键切换
              </span>
            </label>
            <div className="grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-black/45 p-1">
              {GRID_MODES.map((item) => {
                const active = nextGridMode === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNextGridMode(item.id)}
                    className={`rounded-xl px-1.5 py-2 text-[11px] font-medium transition ${
                      active
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 动态水平仪开关 */}
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-zinc-200">中央动态水平仪</p>
              <p className="text-[11px] text-zinc-400">
                机身端平（≤ 1.5°）时变绿提示，防拍歪地平线
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={nextLevelEnabled}
              onClick={() => setNextLevelEnabled((prev) => !prev)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                nextLevelEnabled ? 'bg-white' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`block h-5 w-5 translate-y-0.5 rounded-full shadow transition-transform ${
                  nextLevelEnabled
                    ? 'translate-x-5.5 bg-zinc-950'
                    : 'translate-x-0.5 bg-zinc-300'
                }`}
              />
            </button>
          </div>

          {/* 端侧 AI 视觉预检（光影逆光 + MediaPipe 人体骨骼关键点） */}
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-zinc-200">
                端侧 AI 预检（光影 + 人体关键点）
              </p>
              <p className="text-[11px] text-zinc-400">
                本地实时测逆光/切脚/头顶留白并辅助云端大模型
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={nextEdgeVision}
              onClick={() => setNextEdgeVision((prev) => !prev)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                nextEdgeVision ? 'bg-white' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`block h-5 w-5 translate-y-0.5 rounded-full shadow transition-transform ${
                  nextEdgeVision
                    ? 'translate-x-5.5 bg-zinc-950'
                    : 'translate-x-0.5 bg-zinc-300'
                }`}
              />
            </button>
          </div>

          {/* 屏幕指令字幕偏好 */}
          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>屏幕指令字幕</span>
              <span className="text-[11px] font-normal text-zinc-400">
                默认开语音时隐藏不挡画面
              </span>
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-black/45 p-1">
              {CAPTION_MODES.map((item) => {
                const active = nextCaptionMode === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNextCaptionMode(item.id)}
                    className={`rounded-xl px-2 py-2 text-[11px] font-medium transition ${
                      active
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 高级：自定义 AI 接口（公网已内置免费服务，默认折叠不干扰普通用户） */}
          <div className="rounded-2xl border border-white/10 bg-black/35">
            <button
              type="button"
              onClick={() => setShowAdvancedApi((prev) => !prev)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
            >
              <div>
                <p className="text-xs font-medium text-zinc-200">
                  高级：自定义 AI 模型与密钥
                </p>
                <p className="text-[11px] text-zinc-400">
                  {apiKey.trim()
                    ? '当前使用你自定义的 API Key'
                    : '已内置免费服务，留空即可直接用'}
                </p>
              </div>
              <span className="text-xs text-zinc-400">
                {showAdvancedApi ? '收起 ▲' : '展开 ▼'}
              </span>
            </button>

            {showAdvancedApi && (
              <div className="space-y-3 border-t border-white/10 px-3.5 pb-3.5 pt-3">
                {/* API Key */}
                <div>
                  <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-200">
                    <span>自定义智谱 API Key（可选）</span>
                    <span className="text-[11px] font-normal text-zinc-400">
                      留空默认免费
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="留空即可直接使用内置免费 AI 导演"
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 pr-14 text-sm text-white placeholder-zinc-500 outline-none focus:border-white/50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:text-white"
                    >
                      {showKey ? '隐藏' : '显示'}
                    </button>
                  </div>
                </div>

                {/* 免费 GLM 模型快捷选择 */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-200">
                    视觉模型（免费 Flash 系列）
                  </label>
                  <div className="mb-2 flex flex-wrap gap-2">
                    {FREE_GLM_MODELS.map((item) => {
                      const active = model === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setModel(item.id)}
                          className={`rounded-full border px-3 py-1 text-[11px] transition ${
                            active
                              ? 'border-white bg-white text-zinc-950 font-medium'
                              : 'border-white/15 bg-white/5 text-zinc-300'
                          }`}
                        >
                          {item.label}
                        </button>
                      )
                    })}
                  </div>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="glm-4.6v-flash"
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/50"
                  />
                </div>

                {/* API URL */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-200">
                      API 接口地址（OpenAI 兼容）
                    </label>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="text-[11px] text-zinc-300 underline underline-offset-2 hover:text-white"
                    >
                      恢复默认
                    </button>
                  </div>
                  <input
                    type="url"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder={DEFAULT_API_URL}
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/50"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-full border border-white/15 bg-white/5 py-2.5 text-sm font-medium text-zinc-200 active:scale-95"
            >
              取消
            </button>
            <button
              type="submit"
              className="flex-1 rounded-full bg-white py-2.5 text-sm font-semibold text-zinc-950 active:scale-95"
            >
              保存配置
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
