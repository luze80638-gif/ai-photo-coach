/**
 * AR 目标对齐虚线框（Stage 3）
 * 根据大模型返回的归一化坐标 [x, y, width, height]（0.0~1.0）叠加绘制圆角虚线框：
 * - 待调整（needs_adjustment）：琥珀黄色
 * - 构图达标（ready_to_shoot）：翠绿色
 */

export default function ArTargetBox({ targetBox, status }) {
  if (!Array.isArray(targetBox) || targetBox.length !== 4) {
    return null
  }

  const [x, y, width, height] = targetBox
  const isReady = status === 'ready_to_shoot'

  const strokeColor = isReady ? '#34d399' : '#fbbf24'
  const glowColor = isReady
    ? 'rgba(52, 211, 153, 0.35)'
    : 'rgba(251, 191, 36, 0.35)'
  const badgeClasses = isReady
    ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-200'
    : 'border-amber-400/50 bg-amber-950/70 text-amber-200'

  const leftPct = `${(x * 100).toFixed(2)}%`
  const topPct = `${(y * 100).toFixed(2)}%`
  const widthPct = `${(width * 100).toFixed(2)}%`
  const heightPct = `${(height * 100).toFixed(2)}%`

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      <div
        className="absolute transition-all duration-300 ease-out"
        style={{
          left: leftPct,
          top: topPct,
          width: widthPct,
          height: heightPct,
        }}
      >
        {/* 主体圆角虚线框 */}
        <svg
          className="h-full w-full overflow-visible"
          style={{ filter: `drop-shadow(0 0 8px ${glowColor})` }}
        >
          <rect
            x="2"
            y="2"
            width="calc(100% - 4px)"
            height="calc(100% - 4px)"
            rx="16"
            ry="16"
            fill={isReady ? 'rgba(52, 211, 153, 0.06)' : 'rgba(251, 191, 36, 0.05)'}
            stroke={strokeColor}
            strokeWidth="2.2"
            strokeDasharray="10 7"
          />
        </svg>

        {/* 四角取景器 L 形高亮角标 */}
        <span
          className="absolute left-0 top-0 h-4 w-4 rounded-tl-xl border-l-[3px] border-t-[3px]"
          style={{ borderColor: strokeColor }}
        />
        <span
          className="absolute right-0 top-0 h-4 w-4 rounded-tr-xl border-r-[3px] border-t-[3px]"
          style={{ borderColor: strokeColor }}
        />
        <span
          className="absolute bottom-0 left-0 h-4 w-4 rounded-bl-xl border-b-[3px] border-l-[3px]"
          style={{ borderColor: strokeColor }}
        />
        <span
          className="absolute bottom-0 right-0 h-4 w-4 rounded-br-xl border-b-[3px] border-r-[3px]"
          style={{ borderColor: strokeColor }}
        />

        {/* 框顶标签 */}
        <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium backdrop-blur-md ${badgeClasses}`}
          >
            {isReady ? '✓ 构图达标' : '人物对齐此框'}
          </span>
        </div>
      </div>
    </div>
  )
}
