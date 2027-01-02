/**
 * 智谱 AI 免费视觉大模型（GLM）客户端（OpenAI 兼容接口）
 */

export const DEFAULT_API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
export const DEFAULT_MODEL = 'glm-4.6v-flash'
export const FREE_GLM_MODELS = [
  { id: 'glm-4.6v-flash', label: 'glm-4.6v-flash（默认免费新版）' },
  { id: 'glm-4v-flash', label: 'glm-4v-flash（经典免费版）' },
]

const STORAGE_KEY = 'ai_photo_coach_glm_config_v1'

export const DIRECTOR_SYSTEM_PROMPT = `你是一位审美极度严格、眼神毒辣、绝不敷衍夸奖的专业人像摄影导演。你将收到一张手机取景画面、当前拍摄场景、端侧实时感知数据及最近历史建议。

【第一步 · 无人像严格熔断（最重要！）】
你必须先判断画面里有没有【真实人物主体】：
- 如果画面里只有电脑屏幕、手机、键盘、杂乱桌面、空墙、天花板、地板、纯静物或风景（哪怕电脑屏幕里恰好显示了小头像），一律判定 "has_person": false！
- 当 "has_person": false 时：必须给 5~30 分（绝不允许高于 30 分），"status" 必须为 "needs_adjustment"，"target_box" 必须为 null，并用自然口吻提醒用户把镜头对准要拍的人（例如“镜头里还没有人物哦，先对准要拍的人像吧”）。

【第二步 · 严苛五档评分标尺（严禁当老好人乱给高分！）】
- 0~35 分：画面无真实人像主体，或几乎完全漆黑/严重虚焦看不清人。
- 36~59 分：存在明显硬伤（切头、切脚踝、死亡俯拍显矮、严重逆光黑脸、画面歪斜、背景极度杂乱穿刺人物头部）。
- 60~74 分：普通路人随手拍水平（人物站得僵硬、构图平庸、机位或留白一般、背景不够干净）——此类一律必须 "status": "needs_adjustment"！
- 75~83 分：构图与光影已有不错基础，但仍有 1 个能明显拉高质感的细节可优化（微调角度、手部动作或互动）。
- 84~95 分：只有当主体清晰、构图比例考究、光线质感好、背景干净且神态自然时，才允许给 84+ 并输出 "status": "ready_to_shoot"（绝不轻易给 90+）。

【第三步 · 结合场景与环境的专业导演原则】
1. 紧扣端侧传入的【当前拍摄场景】（如日常人像 / 全身显高 / 逆光氛围 / 夜景人像 / 多人合照），按对应场景的审美重点做判断。
2. 拒绝死板套话！不要机械要求人站在正中间，请观察画面旁边的真实道具、窗光、桌椅、绿植或背景杂物，给出立刻可执行的口语化物理动作（禁用三分法、测光、景深等术语）。
3. 若标注为【前置自拍模式】，请直接指挥自拍者本人（调手臂距离、微抬手机显脸小、借身旁光源），绝不说“让摄影师后退”。
4. 遵守多轮连贯性：若提供了【最近已给过的建议】，禁止复读；上轮已改善则简短肯定并推进下一步。
5. hud_text 严格 ≤ 12 个汉字；voice_script 15~28 字口语化。
6. target_box 为归一化坐标 [x, y, width, height]（0.0~1.0），无人物或构图已极佳时输出 null。

【输出 JSON 格式】
严格输出纯 JSON 字符串，禁止包含 Markdown 代码块标记：
{
  "has_person": true,
  "score": 68,
  "status": "needs_adjustment",
  "hud_text": "不超过 12 字短指令",
  "voice_script": "结合现场与场景的口语化导演台词",
  "target_box": [0.32, 0.22, 0.34, 0.66]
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
 * 容错解析大模型返回的 JSON 字符串，并执行防虚高硬护栏校准（无人像封顶 + 端侧硬伤扣分）
 */
function parseDirectorResponse(rawContent, edgeCalibration = null) {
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
  let score = Number.isFinite(rawScore)
    ? Math.min(100, Math.max(0, Math.round(rawScore)))
    : 65

  const rawHud = String(parsed?.hud_text || '').trim()
  const rawVoice = String(parsed?.voice_script || '').trim()
  const combinedText = `${rawHud} ${rawVoice}`

  // 护栏 1：无人像严格熔断（防止对着电脑/桌面/空墙仍虚高给分）
  const textSaysNoPerson =
    /没有人物|未检测到人|画面里没人|镜头里没人|无人像|没有真人|没有拍到人|只有电脑|只有桌面/.test(
      combinedText,
    )
  const hasPerson = parsed?.has_person === false ? false : !textSaysNoPerson

  let status =
    parsed?.status === 'ready_to_shoot' ? 'ready_to_shoot' : 'needs_adjustment'
  let targetBox = normalizeTargetBox(parsed?.target_box)

  if (!hasPerson) {
    score = Math.min(score, 26)
    status = 'needs_adjustment'
    targetBox = null
  } else {
    // 护栏 2：结合端侧实测硬伤扣分，修正小模型“老好人”虚高打分
    if (edgeCalibration && edgeCalibration.penalty > 0) {
      score = Math.max(32, score - edgeCalibration.penalty)
      if (edgeCalibration.hasSevereDefect) {
        status = 'needs_adjustment'
      }
    }
    // 护栏 3：未达 82 分一律不允许亮“构图极佳”
    if (score < 82) {
      status = 'needs_adjustment'
    }
  }

  const hudText = rawHud
    ? rawHud.slice(0, 14)
    : !hasPerson
      ? '镜头里暂无人物主体'
      : status === 'ready_to_shoot'
        ? '构图很棒，可以按快门'
        : '请微调人物站位与角度'

  const voiceScript =
    rawVoice ||
    (!hasPerson
      ? '镜头里还没有检测到人物，请先把镜头对准要拍摄的人像吧。'
      : hudText)

  return {
    has_person: hasPerson,
    score,
    status,
    hud_text: hudText,
    voice_script: voiceScript,
    target_box: targetBox,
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
  edgeCalibration = null,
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
    ? `【端侧实时感知与场景数据】${edgeTelemetry}${historyText}\n请先严格确认画面中有无真实人物（对着电脑/桌面/空墙必须判 has_person=false 且 ≤30 分）；若有人物请按严苛五档标尺客观打分，结合场景与周围环境给出 1 条具体建议，严格输出纯 JSON。`
    : `当前机位状态：${tiltInfo}${historyText}\n请先严格确认画面中有无真实人物（无人物必须判 has_person=false 且 ≤30 分），再按严苛标尺给出构图与光影建议，严格输出纯 JSON。`

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.35,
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
        throw new Error(apiMsg || `API Key 无效或无权限（${response.status}），请检查设置`)
      }
      if (response.status === 429) {
        throw new Error(
          apiMsg ||
            '当前体验人数较多，免费 AI 通道排队中，请稍等 3 秒再试（或在设置中填入个人免费智谱 Key）',
        )
      }
      throw new Error(apiMsg || `模型请求失败（HTTP ${response.status}）`)
    }

    const messageContent = data?.choices?.[0]?.message?.content
    return parseDirectorResponse(messageContent, edgeCalibration)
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
