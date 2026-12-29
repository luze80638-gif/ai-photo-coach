/**
 * 智谱 AI 免费视觉大模型（GLM）客户端（OpenAI 兼容接口）
 */

export const DEFAULT_API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
export const DEFAULT_MODEL = 'glm-4v-flash'
export const FREE_GLM_MODELS = [
  { id: 'glm-4v-flash', label: 'glm-4v-flash（默认免费）' },
  { id: 'glm-4.6v-flash', label: 'glm-4.6v-flash（免费新版）' },
]

const STORAGE_KEY = 'ai_photo_coach_glm_config_v1'

export const DIRECTOR_SYSTEM_PROMPT = `你是一位审美在线、观察敏锐、善于利用现场环境的专业人像摄影导演。你将收到一张手机取景画面、端侧实时感知数据及最近历史建议。
请先仔细观察画面中的【人物】与【周围真实环境、道具、家具、绿植、窗光、背景线条或杂物】，再给出当前最能提升照片质感与氛围的 1 条行动指令。
【核心导演原则】
1. 拒绝死板套话！不要机械地要求人物总是站在正中间。请主动结合画面旁边真实摆着的东西（如窗边自然光、桌上咖啡杯/餐具/书本、花草绿植、栏杆/楼梯/门框、干净墙面或背景路人/杂物），引导摄影师灵活留白、借前景遮挡或让模特与身边道具自然互动（例如“手轻搭旁边杯子，头微转向窗光”“避开身后杂物，往左挪半步用绿植当背景”）。
2. 禁止使用任何摄影专业术语（如三分法、黄金分割、丁达尔效应、测光、景深），必须转化为身体、道具和手机可立刻执行的口语化物理动作。
3. 每次只解决当前最关键的 1 个点，综合优先级：严重逆光/面部阴影杂乱 > 明显干扰画面的背景杂物/切脚切头 > 与周围环境/道具结合的创意构图与留白 > 神态与肢体自然度。
4. 若端侧标注为【前置自拍模式】，请直接用对自拍者本人的口吻指挥（如调整手臂距离、微抬手机角度显脸小、利用旁边光源或道具），绝对不要说“让摄影师后退”。
5. 严格遵守多轮连贯性：若提供了【最近已给过的建议】，禁止反复重复同一句建议；若上轮问题已明显改善，请先简短肯定，再顺着现场环境推进下一步更高级的互动或构图细节。
6. hud_text 严格控制在 12 个汉字以内；voice_script 要自然生动口语化（15~28 字），尽量点出画面里具体的身边物体或方向。
7. target_box 为归一化坐标 [x, y, width, height]（范围 0.0~1.0，原点在左上角），表示结合现场环境后人物主体在画面中的理想位置框（允许灵活偏左或偏右留白）；若当前位置已很理想则输出 null。
【输出 JSON 格式】
严格输出纯 JSON 字符串，禁止包含 Markdown 代码块标记：
{
  "score": 0 到 100 的整数,
  "status": "needs_adjustment" 或 "ready_to_shoot",
  "hud_text": "不超过 12 字的短指令",
  "voice_script": "结合现场环境的口语化导演台词",
  "target_box": [0.35, 0.25, 0.30, 0.65]
}`

/**
 * 读取 API 配置（优先使用页面内保存的 localStorage，其次读取 .env 环境变量）
 */
export function loadApiConfig() {
  const envConfig = {
    apiKey: (import.meta.env.VITE_API_KEY || '').trim(),
    apiUrl: (import.meta.env.VITE_API_URL || DEFAULT_API_URL).trim(),
    model: (import.meta.env.VITE_MODEL || DEFAULT_MODEL).trim(),
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return envConfig

    const parsed = JSON.parse(raw)
    return {
      apiKey: typeof parsed.apiKey === 'string' && parsed.apiKey.trim()
        ? parsed.apiKey.trim()
        : envConfig.apiKey,
      apiUrl: typeof parsed.apiUrl === 'string' && parsed.apiUrl.trim()
        ? parsed.apiUrl.trim()
        : envConfig.apiUrl,
      model: typeof parsed.model === 'string' && parsed.model.trim()
        ? parsed.model.trim()
        : envConfig.model,
    }
  } catch {
    return envConfig
  }
}

export function saveApiConfig({ apiKey, apiUrl, model }) {
  const next = {
    apiKey: (apiKey || '').trim(),
    apiUrl: (apiUrl || DEFAULT_API_URL).trim(),
    model: (model || DEFAULT_MODEL).trim(),
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 忽略无痕模式下的存储限制
  }

  return next
}

function normalizeTargetBox(box) {
  if (!Array.isArray(box) || box.length !== 4) return null
  const nums = box.map((v) => Number(v))
  if (nums.some((n) => !Number.isFinite(n))) return null
  const [x, y, width, height] = nums.map((n) => Math.min(1, Math.max(0, n)))
  if (width <= 0.02 || height <= 0.02) return null
  return [x, y, width, height]
}

/**
 * 容错解析大模型返回的 JSON 字符串（自动剥离 Markdown 代码块或多余文字）
 */
function parseDirectorResponse(rawContent) {
  let text = ''
  if (typeof rawContent === 'string') {
    text = rawContent.trim()
  } else if (Array.isArray(rawContent)) {
    text = rawContent
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('')
      .trim()
  }

  if (!text) {
    throw new Error('模型返回内容为空，请重试')
  }

  // 剥离可能的 ```json ... ``` 包裹
  const stripped = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  let parsed = null
  try {
    parsed = JSON.parse(stripped)
  } catch {
    const startIdx = stripped.indexOf('{')
    const endIdx = stripped.lastIndexOf('}')
    if (startIdx !== -1 && endIdx > startIdx) {
      const candidate = stripped.slice(startIdx, endIdx + 1)
      parsed = JSON.parse(candidate)
    } else {
      throw new Error('AI 返回格式异常，请重新诊断')
    }
  }

  const rawScore = Number(parsed?.score)
  const score = Number.isFinite(rawScore)
    ? Math.min(100, Math.max(0, Math.round(rawScore)))
    : 75

  const status =
    parsed?.status === 'ready_to_shoot' ? 'ready_to_shoot' : 'needs_adjustment'

  const rawHud = String(parsed?.hud_text || '').trim()
  const hudText = rawHud
    ? rawHud.slice(0, 14)
    : status === 'ready_to_shoot'
      ? '构图很棒，可以按快门'
      : '请微调人物站位与角度'

  const voiceScript =
    String(parsed?.voice_script || '').trim() || hudText

  return {
    score,
    status,
    hud_text: hudText,
    voice_script: voiceScript,
    target_box: normalizeTargetBox(parsed?.target_box),
  }
}

/**
 * 判断当前是否走同源 /api/glm 代理（本地开发走 Vite 代理，公网部署走 EdgeOne Pages 边缘函数）
 */
export function isUsingSameOriginProxy(apiConfig) {
  const apiUrl = (apiConfig?.apiUrl || DEFAULT_API_URL).trim()
  return apiUrl === DEFAULT_API_URL
}

/**
 * 判断当前配置是否已具备发起诊断的条件：
 * - 生产环境下走默认 EdgeOne /api/glm 边缘函数时，服务端环境变量 GLM_API_KEY 可直接鉴权，前端无需强制填 Key
 * - 本地开发或自定义第三方 API URL 时，需在 .env.local 或设置弹窗中填写 apiKey
 */
export function hasUsableApiAuth(apiConfig) {
  if ((apiConfig?.apiKey || '').trim()) return true
  return Boolean(import.meta.env.PROD && isUsingSameOriginProxy(apiConfig))
}

/**
 * 调用智谱 GLM 视觉模型分析当前取景画面（端云协同：融合环境观察 + 陀螺仪 + 端侧光影/骨骼 + 多轮连贯记忆）
 * @param {{ imageDataUrl: string, apiConfig: { apiKey: string, apiUrl: string, model: string }, tiltInfo?: string, edgeTelemetry?: string, recentHistory?: Array<{ score: number, hud_text: string, voice_script: string }> }} params
 */
export async function analyzePortraitFrame({
  imageDataUrl,
  apiConfig,
  tiltInfo = '手机竖屏手持取景',
  edgeTelemetry = '',
  recentHistory = [],
}) {
  const apiKey = (apiConfig?.apiKey || '').trim()
  const apiUrl = (apiConfig?.apiUrl || DEFAULT_API_URL).trim()
  const model = (apiConfig?.model || DEFAULT_MODEL).trim()
  const useProxy = isUsingSameOriginProxy(apiConfig)

  if (!apiKey && !(import.meta.env.PROD && useProxy)) {
    const err = new Error('请先点击右上角设置按钮填写智谱 API Key')
    err.code = 'MISSING_API_KEY'
    throw err
  }

  // 默认智谱接口在本地（Vite Proxy）与公网（EdgeOne Pages Functions）均走同源 /api/glm，零跨域
  const endpoint = useProxy ? '/api/glm' : apiUrl

  const headers = {
    'Content-Type': 'application/json',
  }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 20000)

  const historyText =
    Array.isArray(recentHistory) && recentHistory.length > 0
      ? `\n【最近已给过的建议（请勿复读，若已改善请推进下一步）】${recentHistory
          .slice(-2)
          .map((item, idx) => `第${idx + 1}条(${item.score}分): ${item.voice_script}`)
          .join('；')}`
      : ''

  const userPrompt = edgeTelemetry
    ? `【端侧实时感知数据】${edgeTelemetry}${historyText}\n请先观察人物旁边的真实环境、道具、光线方向与背景元素，结合画面与端侧数据给出自然灵动的构图/互动建议，严格按约定输出纯 JSON。`
    : `当前机位状态：${tiltInfo}${historyText}\n请先观察人物旁边的真实环境、道具与背景元素，给出自然灵动的构图与光影建议，严格按约定输出纯 JSON。`

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.45,
        max_tokens: 360,
        stream: false,
        messages: [
          {
            role: 'system',
            content: DIRECTOR_SYSTEM_PROMPT,
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: userPrompt,
              },
              {
                type: 'image_url',
                image_url: {
                  url: imageDataUrl,
                },
              },
            ],
          },
        ],
      }),
      signal: controller.signal,
    })

    const data = await response.json().catch(() => null)

    if (!response.ok) {
      const apiMsg = data?.error?.message || data?.msg || ''
      if (response.status === 401 || response.status === 403) {
        throw new Error(`API Key 无效或无权限（${response.status}），请检查设置`)
      }
      if (response.status === 429) {
        throw new Error('请求过于频繁，请稍等几秒再试')
      }
      throw new Error(apiMsg || `模型请求失败（HTTP ${response.status}）`)
    }

    const messageContent = data?.choices?.[0]?.message?.content
    return parseDirectorResponse(messageContent)
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('AI 分析超时，请检查网络后重试')
    }
    if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
      throw new Error('网络连接失败，请确认网络畅通或接口地址正确')
    }
    throw err
  } finally {
    window.clearTimeout(timeoutId)
  }
}
