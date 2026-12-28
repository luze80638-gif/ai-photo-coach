import { useState } from 'react'
import {
  DEFAULT_API_URL,
  DEFAULT_MODEL,
  FREE_GLM_MODELS,
} from '../utils/glmClient.js'

export default function SettingsModal({ config, onSave, onClose }) {
  const [apiKey, setApiKey] = useState(config.apiKey || '')
  const [model, setModel] = useState(config.model || DEFAULT_MODEL)
  const [apiUrl, setApiUrl] = useState(config.apiUrl || DEFAULT_API_URL)
  const [showKey, setShowKey] = useState(false)

  const handleSubmit = (e) => {
    e.preventDefault()
    onSave({
      apiKey: apiKey.trim(),
      model: model.trim() || DEFAULT_MODEL,
      apiUrl: apiUrl.trim() || DEFAULT_API_URL,
    })
    onClose()
  }

  const handleReset = () => {
    setModel(DEFAULT_MODEL)
    setApiUrl(DEFAULT_API_URL)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="大模型 API 设置"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 px-5 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-white/15 bg-zinc-900/95 p-5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">智谱 GLM 模型设置</h2>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              {import.meta.env.PROD
                ? '公网部署已配置云端 Key 时可留空，填写则优先使用自定义 Key'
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
          {/* API Key */}
          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>智谱 API Key</span>
              <span className="text-[11px] font-normal text-zinc-400">
                open.bigmodel.cn 免费获取
              </span>
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="粘贴你的智谱 API Key"
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 pr-14 text-sm text-white placeholder-zinc-500 outline-none focus:border-sky-400"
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
                        ? 'border-sky-400 bg-sky-400/20 text-sky-200'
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
              placeholder="glm-4v-flash"
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-sky-400"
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
                className="text-[11px] text-sky-300 hover:text-sky-200"
              >
                恢复默认
              </button>
            </div>
            <input
              type="url"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder={DEFAULT_API_URL}
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-sky-400"
            />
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
